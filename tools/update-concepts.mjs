// steam-ps-plus/lib/concepts.js dosyasını Wikidata'dan (CC0) yeniden üretir: node tools/update-concepts.mjs
import fs from "node:fs";

const QUERY = `SELECT ?steam ?concept ?rank WHERE {
  ?game wdt:P1733 ?steam; p:P12332 ?statement.
  ?statement ps:P12332 ?concept; wikibase:rank ?rank.
  FILTER(?rank != wikibase:DeprecatedRank)
}`;

const response = await fetch(`https://query.wikidata.org/sparql?format=json&query=${encodeURIComponent(QUERY)}`, {
  headers: { accept: "application/sparql-results+json", "user-agent": "steam-concept-list-updater/1.0" },
});
if (!response.ok) throw new Error(`HTTP ${response.status}`);
const rows = (await response.json()).results.bindings;

const found = new Map(); // Steam numarası -> { all, preferred }
for (const { steam, concept, rank } of rows) {
  if (!/^\d+$/.test(steam.value) || !/^\d+$/.test(concept.value)) continue;
  const entry = found.get(steam.value) ?? { all: new Set(), preferred: new Set() };
  entry.all.add(concept.value);
  if (rank.value.endsWith("PreferredRank")) entry.preferred.add(concept.value);
  found.set(steam.value, entry);
}

const pairs = [];
for (const [steam, { all, preferred }] of found) {
  const ids = preferred.size ? preferred : all;
  // Birden çok numarası olan oyunda hangisinin doğru olduğu bilinemez; listeye alınmaz.
  if (ids.size === 1) pairs.push([Number(steam), Number([...ids][0])]);
}
pairs.sort(([a], [b]) => a - b);
// Yarım kalmış bir yanıt iyi listenin üstüne yazılmasın.
if (pairs.length < 4000) throw new Error(`Beklenenden az oyun geldi: ${pairs.length}`);

const lines = [];
for (let i = 0; i < pairs.length; i += 10) lines.push(`  ${pairs.slice(i, i + 10).map((pair) => pair.join(": ")).join(", ")},`);
fs.writeFileSync(
  new URL("../steam-ps-plus/lib/concepts.js", import.meta.url),
  `// Steam oyun numarası -> PS Store oyun numarası. Kaynak: Wikidata (CC0).
// Elle düzenlenmez; tools/update-concepts.mjs üretir.
globalThis.PSPlusConcepts = {
${lines.join("\n")}
};
`
);
console.log(`${pairs.length} oyun yazıldı`);
