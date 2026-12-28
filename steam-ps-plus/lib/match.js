// Steam ile PlayStation ortak bir oyun kimliği paylaşmadığı için eşleştirme isimle yapılır.
// Bilerek "benzerlik puanı" kullanılmıyor: yanlış "dahil" demek, bulamamaktan daha kötü.
globalThis.PSPlusMatch = (() => {
  const PLATFORM = "(?:PS\\s?[45]|PlayStation\\s?[45])";
  const PLATFORM_SUFFIX = new RegExp(
    `[\\s\\-–|]*[([]?\\s*(?:for\\s+)?${PLATFORM}(?:\\s*(?:&|and|/|,|\\+)\\s*${PLATFORM})*(?:\\s+(?:version|edition))?\\s*[)\\]]?\\s*$`,
    "i"
  );
  // Aynı oyunun mağaza paketini belirten, oyunu değiştirmeyen ekler.
  const PACKAGING = /[\s\-–:|]*\b(?:digital\s+)?(?:standard|cross-gen)(?:\s+digital)?\s+(?:edition|bundle)\s*$/i;
  const EDITION = new RegExp(
    "\\s(?:the )?(?:(?:digital|deluxe|definitive|complete|ultimate|gold|goty|game of the year|enhanced|special|" +
      "legendary|premium|console|windows|pc|steam|royal|final|launch|collectors|extended|day one|" +
      "\\d+(?:th|st|nd|rd)? (?:year )?anniversary|anniversary) )+edition$|\\s(?:game of the year|goty)$"
  );

  function normalize(name) {
    let s = name.replace(/[™®©℠]/g, " ").replace(/\s+/g, " ").trim();
    for (let previous; previous !== s; ) {
      previous = s;
      s = s.replace(PLATFORM_SUFFIX, "").replace(PACKAGING, "").trim();
    }
    return s
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/['’‘`´]/g, "")
      .replace(/&/g, " and ")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
  }

  // Sürüm adı, parantez içi ek ve "/" sonrası ikinci dil atılmış hâl:
  // "X (2001)", "X: Definitive Edition" ve "X / エックス" -> "x".
  function normalizeLoose(name) {
    const s = normalize(name.replace(/\s+\/\s.*$/, "").replace(/\s*[([][^)\]]*[)\]]\s*$/, ""));
    return s.replace(EDITION, "") || s;
  }

  function createIndex(items) {
    const index = { byId: new Map(), exact: new Map(), loose: new Map() };
    const add = (map, key, item) => {
      if (!key) return;
      if (map.has(key)) map.get(key).push(item);
      else map.set(key, [item]);
    };
    // PS4 ve PS5 sürümleri aynı numarayla ayrı ayrı listelenebilir; konsolları birleştirilir.
    const devices = new Map();
    const keyOf = ({ id, tier }) => `${id}:${tier}`;
    for (const item of items) devices.set(keyOf(item), [...(devices.get(keyOf(item)) ?? []), ...(item.devices ?? [])]);
    for (const listed of items) {
      const item = { ...listed, devices: [...new Set(devices.get(keyOf(listed)))] };
      if (!index.byId.has(item.id)) index.byId.set(item.id, item);
      for (const name of item.names) {
        add(index.exact, normalize(name), item);
        add(index.loose, normalizeLoose(name), item);
      }
    }
    return index;
  }

  // Dönen "exact" false ise PlayStation'daki ad farklıdır.
  function find(index, steamName, appId, overrides) {
    const same = overrides.same[appId];
    if (same) {
      const id = same.find((i) => index.byId.has(i));
      return id ? { item: index.byId.get(id), exact: false } : null;
    }
    const excluded = overrides.different[appId] ?? [];
    const pick = (items) => items?.find((i) => !excluded.includes(i.id));
    const exact = pick(index.exact.get(normalize(steamName)));
    if (exact) return { item: exact, exact: true };
    const loose = pick(index.loose.get(normalizeLoose(steamName)));
    return loose ? { item: loose, exact: false } : null;
  }

  return { normalize, normalizeLoose, createIndex, find };
})();
