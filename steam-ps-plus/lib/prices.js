// PS Store yanıtlarından standart sürümün fiyatını seçer. Ağ isteği yapmaz.
globalThis.PSPlusPrices = (() => {
  const { normalize, normalizeLoose } = PSPlusMatch;
  const GAME_CLASSES = ["FULL_GAME", "GAME_BUNDLE"];
  // Adında bunlar geçen ürün üst sürümdür; Steam'deki ad da öyle demiyorsa fiyatı gösterilmez.
  const UPPER_EDITION = /\b(deluxe|premium|ultimate|gold|collectors|legendary|royal|extended|special)\b/;

  // Yalnızca PS Plus üyelerine verilen indirim herkesin fiyatı değildir; o durumda normal fiyat döner.
  function toPrice(raw) {
    if (!raw?.basePrice) return null;
    if (raw.isFree && !(raw.serviceBranding ?? []).includes("PS_PLUS")) return { free: true };
    const memberOnly = (raw.serviceBranding ?? []).some((service) => service !== "NONE");
    const discounted = !memberOnly && raw.discountedPrice && raw.discountedPrice !== raw.basePrice;
    if (!discounted) return { base: raw.basePrice, final: raw.basePrice, percent: null };
    const percent = raw.basePriceValue
      ? `-${Math.round((1 - raw.discountedValue / raw.basePriceValue) * 100)}%`
      : raw.discountText || null;
    return { base: raw.basePrice, final: raw.discountedPrice, percent };
  }

  // Kore mağazası ada desteklenen dilleri ekler: "ELDEN RING (한국어, 영어)".
  const LANGUAGE_NOTE = /\s*\((?:[^()]|\([^()]*\))*(?:한국어|영어|일어|일본어|중국어)(?:[^()]|\([^()]*\))*\)/g;
  const cleanName = (name) => name.replace(LANGUAGE_NOTE, "");
  // Ücretsiz "PS5 Upgrade" paketleri de oyun olarak sınıflanır ama oyunun kendisi değildir.
  const isUpgrade = (name) => /\bupgrade\b/i.test(name ?? "");

  // Oyun sayfasına gömülü verileri tek bir varlık tablosunda birleştirir.
  function readEntities(html) {
    const entities = {};
    for (const [, text] of html.matchAll(/<script[^>]*type="application\/json"[^>]*>([\s\S]*?)<\/script>/g)) {
      if (!text.includes('"cache"')) continue;
      let cache;
      try {
        ({ cache } = JSON.parse(text));
      } catch {
        continue;
      }
      for (const [key, value] of Object.entries(cache ?? {})) {
        if (!value || typeof value !== "object") continue;
        const entity = (entities[key] ??= {});
        for (const [field, v] of Object.entries(value)) {
          // Aynı ürün birkaç blokta geçer; eksik kopyalar dolu olanı ezmesin.
          if (v == null || (field === "webctas" && !v.some((c) => c?.__ref))) continue;
          entity[field] = v;
        }
      }
    }
    return entities;
  }

  // expectedName verilirse sayfa o oyuna ait değilken null döner.
  function fromConceptPage(html, conceptId, expectedName) {
    const entities = readEntities(html);
    const concept = entities[`Concept:${conceptId}`];
    if (!concept) throw new Error("unexpected page");
    const nameOf = (entity) => normalize(cleanName(entity.name ?? ""));
    if (expectedName && normalizeLoose(cleanName(concept.name ?? "")) !== normalizeLoose(expectedName)) return null;

    const priceOf = (product) => {
      for (const { __ref } of product?.webctas ?? []) {
        const cta = entities[__ref];
        // "Free" görünen süreli denemeler ve PS Plus teklifleri satın alma fiyatı değildir.
        if (!cta?.price || /TRIAL|DEMO|UPSELL/.test(cta.type) || cta.price.applicability !== "APPLICABLE") continue;
        const price = toPrice(cta.price);
        if (price) return price;
      }
      return null;
    };
    // Sony bazı ana oyunları da "PREMIUM" diye işaretler (ör. Dead by Daylight);
    // ürünün adı oyunun adıyla birebir aynıysa ana sürüm odur.
    const isMain = (product) => Boolean(product.name) && nameOf(product) === nameOf(concept);
    const isStandard = (product) => product.edition?.type !== "PREMIUM" || isMain(product);

    const main = entities[concept.defaultProduct?.__ref];
    if (main && isStandard(main) && priceOf(main)) return priceOf(main);
    const standard = (concept.products ?? [])
      .map(({ __ref }) => entities[__ref])
      .filter((p) => p && !isUpgrade(p.name) && priceOf(p))
      .filter((p) => isMain(p) || (p.edition?.type === "STANDARD" && GAME_CLASSES.includes(p.storeDisplayClassification)))
      .sort((a, b) => Number(Boolean(b.platforms?.includes("PS5"))) - Number(Boolean(a.platforms?.includes("PS5"))));
    return standard.length ? priceOf(standard[0]) : null;
  }

  // Dönen: { id, price } (ürün), { conceptId } (fiyatı kendi sayfasında),
  // { siblingId } (yalnızca başka bir sürümü ya da eklentisi listelenmiş) ya da null.
  function fromSearch(response, steamName) {
    const results = response?.data?.universalSearch?.results;
    if (!Array.isArray(results)) throw new Error("unexpected search response");
    const exact = normalize(steamName);
    const loose = normalizeLoose(steamName);
    const allowed = (name) => !UPPER_EDITION.test(normalize(name)) || UPPER_EDITION.test(exact);

    const products = results
      .filter((r) => r.__typename === "Product" && !isUpgrade(r.name) && toPrice(r.price))
      .map((r) => ({ ...r, name: cleanName(r.name) }))
      .sort((a, b) => Number(Boolean(b.platforms?.includes("PS5"))) - Number(Boolean(a.platforms?.includes("PS5"))));
    const games = products.filter((r) => GAME_CLASSES.includes(r.storeDisplayClassification));
    const product =
      games.find((r) => normalize(r.name) === exact) ??
      // Sony bazı ana oyunları üst sürüm diye sınıflar; yalnızca adı birebir aynıysa kabul edilir.
      products.find((r) => r.storeDisplayClassification === "PREMIUM_EDITION" && normalize(r.name) === exact) ??
      games.find((r) => normalizeLoose(r.name) === loose && allowed(r.name));
    if (product) return { id: product.id, price: toPrice(product.price) };
    const concept = results.find((r) => r.__typename === "Concept" && normalize(cleanName(r.name)) === exact);
    if (concept) return { conceptId: concept.id };

    const siblings = results.filter((r) => r.__typename === "Product" && normalize(r.name).startsWith(`${loose} `));
    const sibling =
      siblings.find((r) => ["PREMIUM_EDITION", ...GAME_CLASSES].includes(r.storeDisplayClassification)) ?? siblings[0];
    return sibling ? { siblingId: sibling.id } : null;
  }

  return { fromConceptPage, fromSearch };
})();
