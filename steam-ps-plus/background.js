const api = globalThis.browser ?? globalThis.chrome;

const ORIGIN = { origins: ["https://www.playstation.com/*"] };
const STORE_ORIGINS = { origins: ["https://store.playstation.com/*", "https://web.np.playstation.com/*"] };
const CACHE_MS = 12 * 60 * 60 * 1000;
const PRICE_CACHE_MS = 60 * 60 * 1000;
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

async function storeFetch(url, options = {}) {
  const response = await fetch(url, { credentials: "omit", signal: AbortSignal.timeout(20000), ...options });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response;
}

async function conceptPrice(locale, conceptId, expectedName) {
  const url = `https://store.playstation.com/${locale}/concept/${conceptId}`;
  const price = PSPlusPrices.fromConceptPage(await (await storeFetch(url)).text(), conceptId, expectedName);
  return price ? { ...price, url } : { none: true };
}

async function conceptOfProduct(locale, productId) {
  const page = await (await storeFetch(`https://store.playstation.com/${locale}/product/${productId}`)).text();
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

async function searchPrice(country, locale, name) {
  let found = await searchStore(country, locale, name);
  if (!found?.price && !found?.conceptId && /^(ja|ko|zh)-/.test(locale)) {
    // Bu mağazalarda oyun adı yerel dilde olabilir: oyun numarası ABD mağazasından bulunur.
    found = await searchStore("US", "en-us", name);
    if (found?.id) found = { conceptId: await conceptOfProduct("en-us", found.id) };
  }
  if (found?.conceptId) return conceptPrice(locale, found.conceptId);
  if (found?.siblingId) {
    // Ana oyun arama sonuçlarında yoksa, listelenen sürümünün bağlı olduğu oyun sayfasına bakılır.
    const conceptId = await conceptOfProduct(locale, found.siblingId);
    return conceptId ? conceptPrice(locale, conceptId, name) : { none: true };
  }
  if (!found?.price) return { none: true };
  return { ...found.price, url: `https://store.playstation.com/${locale}/product/${found.id}` };
}

async function getPrice({ country, name, appId }) {
  // Ayar kapalıyken ya da izin yokken PS Store'a hiç istek gitmez.
  if ((await api.storage.local.get("showPrice")).showPrice !== true) return { disabled: true };
  if (!(await api.permissions.contains(STORE_ORIGINS))) return { disabled: true };

  const key = `price:${country}:${appId}`;
  const cached = (await api.storage.session.get(key))[key];
  if (cached && Date.now() - cached.fetchedAt < PRICE_CACHE_MS) return cached.price;

  const { locale } = PSPlusCountries.byCode[country];
  let conceptId = PSPlusOverrides.same[appId]?.[0];
  try {
    const catalog = await getCatalog(country);
    conceptId = PSPlusMatch.find(indexFor(country, catalog), name, appId, PSPlusOverrides)?.item.id ?? conceptId;
  } catch {
    // Katalog alınamasa da fiyat aranabilir.
  }
  const price = conceptId
    ? await conceptPrice(locale, conceptId)
    : await searchPrice(country, locale, PSPlusOverrides.searchAs[appId] ?? name);
  await api.storage.session.set({ [key]: { price, fetchedAt: Date.now() } });
  return price;
}

// İzin penceresi menüyü kapatabildiği için ayarı menü değil, iznin kendisi açar.
api.permissions.onAdded.addListener(async () => {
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
  if (!["lookup", "lookupMany", "refresh"].includes(message?.type)) return;
  handle(message).then(sendResponse);
  return true;
});
