const api = globalThis.browser ?? globalThis.chrome;

const ORIGIN = { origins: ["https://www.playstation.com/*"] };
const STORE_ORIGINS = { origins: ["https://store.playstation.com/*", "https://web.np.playstation.com/*"] };
const CACHE_MS = 12 * 60 * 60 * 1000;
const PRICE_CACHE_MS = 60 * 60 * 1000;
// "Fiyat yok" sonucu yanlış ya da geçici olabilir; daha çabuk yeniden sorulur.
const NO_PRICE_CACHE_MS = 5 * 60 * 1000;
const RETRY_DELAY_MS = 1000;
// Arama 403 ile reddedilirse (Steam istemcisi) bu süre boyunca yeniden denenmez.
const SEARCH_REFUSED_MS = 60 * 60 * 1000;
// PS Store'un kendi arama kutusunun kullandığı kayıtlı sorgu. Sony değiştirirse yenilenmeli.
const SEARCH_HASH = "4df6284f982e57bec70f23c77e2c219dc792eb19af7fb3d3a81767aa3f1958aa";
// Ubisoft+ Classics oyunları zaten plus-games-list içinde. "Oyun denemeleri" (plus-trials-list)
// bilerek alınmıyor: süreli deneme, oyunun aboneliğe dahil olması demek değil.
const LISTS = [
  ["extra", "plus-games-list"],
  ["top", "plus-classics-list"],
];

const pending = new Map();
const indexes = new Map(); // ülke -> { fetchedAt, index }

function indexFor(country, catalog) {
  const known = indexes.get(country);
  if (known?.fetchedAt === catalog.fetchedAt) return known.index;
  const index = PSPlusMatch.createIndex(catalog.items);
  indexes.set(country, { fetchedAt: catalog.fetchedAt, index });
  return index;
}

async function fetchList(locale, tier, list) {
  const url = `https://www.playstation.com/bin/imagic/gameslist?locale=${locale}&categoryList=${list}`;
  const response = await fetch(url, { credentials: "omit", signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const games = (await response.json()).flatMap((group) => group.games);
  // Boş liste "hiçbir oyun yok" değil, kaynağın bozulduğu anlamına gelir.
  if (!games.length) throw new Error("empty list");
  return games.map((g) => ({
    id: g.conceptId,
    names: [...new Set([g.name, g.nameEn].filter(Boolean))],
    devices: g.device ?? [],
    tier,
  }));
}

async function download(country) {
  const { locale } = PSPlusCountries.byCode[country];
  const lists = await Promise.all(LISTS.map(([tier, list]) => fetchList(locale, tier, list)));
  const catalog = { fetchedAt: Date.now(), items: lists.flat() };
  await api.storage.local.set({ [`catalog:${country}`]: catalog });
  return catalog;
}

async function getCatalog(country, force) {
  const key = `catalog:${country}`;
  const cached = (await api.storage.local.get(key))[key];
  if (cached && !force && Date.now() - cached.fetchedAt < CACHE_MS) return cached;

  if (!pending.has(country)) {
    pending.set(country, download(country).finally(() => pending.delete(country)));
  }
  try {
    return await pending.get(country);
  } catch (error) {
    if (!force && cached) return { ...cached, stale: true };
    throw error;
  }
}

async function handle(message) {
  if (!PSPlusCountries.byCode[message.country]) return { error: "country" };
  try {
    const catalog = await getCatalog(message.country, message.type === "refresh");
    const info = { fetchedAt: catalog.fetchedAt, stale: Boolean(catalog.stale), count: catalog.items.length };
    if (message.type === "refresh") return info;
    const index = indexFor(message.country, catalog);
    const find = ({ name, appId }) => PSPlusMatch.find(index, name, appId, PSPlusOverrides);
    if (message.type === "lookupMany") {
      return { tiers: Object.fromEntries(message.games.map((game) => [game.appId, find(game)?.item.tier ?? null])) };
    }
    return { ...info, match: find(message) };
  } catch (error) {
    console.error("PS Plus kataloğu alınamadı:", error);
    const allowed = await api.permissions.contains(ORIGIN);
    return { error: allowed ? "network" : "permission" };
  }
}

// Geçici aksamalarda (bağlantı kopması, 429, 5xx) istek bir kez yinelenir.
async function storeFetch(url, options = {}, retry = true) {
  let response;
  let failure;
  try {
    response = await fetch(url, { credentials: "omit", signal: AbortSignal.timeout(retry ? 10000 : 20000), ...options });
  } catch (error) {
    failure = error;
  }
  if (response?.ok) return response;
  if (retry && (failure || response.status === 429 || response.status >= 500)) {
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    return storeFetch(url, options, false);
  }
  throw failure ?? Object.assign(new Error(`HTTP ${response.status}`), { status: response.status });
}

// Fiyat sonuçları { offers: [{ consoles, url, base, final, ... }] } biçimindedir; PS5 sürümü başta gelir.
// Fiyat yoksa { none: true }; oyunun PS Store sayfası yine de varsa (ör. henüz çıkmamışsa) url de bulunur.
async function conceptPrice(locale, conceptId, expectedName, productName) {
  const url = `https://store.playstation.com/${locale}/concept/${conceptId}`;
  const response = await storeFetch(url);
  // Oyun bu ülkede satılmıyorsa PS Store "içerik yok" (204) kodlu hata sayfasına yönlendirir.
  if (/\/error\?.*widgetStatusCode=204\b/.test(response.url)) return { none: true };
  const products = PSPlusPrices.fromConceptPage(await response.text(), conceptId, expectedName, productName);
  if (!products) return { none: true };
  if (!products.length) return { none: true, url };
  return { offers: products.map(({ consoles, price }) => ({ ...price, consoles, url })) };
}

const productUrl = (locale, productId) => `https://store.playstation.com/${locale}/product/${productId}`;

async function conceptOfProduct(locale, productId) {
  const page = await (await storeFetch(productUrl(locale, productId))).text();
  return page.match(/"Concept:(\d+)"/)?.[1] ?? null;
}

async function searchStore(country, locale, name) {
  const [language] = locale.split("-");
  const variables = { countryCode: country, languageCode: language, nextCursor: "", pageOffset: 0, pageSize: 24, searchTerm: name };
  const query = new URLSearchParams({
    operationName: "getSearchResults",
    variables: JSON.stringify(variables),
    extensions: JSON.stringify({ persistedQuery: { version: 1, sha256Hash: SEARCH_HASH } }),
  });
  const response = await storeFetch(`https://web.np.playstation.com/api/graphql/v1/op?${query}`, {
    headers: { "content-type": "application/json", "x-psn-store-locale-override": `${language}-${country}` },
  });
  return PSPlusPrices.fromSearch(await response.json(), name);
}

async function productOffer(locale, { id, consoles, price, memberOffer }, withMember) {
  const url = productUrl(locale, id);
  if (withMember && memberOffer) {
    try {
      const detailed = PSPlusPrices.fromProductPage(await (await storeFetch(url)).text(), id);
      if (detailed) return { ...detailed, consoles, url };
    } catch (error) {
      console.warn("PS Plus üye fiyatı alınamadı:", error);
    }
  }
  return { ...price, consoles, url };
}

async function searchPrice(country, locale, name, { withMember, bothConsoles }) {
  let found = await searchStore(country, locale, name);
  if (!found?.products && !found?.conceptId && !found?.unpricedId && /^(ja|ko|zh)-/.test(locale)) {
    // Bu mağazalarda oyun adı yerel dilde olabilir: oyun numarası ABD mağazasından bulunur.
    found = await searchStore("US", "en-us", name);
    if (found?.products) found = { conceptId: await conceptOfProduct("en-us", found.products[0].id) };
  }
  if (found?.conceptId) return conceptPrice(locale, found.conceptId);
  if (found?.unpricedId) return { none: true, url: productUrl(locale, found.unpricedId) };
  if (found?.siblingId) {
    // Ana oyun arama sonuçlarında yoksa, listelenen sürümünün bağlı olduğu oyun sayfasına bakılır.
    const conceptId = await conceptOfProduct(locale, found.siblingId);
    return conceptId ? conceptPrice(locale, conceptId, name) : { none: true };
  }
  if (!found?.products) return { none: true };
  const wanted = bothConsoles ? found.products : found.products.slice(0, 1);
  return { offers: await Promise.all(wanted.map((product) => productOffer(locale, product, withMember))) };
}

// "RoboCop: Rogue City" -> "robocop-rogue-city"; playstation.com oyun sayfalarının adres biçimi.
const slugOf = (name) =>
  name.normalize("NFKD").replace(/[\u0300-\u036f™®©'’]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// Sayfa adresinde "Hades II" "hades-2" olabilir; önce adın kendisi, sonra diğer rakam yazımı denenir.
const ROMAN = { ii: "2", iii: "3", iv: "4", v: "5", vi: "6", vii: "7", viii: "8", ix: "9" };
const ARABIC = Object.fromEntries(Object.entries(ROMAN).map(([roman, digit]) => [digit, roman]));
function slugsOf(name) {
  const slug = slugOf(name);
  const swap = (table) => slug.split("-").map((word) => table[word] ?? word).join("-");
  return [...new Set([slug, swap(ROMAN), swap(ARABIC)])];
}

// PS Store araması yanıt vermeyebilir (Steam istemcisinin içindeki tarayıcıdan gelen aramayı 403 ile reddediyor).
// O zaman oyun numarası eklentiyle gelen listeden, yoksa playstation.com'daki tanıtım sayfasından alınır;
// ikisi de olmazsa arama sayfasının adresi döner.
async function priceWithoutSearch(locale, name, appId) {
  try {
    const shared = PSPlusOverrides.insideConcept[appId];
    if (shared) return await conceptPrice(locale, shared, undefined, name);
    const known = PSPlusOverrides.concepts[appId] ?? PSPlusConcepts.get(appId);
    const price = known && (await conceptPrice(locale, known));
    if (price?.offers || price?.url) return price;
  } catch (error) {
    console.warn("PS Store oyun sayfası okunamadı:", error);
  }
  for (const slug of slugsOf(name)) {
    try {
      const page = await storeFetch(`https://www.playstation.com/${locale}/games/${slug}/`);
      const conceptId = (await page.text()).match(/<meta name="conceptId" content="(\d+)"/)?.[1];
      // Bu mağazalarda oyunun adı yerel dilde olabildiği için ad karşılaştırılmaz.
      const expectedName = /^(ja|ko|zh)-/.test(locale) && !page.redirected ? undefined : name;
      const price = conceptId && (await conceptPrice(locale, conceptId, expectedName));
      if (price?.offers || price?.url) return price;
    } catch (error) {
      console.warn("PlayStation oyun sayfası okunamadı:", error);
    }
  }
  return { error: "network", url: `https://store.playstation.com/${locale}/search/${encodeURIComponent(name)}` };
}

async function getPrice({ country, name, appId }) {
  // Ayar kapalıyken ya da izin yokken PS Store'a hiç istek gitmez.
  const setting = async (name) => (await api.storage.local.get(name))[name];
  if ((await setting("showPrice")) !== true) return { disabled: true };
  const withMember = (await setting("memberPrice")) === true;
  const bothConsoles = (await setting("bothConsoles")) === true;
  if (!(await api.permissions.contains(STORE_ORIGINS))) return { disabled: true };

  const key = `price:${country}:${appId}:${withMember ? "member" : "public"}:${bothConsoles ? "both" : "ps5"}`;
  const cached = (await api.storage.session.get(key))[key];
  if (cached && Date.now() - cached.fetchedAt < (cached.price.none || cached.price.error ? NO_PRICE_CACHE_MS : PRICE_CACHE_MS)) return cached.price;

  const { locale } = PSPlusCountries.byCode[country];
  let conceptId = PSPlusOverrides.same[appId]?.[0];
  try {
    const catalog = await getCatalog(country);
    conceptId = PSPlusMatch.find(indexFor(country, catalog), name, appId, PSPlusOverrides)?.item.id ?? conceptId;
  } catch {
    // Katalog alınamasa da fiyat aranabilir.
  }
  const searchName = PSPlusOverrides.searchAs[appId] ?? name;
  let price;
  let refused = false;
  if (conceptId) {
    price = await conceptPrice(locale, conceptId);
  } else {
    const { searchRefusedAt } = await api.storage.session.get("searchRefusedAt");
    refused = Date.now() - searchRefusedAt < SEARCH_REFUSED_MS;
    if (!refused) {
      try {
        price = await searchPrice(country, locale, searchName, { withMember, bothConsoles });
      } catch (error) {
        console.warn("PS Store araması başarısız:", error);
        refused = error.status === 403;
        if (refused) await api.storage.session.set({ searchRefusedAt: Date.now() });
      }
    }
    price ??= await priceWithoutSearch(locale, searchName, appId);
  }
  // Bağlantı sorununda sonuç saklanmaz; arama reddedildiyse aynı adımlar hemen yinelenmesin diye saklanır.
  if (price.error && !refused) return price;
  if (price.offers) {
    if (!bothConsoles) price.offers.length = 1;
    // Etiket, iki konsol da istenince ya da oyunun PS5 sürümü olmayınca gösterilir.
    price.labelConsoles = bothConsoles || !price.offers[0].consoles.includes("PS5");
    if (!withMember) for (const offer of price.offers) delete offer.member;
  }
  await api.storage.session.set({ [key]: { price, fetchedAt: Date.now() } });
  return price;
}

// İzin penceresi menüyü kapatabildiği için ayarı menü değil, iznin kendisi açar.
api.permissions.onAdded.addListener(async ({ origins = [] }) => {
  // Başka bir izin (ör. teknik veri) verilince kapalı fiyat ayarı açılmasın.
  if (!STORE_ORIGINS.origins.some((origin) => origins.includes(origin))) return;
  if (await api.permissions.contains(STORE_ORIGINS)) await api.storage.local.set({ showPrice: true });
});

api.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "price" && PSPlusCountries.byCode[message.country]) {
    getPrice(message).then(sendResponse, (error) => {
      console.error("PS Store fiyatı alınamadı:", error);
      sendResponse({ error: "network" });
    });
    return true;
  }
  if (message?.type === "technicalAllowed") {
    PSPlusFeedback.technicalAllowed(api).then(sendResponse, () => sendResponse(false));
    return true;
  }
  if (!["lookup", "lookupMany", "refresh"].includes(message?.type)) return;
  handle(message).then(sendResponse);
  return true;
});
