// steam-ps-plus/lib/concepts.js dosyasını Wikidata'dan (CC0) yeniden üretir: node tools/update-concepts.mjs
// Wikidata'da yalnızca ürün numarası olan oyunların oyun numarası PS Store'daki ürün sayfasından okunur.
// Önceki listede bulunanlar yeniden sorulmaz.
import fs from "node:fs";
import "../steam-ps-plus/lib/match.js";
import "../steam-ps-plus/lib/concepts.js";

const OUTPUT = new URL("../steam-ps-plus/lib/concepts.js", import.meta.url);
const PRODUCT_ID = /^[A-Z]{2}\d{4}-(?:CUSA|PPSA)\d{5}_00-[A-Z0-9]{16}$/; // PS4 ve PS5; PS3 ve Vita alınmaz
const PARALLEL = 4;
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

async function steamNames(appIds) {
  const names = new Map();
  for (let i = 0; i < appIds.length; i += 100) {
    const input = {
      ids: appIds.slice(i, i + 100).map((appid) => ({ appid: Number(appid) })),
      context: { language: "english", country_code: "US" },
    };
    const response = await fetch(
      `https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`,
      { signal: AbortSignal.timeout(30000) }
    );
    if (!response.ok) throw new Error(`Steam HTTP ${response.status}`);
    for (const item of (await response.json()).response.store_items ?? []) names.set(String(item.appid ?? item.id), item.name);
  }
  return names;
}

// Sayfanın yalnızca oyun adının geçtiği baş kısmı indirilir.
async function conceptOfProduct(locale, id) {
  const response = await fetch(`https://store.playstation.com/${locale}/product/${id}`, { signal: AbortSignal.timeout(20000) });
  if ([403, 429].includes(response.status)) throw Object.assign(new Error(`PS Store HTTP ${response.status}`), { refused: true });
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
const names = await steamNames(queue);
const total = queue.length;
const skipped = { sayfaYok: 0, adFarkli: [], hata: 0 };
let refused = false;

async function work() {
  while (queue.length && !refused) {
    const steam = queue.shift();
    const name = names.get(steam);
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

const pairs = [...concepts].sort(([a], [b]) => a - b);
const lines = [];
for (let i = 0; i < pairs.length; i += 10) lines.push(`  ${pairs.slice(i, i + 10).map((pair) => pair.join(": ")).join(", ")},`);
fs.writeFileSync(
  OUTPUT,
  `// Steam oyun numarası -> PS Store oyun numarası. Kaynak: Wikidata (CC0).
// Elle düzenlenmez; tools/update-concepts.mjs üretir.
globalThis.PSPlusConcepts = {
${lines.join("\n")}
};
`
);
console.log(`${pairs.length} oyun yazıldı: ${fromConcepts} doğrudan, ${pairs.length - fromConcepts} ürün numarasından (${total} yeni sorgu)`);
console.log(`Alınmayan: ${skipped.sayfaYok} sayfası yok, ${skipped.adFarkli.length} adı farklı, ${skipped.hata} hata${refused ? "; PS Store reddetti, yarıda kesildi" : ""}`);
if (process.argv.includes("--ayrinti")) console.log(skipped.adFarkli.join("\n"));
