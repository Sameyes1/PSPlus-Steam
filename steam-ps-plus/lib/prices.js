// PS Store yanıtlarından standart sürümün fiyatını seçer. Ağ isteği yapmaz.
globalThis.PSPlusPrices = (() => {
  const { normalize, normalizeLoose } = PSPlusMatch;
  const GAME_CLASSES = ["FULL_GAME", "GAME_BUNDLE"];
  // Adında bunlar geçen ürün üst sürümdür; Steam'deki ad da öyle demiyorsa fiyatı gösterilmez.
  const UPPER_EDITION = /\b(deluxe|premium|ultimate|gold|collectors|legendary|royal|extended|special)\b/;

  const percentOf = ({ basePriceValue, discountedValue }) =>
    basePriceValue ? `-${Math.round((1 - discountedValue / basePriceValue) * 100)}%` : null;

  // Arama yalnızca "Save 5% more" der; üye fiyatının kendisi ürün sayfasındadır.
  const hasMemberOffer = (raw) => (raw.upsellServiceBranding ?? []).includes("PS_PLUS") && /[%％]/.test(raw.upsellText ?? "");

  // Yalnızca PS Plus üyelerine verilen indirim herkesin fiyatı değildir; o durumda normal fiyat döner.
  function toPrice(raw) {
    if (!raw?.basePrice) return null;
    if (raw.isFree && !(raw.serviceBranding ?? []).includes("PS_PLUS")) return { free: true };
    // Satışta olmayan üründe fiyat yerine "Unavailable" yazar.
    if (!/\p{Nd}/u.test(raw.basePrice)) return null;
    const memberOnly = (raw.serviceBranding ?? []).some((service) => service !== "NONE");
    const discounted = !memberOnly && raw.discountedPrice && raw.discountedPrice !== raw.basePrice;
    if (!discounted) return { base: raw.basePrice, final: raw.basePrice, percent: null };
    return { base: raw.basePrice, final: raw.discountedPrice, percent: percentOf(raw) ?? (raw.discountText || null) };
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

  // Ürünün herkese açık fiyatı; üyelere daha ucuzsa "member" alanında üye fiyatı da bulunur.
  function productPrice(entities, product) {
    const offers = (product?.webctas ?? []).map(({ __ref }) => entities[__ref]).filter((cta) => cta?.price);
    // "Free" görünen süreli denemeler ve PS Plus teklifleri satın alma fiyatı değildir.
    const sale = offers.find(
      ({ type, price }) => !/TRIAL|DEMO|UPSELL/.test(type) && price.applicability === "APPLICABLE" && toPrice(price)
    );
    if (!sale) return null;
    const price = toPrice(sale.price);
    if (price.free) return price;

    const publicValue = price.final === price.base ? sale.price.basePriceValue : sale.price.discountedValue;
    const [best] = offers
      .filter(({ type, price: p }) => type === "UPSELL_PS_PLUS_DISCOUNT" && p.discountedPrice && p.discountedValue < publicValue)
      .sort((x, y) => x.price.discountedValue - y.price.discountedValue);
    if (best) price.member = { final: best.price.discountedPrice, percent: percentOf(best.price) };
    return price;
  }

  function fromProductPage(html, productId) {
    const entities = readEntities(html);
    return productPrice(entities, entities[`Product:${productId}`]);
  }

  const runsOn = (product, platform) => Boolean(product.platforms?.includes(platform));
  const ps5First = (a, b) => Number(runsOn(b, "PS5")) - Number(runsOn(a, "PS5"));

  // PS4 ve PS5 sürümleri ayrı satılıyorsa seçilen ürünün diğer konsoldaki eşini de ekler; PS5 başta gelir.
  function withOtherConsole(main, products) {
    if (runsOn(main, "PS4") === runsOn(main, "PS5")) return [main];
    const missing = runsOn(main, "PS5") ? "PS4" : "PS5";
    // "Oyun PS5版" ve "Oyun PS4 버전" gibi yerel ekler de konsol adıyla birlikte atılır.
    const plain = (text) => normalize(text.replace(/PS\s?[45]\s*(?:版|버전)/g, " "));
    const name = plain(main.name ?? "");
    const others = products.filter((p) => p.id !== main.id && p.name && runsOn(p, missing));
    const other =
      others.find((p) => plain(p.name) === name) ??
      others.find((p) => normalizeLoose(p.name) === normalizeLoose(main.name ?? "") && !UPPER_EDITION.test(normalize(p.name)));
    return other ? [main, other].sort(ps5First) : [main];
  }

  const consolesOf = (product) => ["PS4", "PS5"].filter((platform) => runsOn(product, platform));

  // Dönen: [{ id, consoles, price }]; satışta sürüm yoksa boş dizi,
  // expectedName verilip sayfa o oyuna ait değilse null. productName verilirse yalnızca o addaki ürün alınır.
  function fromConceptPage(html, conceptId, expectedName, productName) {
    const entities = readEntities(html);
    const concept = entities[`Concept:${conceptId}`];
    if (!concept) throw new Error("unexpected page");
    const nameOf = (entity) => normalize(cleanName(entity.name ?? ""));
    if (expectedName && normalizeLoose(cleanName(concept.name ?? "")) !== normalizeLoose(expectedName)) return null;

    const priceOf = (product) => productPrice(entities, product);
    // Sony bazı ana oyunları da "PREMIUM" diye işaretler (ör. Dead by Daylight);
    // ürünün adı oyunun adıyla birebir aynıysa ana sürüm odur.
    const isMain = (product) => Boolean(product.name) && nameOf(product) === nameOf(concept);
    const isStandard = (product) => product.edition?.type !== "PREMIUM" || isMain(product);

    const read = ({ __ref }) => {
      const product = entities[__ref];
      return product && { ...product, id: __ref.replace(/^Product:/, ""), name: product.name && cleanName(product.name) };
    };
    const sold = (product) => Boolean(product) && !isUpgrade(product.name) && Boolean(priceOf(product));
    const products = (concept.products ?? []).map(read).filter(sold);
    const byDefault = concept.defaultProduct && read(concept.defaultProduct);
    const main = productName
      ? products.find((p) => normalize(p.name ?? "") === normalize(productName))
      : sold(byDefault) && isStandard(byDefault)
        ? byDefault
        : products
            .filter((p) => isMain(p) || (p.edition?.type === "STANDARD" && GAME_CLASSES.includes(p.storeDisplayClassification)))
            .sort(ps5First)[0];
    if (!main) return [];
    return withOtherConsole(main, products).map((p) => ({ id: p.id, consoles: consolesOf(p), price: priceOf(p) }));
  }

  // Dönen: { products: [{ id, consoles, price, memberOffer }] }, { conceptId } (fiyatı kendi sayfasında),
  // { unpricedId } (sayfası var, fiyatı yok), { siblingId } (yalnızca başka bir sürümü ya da eklentisi listelenmiş) ya da null.
  function fromSearch(response, steamName) {
    const results = response?.data?.universalSearch?.results;
    if (!Array.isArray(results)) throw new Error("unexpected search response");
    const exact = normalize(steamName);
    const loose = normalizeLoose(steamName);
    const allowed = (name) => !UPPER_EDITION.test(normalize(name)) || UPPER_EDITION.test(exact);

    const products = results
      .filter((r) => r.__typename === "Product" && !isUpgrade(r.name) && toPrice(r.price))
      .map((r) => ({ ...r, name: cleanName(r.name) }))
      .sort(ps5First);
    const games = products.filter((r) => GAME_CLASSES.includes(r.storeDisplayClassification));
    const product =
      games.find((r) => normalize(r.name) === exact) ??
      // Sony bazı ana oyunları üst sürüm diye sınıflar; yalnızca adı birebir aynıysa kabul edilir.
      products.find((r) => r.storeDisplayClassification === "PREMIUM_EDITION" && normalize(r.name) === exact) ??
      games.find((r) => normalizeLoose(r.name) === loose && allowed(r.name));
    if (product) {
      const sameKind = products.filter((r) => [...GAME_CLASSES, "PREMIUM_EDITION"].includes(r.storeDisplayClassification));
      return {
        products: withOtherConsole(product, sameKind).map((p) => ({
          id: p.id,
          consoles: consolesOf(p),
          price: toPrice(p.price),
          memberOffer: hasMemberOffer(p.price),
        })),
      };
    }
    const concept = results.find((r) => r.__typename === "Concept" && normalize(cleanName(r.name)) === exact);
    if (concept) return { conceptId: concept.id };
    const unpriced = results.find(
      (r) => r.__typename === "Product" && GAME_CLASSES.includes(r.storeDisplayClassification) && !toPrice(r.price) && normalize(cleanName(r.name)) === exact
    );
    if (unpriced) return { unpricedId: unpriced.id };

    const siblings = results.filter((r) => r.__typename === "Product" && normalize(r.name).startsWith(`${loose} `));
    const sibling =
      siblings.find((r) => ["PREMIUM_EDITION", ...GAME_CLASSES].includes(r.storeDisplayClassification)) ?? siblings[0];
    return sibling ? { siblingId: sibling.id } : null;
  }

  return { fromConceptPage, fromProductPage, fromSearch };
})();
