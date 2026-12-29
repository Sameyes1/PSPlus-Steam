// steam-ps-plus/lib/concepts.js dosyasını Wikidata'dan (CC0) yeniden üretir: node tools/update-concepts.mjs
// Wikidata'da yalnızca ürün numarası olan oyunların oyun numarası PS Store'daki ürün sayfasından okunur.
// Hiç numarası olmayan, Steam'de çok incelenmiş PS4/PS5 oyunları PS Store'da adıyla aranır.
// Önceki listede bulunanlar yeniden sorulmaz.
import fs from "node:fs";
import "../steam-ps-plus/lib/match.js";
import "../steam-ps-plus/lib/prices.js";
import "../steam-ps-plus/lib/overrides.js";
import "../steam-ps-plus/lib/concepts.js";

const OUTPUT = new URL("../steam-ps-plus/lib/concepts.js", import.meta.url);
const PRODUCT_ID = /^[A-Z]{2}\d{4}-(?:CUSA|PPSA)\d{5}_00-[A-Z0-9]{16}$/; // PS4 ve PS5; PS3 ve Vita alınmaz
const PARALLEL = 4;
const SEARCH_PARALLEL = 3;
const MIN_REVIEWS = 1000;
const SEARCH_HASH = fs.readFileSync(new URL("../steam-ps-plus/background.js", import.meta.url), "utf8").match(/SEARCH_HASH = "(\w+)"/)[1];
const known = globalThis.PSPlusConcepts;

async function wikidata(query) {
  const response = await fetch(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(query)}`, {
    headers: { accept: "application/sparql-results+json", "user-agent": "steam-concept-list-updater/1.0" },
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) throw new Error(`Wikidata HTTP ${response.status}`);
  return (await response.json()).results.bindings;
}

async function conceptsFromWikidata() {
  const rows = await wikidata(`SELECT ?steam ?concept ?rank WHERE {
    ?game wdt:P1733 ?steam; p:P12332 ?statement.
    ?statement ps:P12332 ?concept; wikibase:rank ?rank.
    FILTER(?rank != wikibase:DeprecatedRank)
  }`);
  const found = new Map(); // Steam numarası -> { all, preferred }
  for (const { steam, concept, rank } of rows) {
    if (!/^\d+$/.test(steam.value) || !/^\d+$/.test(concept.value)) continue;
    const entry = found.get(steam.value) ?? { all: new Set(), preferred: new Set() };
    entry.all.add(concept.value);
    if (rank.value.endsWith("PreferredRank")) entry.preferred.add(concept.value);
    found.set(steam.value, entry);
  }
  const concepts = new Map();
  for (const [steam, { all, preferred }] of found) {
    const ids = preferred.size ? preferred : all;
    // Birden çok numarası olan oyunda hangisinin doğru olduğu bilinemez; listeye alınmaz.
    if (ids.size === 1) concepts.set(steam, [...ids][0]);
  }
  // Yarım kalmış bir yanıt iyi listenin üstüne yazılmasın.
  if (concepts.size < 4000) throw new Error(`Beklenenden az oyun geldi: ${concepts.size}`);
  return concepts;
}

// Dönen: Map(Steam numarası -> [[mağaza, ürün numarası], ...])
async function productsFromWikidata() {
  const rows = await wikidata(`SELECT ?steam ?europe ?america WHERE {
    ?game wdt:P1733 ?steam.
    { ?game wdt:P5971 ?europe } UNION { ?game wdt:P5944 ?america }
    FILTER NOT EXISTS { ?game wdt:P12332 ?concept }
  }`);
  const products = new Map();
  for (const { steam, europe, america } of rows) {
    const id = (europe ?? america).value;
    if (!/^\d+$/.test(steam.value) || !PRODUCT_ID.test(id)) continue;
    const list = products.get(steam.value) ?? [];
    list.push([europe ? "en-gb" : "en-us", id]);
    products.set(steam.value, list);
  }
  return products;
}

async function gamesWithoutId() {
  const rows = await wikidata(`SELECT DISTINCT ?steam WHERE {
    ?game wdt:P1733 ?steam; wdt:P400 ?platform.
    VALUES ?platform { wd:Q5014725 wd:Q63184502 }
    FILTER NOT EXISTS { ?game wdt:P12332 ?concept }
  }`);
  return rows.map(({ steam }) => steam.value).filter((steam) => /^\d+$/.test(steam));
}

// Dönen: Map(Steam numarası -> { name, reviews })
async function steamGames(appIds) {
  const games = new Map();
  for (let i = 0; i < appIds.length; i += 100) {
    const input = {
      ids: appIds.slice(i, i + 100).map((appid) => ({ appid: Number(appid) })),
      context: { language: "english", country_code: "US" },
      data_request: { include_reviews: true },
    };
    const response = await fetch(
      `https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`,
      { signal: AbortSignal.timeout(30000) }
    );
    if (!response.ok) throw new Error(`Steam HTTP ${response.status}`);
    for (const item of (await response.json()).response.store_items ?? []) {
      if (item.name) games.set(String(item.appid ?? item.id), { name: item.name, reviews: item.reviews?.summary_filtered?.review_count ?? 0 });
    }
  }
  return games;
}

function refuseIfBlocked(response) {
  if ([403, 429].includes(response.status)) throw Object.assign(new Error(`PS Store HTTP ${response.status}`), { refused: true });
}

async function searchStore(name) {
  const query = new URLSearchParams({
    operationName: "getSearchResults",
    variables: JSON.stringify({ countryCode: "US", languageCode: "en", nextCursor: "", pageOffset: 0, pageSize: 24, searchTerm: name }),
    extensions: JSON.stringify({ persistedQuery: { version: 1, sha256Hash: SEARCH_HASH } }),
  });
  const response = await fetch(`https://web.np.playstation.com/api/graphql/v1/op?${query}`, {
    headers: { "content-type": "application/json", "x-psn-store-locale-override": "en-US" },
    signal: AbortSignal.timeout(20000),
  });
  refuseIfBlocked(response);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return PSPlusPrices.fromSearch(await response.json(), name);
}

// Adı farklı bir sayfa başka bir oyunun olabilir (ör. Red Dead Online, RDR2 sayfasında satılır):
// sayfada fiyatı okunan ürün, aramada bulunan ürün olmalı.
async function pageShowsProduct(conceptId, productId) {
  const response = await fetch(`https://store.playstation.com/en-us/concept/${conceptId}`, { signal: AbortSignal.timeout(20000) });
  refuseIfBlocked(response);
  if (!response.ok || response.url.includes("/error")) return false;
  return Boolean(PSPlusPrices.fromConceptPage(await response.text(), conceptId)?.some(({ id }) => id === productId));
}

// Sayfanın yalnızca oyun adının geçtiği baş kısmı indirilir.
async function conceptOfProduct(locale, id) {
  const response = await fetch(`https://store.playstation.com/${locale}/product/${id}`, { signal: AbortSignal.timeout(20000) });
  refuseIfBlocked(response);
  if (!response.ok || response.url.includes("/error")) {
    await response.body?.cancel();
    return null;
  }
  const decoder = new TextDecoder();
  let text = "";
  for await (const chunk of response.body) {
    text += decoder.decode(chunk, { stream: true });
    const match = text.match(/"Concept:(\d+)":\{[^}]*?"name":("(?:[^"\\]|\\.)*")/);
    if (match) return { id: match[1], name: JSON.parse(match[2]) };
  }
  return null;
}

const concepts = await conceptsFromWikidata();
const products = await productsFromWikidata();
const fromConcepts = concepts.size;
const queue = [];
for (const steam of products.keys()) {
  if (concepts.has(steam)) continue;
  if (known[steam]) concepts.set(steam, String(known[steam]));
  else queue.push(steam);
}
const names = await steamGames(queue);
const total = queue.length;
const skipped = { sayfaYok: 0, adFarkli: [], hata: 0 };
let refused = false;

async function work() {
  while (queue.length && !refused) {
    const steam = queue.shift();
    const name = names.get(steam)?.name;
    if (!name) continue;
    let found = null;
    try {
      for (const [locale, id] of products.get(steam)) if ((found = await conceptOfProduct(locale, id))) break;
    } catch (error) {
      // Mağaza reddederse ısrar edilmez; o ana kadar bulunanlar yazılır.
      if (error.refused) refused = true;
      skipped.hata++;
      continue;
    }
    if (!found) skipped.sayfaYok++;
    // Yanlış numara yanlış fiyat demektir; ad uyuşmuyorsa alınmaz.
    else if (PSPlusMatch.normalizeLoose(found.name) !== PSPlusMatch.normalizeLoose(name)) skipped.adFarkli.push(`${name} <> ${found.name}`);
    else concepts.set(steam, found.id);
  }
}
await Promise.all(Array.from({ length: PARALLEL }, work));
const fromProducts = concepts.size - fromConcepts;

const { concepts: manual, insideConcept, same } = PSPlusOverrides;
const unlisted = [];
for (const steam of await gamesWithoutId()) {
  if (concepts.has(steam) || manual[steam] || insideConcept[steam] || same[steam]) continue;
  if (known[steam]) concepts.set(steam, String(known[steam]));
  else unlisted.push(steam);
}
const games = await steamGames(unlisted);
const searchQueue = unlisted.filter((steam) => games.get(steam)?.reviews >= MIN_REVIEWS);
const searched = { toplam: searchQueue.length, yok: [], ortakSayfa: [], hata: 0 };

async function searchWork() {
  while (searchQueue.length && !refused) {
    const steam = searchQueue.shift();
    const { name } = games.get(steam);
    try {
      const found = await searchStore(name);
      if (found?.conceptId) {
        concepts.set(steam, String(found.conceptId));
        continue;
      }
      const productId = found?.products?.[0].id;
      const concept = productId && (await conceptOfProduct("en-us", productId));
      if (!concept) searched.yok.push(name);
      else if (
        PSPlusMatch.normalizeLoose(concept.name) === PSPlusMatch.normalizeLoose(name) ||
        (await pageShowsProduct(concept.id, productId))
      ) concepts.set(steam, concept.id);
      else searched.ortakSayfa.push(`${steam} ${name} <> ${concept.id} ${concept.name}`);
    } catch (error) {
      if (error.refused) refused = true;
      searched.hata++;
    }
  }
}
await Promise.all(Array.from({ length: SEARCH_PARALLEL }, searchWork));

const pairs = [...concepts].sort(([a], [b]) => a - b);
const lines = [];
for (let i = 0; i < pairs.length; i += 10) lines.push(`  ${pairs.slice(i, i + 10).map((pair) => pair.join(": ")).join(", ")},`);
fs.writeFileSync(
  OUTPUT,
  `// Steam oyun numarası -> PS Store oyun numarası. Kaynak: Wikidata (CC0) ve PS Store.
// Elle düzenlenmez; tools/update-concepts.mjs üretir.
globalThis.PSPlusConcepts = {
${lines.join("\n")}
};
`
);
console.log(`${pairs.length} oyun yazıldı: ${fromConcepts} doğrudan, ${fromProducts} ürün numarasından (${total} yeni sorgu), ${pairs.length - fromConcepts - fromProducts} aramadan (${searched.toplam} yeni sorgu)`);
console.log(`Alınmayan: ${skipped.sayfaYok} sayfası yok, ${skipped.adFarkli.length} adı farklı, ${skipped.hata} hata; aramada ${searched.yok.length} bulunamadı, ${searched.ortakSayfa.length} ortak sayfada, ${searched.hata} hata${refused ? "; PS Store reddetti, yarıda kesildi" : ""}`);
if (process.argv.includes("--ayrinti")) console.log(["ADI FARKLI", ...skipped.adFarkli, "ORTAK SAYFA", ...searched.ortakSayfa, "BULUNAMAYAN", ...searched.yok].join("\n"));
