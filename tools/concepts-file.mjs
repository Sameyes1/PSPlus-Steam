// lib/concepts.js dosyasının içeriğini [Steam numarası, PS Store numarası] çiftlerinden üretir.
export function conceptsFile(pairs) {
  let previous = 0;
  const values = [...pairs]
    .map((pair) => pair.map(Number))
    .sort(([a], [b]) => a - b)
    .map(([steam, concept]) => {
      const step = steam - previous;
      previous = steam;
      return `${step.toString(36)} ${concept.toString(36)}`;
    });
  const lines = [];
  for (let i = 0; i < values.length; i += 15) lines.push(values.slice(i, i + 15).join(" "));
  return `// Steam oyun numarası -> PS Store oyun numarası. Kaynak: Wikidata (CC0) ve PS Store.
// Elle düzenlenmez; tools/update-concepts.mjs üretir.
//
// Generated list of public game IDs, written compactly to keep the extension small.
// Each game is two base-36 numbers: the Steam app ID, as the difference from the previous one, and the PS Store concept ID.
globalThis.PSPlusConcepts = (() => {
  const LIST = \`
${lines.join("\n")}
\`;

  // Liste ancak ilk kez gerektiğinde açılır.
  let concepts;
  function all() {
    if (concepts) return concepts;
    concepts = new Map();
    const values = LIST.trim().split(/\\s+/);
    let steam = 0;
    for (let i = 0; i < values.length; i += 2) {
      steam += parseInt(values[i], 36);
      concepts.set(steam, parseInt(values[i + 1], 36));
    }
    return concepts;
  }

  return { all, get: (appId) => all().get(Number(appId)) };
})();
`;
}
