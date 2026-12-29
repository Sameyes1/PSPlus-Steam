const test = require("node:test");
const assert = require("node:assert/strict");
require("../steam-ps-plus/lib/match.js");
require("../steam-ps-plus/lib/prices.js");
const { fromProductPage } = PSPlusPrices;
// Çoğu test yalnızca ilk (öncelikli) ürüne bakar.
const fromConceptPage = (...args) => PSPlusPrices.fromConceptPage(...args)?.[0]?.price ?? null;
const fromSearch = (...args) => {
  const found = PSPlusPrices.fromSearch(...args);
  return found?.products ? found.products[0] : found;
};

const cta = (type, base, final, extra = {}) => ({
  type,
  price: { basePrice: base, discountedPrice: final, basePriceValue: 1000, discountedValue: 330, applicability: "APPLICABLE", serviceBranding: ["NONE"], isFree: false, ...extra },
});
const page = (...caches) => caches.map((cache) => `<script id="x" type="application/json">${JSON.stringify({ args: {}, cache })}</script>`).join("");
const ref = (__ref) => ({ __ref });

test("süreli deneme ve PS Plus teklifi fiyat sayılmaz", () => {
  const html = page(
    { "Concept:1": { defaultProduct: ref("Product:a") }, "Product:a": { webctas: [ref("t"), ref("u"), ref("c")] } },
    {
      t: cta("DOWNLOAD_TRIAL", "Free", "Free", { isFree: true }),
      u: cta("UPSELL_PS_PLUS_GAME_CATALOG", "10 TL", "Included", { applicability: "UPSELL", serviceBranding: ["PS_PLUS"] }),
      c: cta("ADD_TO_CART", "10 TL", "3,30 TL"),
    },
    { "Concept:1": { defaultProduct: null }, "Product:a": { webctas: [{ type: "ADD_TO_CART" }] } }
  );
  assert.deepEqual(fromConceptPage(html, 1), { base: "10 TL", final: "3,30 TL", percent: "-67%" });
});

test("ana ürün üst sürümse standart sürüm, onun da PS5'i seçilir", () => {
  const product = (type, c, platforms) => ({ edition: { type }, storeDisplayClassification: "FULL_GAME", platforms, webctas: [ref(c)] });
  const html = page({
    "Concept:1": { defaultProduct: ref("Product:d"), products: [ref("Product:d"), ref("Product:s4"), ref("Product:s5")] },
    "Product:d": product("PREMIUM", "c1", ["PS5"]),
    "Product:s4": product("STANDARD", "c2", ["PS4"]),
    "Product:s5": product("STANDARD", "c3", ["PS5"]),
    c1: cta("ADD_TO_CART", "99 TL", "99 TL"),
    c2: cta("ADD_TO_CART", "20 TL", "20 TL"),
    c3: cta("ADD_TO_CART", "30 TL", "30 TL"),
  });
  assert.equal(fromConceptPage(html, 1).final, "30 TL");
  assert.throws(() => fromConceptPage("<html></html>", 1));
});

const result = (name, storeDisplayClassification, base, final = base, extra = {}) => ({
  __typename: "Product", id: name, name, storeDisplayClassification, platforms: ["PS5"],
  price: { basePrice: base, discountedPrice: final, discountText: "-35%", serviceBranding: ["NONE"], isFree: false, ...extra },
});
const search = (results, name) => fromSearch({ data: { universalSearch: { results } } }, name);

test("aramada DLC, üst sürüm ve benzer adlar seçilmez", () => {
  const results = [
    result("Elden Ring Tarnished Pack", "OTHER", "5"),
    result("ELDEN RING", "ITEM", "1"),
    result("ELDEN RING Deluxe Edition", "PREMIUM_EDITION", "100"),
    result("ELDEN RING PS4 & PS5", "FULL_GAME", "60", "39"),
  ];
  assert.deepEqual(search(results, "ELDEN RING").price, { base: "60", final: "39", percent: "-35%" });
  assert.equal(search(results.slice(0, 3), "ELDEN RING").price, undefined);
  assert.equal(search([result("Revelations 2 Deluxe Edition", "FULL_GAME", "9")], "Revelations 2").price, undefined);
  assert.equal(search([result("Cassette Beasts", "FULL_GAME", "9")], "Chained Beasts"), null);
});

test("yalnızca üyelere özel indirim herkesin fiyatı gibi gösterilmez", () => {
  const [member] = [result("Oyun", "FULL_GAME", "10", "5", { serviceBranding: ["PS_PLUS"] })];
  assert.equal(search([member], "Oyun").price.final, "10");
});

test("ücretsiz oyun ve bozuk yanıt", () => {
  assert.deepEqual(search([result("Fortnite", "GAME_BUNDLE", "Free", "Free", { isFree: true })], "Fortnite").price, { free: true });
  assert.throws(() => fromSearch({ errors: [{}] }, "x"));
});

test("Kore'deki dil eki yok sayılır, tek sürümü üst sınıfta olan oyun bulunur", () => {
  assert.equal(search([result("ELDEN RING PS4 & PS5 (중국어(간체자), 한국어)", "FULL_GAME", "9")], "ELDEN RING").price.final, "9");
  assert.equal(search([result("Chained Echoes", "PREMIUM_EDITION", "9")], "Chained Echoes").price.final, "9");
});

test("Sony ana oyunu PREMIUM işaretlese de adı oyunla aynıysa fiyatı alınır", () => {
  const product = (name, c) => ({ name, edition: { type: "PREMIUM" }, storeDisplayClassification: "PREMIUM_EDITION", webctas: [ref(c)] });
  const html = page({
    "Concept:1": { name: "Dead by Daylight", defaultProduct: ref("Product:m"), products: [ref("Product:g"), ref("Product:m")] },
    "Product:g": product("Dead by Daylight - Gold Edition", "c1"),
    "Product:m": product("Dead by Daylight PS4® & PS5®", "c2"),
    c1: cta("ADD_TO_CART", "99 TL", "99 TL"),
    c2: cta("ADD_TO_CART", "10 TL", "4 TL", { discountedValue: 400 }),
  });
  assert.deepEqual(fromConceptPage(html, 1), { base: "10 TL", final: "4 TL", percent: "-60%" });
  assert.equal(fromConceptPage(html, 1, "Dead by Daylight").final, "4 TL");
  assert.equal(fromConceptPage(html, 1, "Dead"), null);
});

test("ana oyun aramada yoksa kardeş sürümü döner", () => {
  const results = [result("Oyun: Kostüm", "COSTUME", "1"), result("Oyun: Gold Edition", "GAME_BUNDLE", "9")];
  assert.deepEqual(search(results, "Oyun"), { siblingId: "Oyun: Gold Edition" });
});

test("ücretsiz PS5 yükseltmesi oyun sanılmaz, Kore'de addaki dil notları yok sayılır", () => {
  const results = [
    result("Nioh 2 Remastered (PS5 Upgrade)", "FULL_GAME", "Free", "Free", { isFree: true }),
    result("Nioh 2 Remastered – The Complete Edition PS4 & PS5", "PREMIUM_EDITION", "459"),
  ];
  assert.equal(search(results, "Nioh 2 Remastered – The Complete Edition").price.final, "459");
  const korean = result("Dead by Daylight (영어판/일어판) PS4® & PS5® (중국어(간체자), 한국어)", "PREMIUM_EDITION", "9");
  assert.equal(search([korean], "Dead by Daylight").price.final, "9");
});

test("üyelere özel indirim ayrı alanda döner, herkese açık fiyatı değiştirmez", () => {
  const plus = { applicability: "UPSELL", serviceBranding: ["PS_PLUS"] };
  const build = (memberValue) => page({
    "Product:a": { webctas: [ref("i"), ref("m"), ref("c")] },
    i: cta("UPSELL_PS_PLUS_GAME_CATALOG", "10 TL", "Included", { ...plus, discountedValue: 0 }),
    m: cta("UPSELL_PS_PLUS_DISCOUNT", "10 TL", "7 TL", { ...plus, discountedValue: memberValue }),
    c: cta("ADD_TO_CART", "10 TL", "8 TL", { discountedValue: 800 }),
  });
  assert.deepEqual(fromProductPage(build(700), "a"), { base: "10 TL", final: "8 TL", percent: "-20%", member: { final: "7 TL", percent: "-30%" } });
  assert.equal(fromProductPage(build(800), "a").member, undefined);
});

test("aramada yalnızca ek indirim teklifi üye fiyatı sayılır", () => {
  const offer = (upsellText, branding = "PS_PLUS") =>
    search([result("Oyun", "FULL_GAME", "10", "8", { upsellServiceBranding: [branding], upsellText })], "Oyun").memberOffer;
  assert.equal(offer("Save 5% more"), true);
  assert.equal(offer("Extra"), false);
  assert.equal(offer("Save 10%", "EA_ACCESS"), false);
});

test("ayrı satılan PS4 ve PS5 sürümleri PS5 başta olacak şekilde döner, üst sürüm eş sayılmaz", () => {
  const game = (name, platforms, base) => ({ ...result(name, "FULL_GAME", base), id: `${name} ${base}`, platforms });
  const all = [
    game("Darkwood - Special Edition", ["PS4"], "774"),
    game("Darkwood", ["PS4"], "649"),
    game("Darkwood", ["PS5"], "775"),
  ];
  const offers = (results) =>
    PSPlusPrices.fromSearch({ data: { universalSearch: { results } } }, "Darkwood").products.map((p) => [p.consoles.join(), p.price.final]);
  assert.deepEqual(offers(all), [["PS5", "775"], ["PS4", "649"]]);
  assert.deepEqual(offers([all[0], all[2]]), [["PS5", "775"]]);
  const local = page({
    "Concept:1": { name: "レガシー", defaultProduct: ref("Product:a"), products: [ref("Product:a"), ref("Product:b")] },
    "Product:a": { name: "『レガシー』PS5版", platforms: ["PS5"], webctas: [ref("c")] },
    "Product:b": { name: "『レガシー』PS4版", platforms: ["PS4"], webctas: [ref("c")] },
    c: cta("ADD_TO_CART", "¥9", "¥9"),
  });
  assert.equal(PSPlusPrices.fromConceptPage(local, 1).length, 2);
  assert.deepEqual(offers([game("Darkwood", ["PS4", "PS5"], "9"), all[1]]), [["PS4,PS5", "9"]]);

  const product = (name, platforms, c) => ({ name, platforms, edition: { type: "STANDARD" }, storeDisplayClassification: "FULL_GAME", webctas: [ref(c)] });
  const html = page({
    "Concept:1": { name: "Oyun", defaultProduct: ref("Product:p4"), products: [ref("Product:p4"), ref("Product:p5")] },
    "Product:p4": product("Oyun PS4 Version", ["PS4"], "c1"),
    "Product:p5": product("Oyun PS5 Version", ["PS5"], "c2"),
    c1: cta("ADD_TO_CART", "10 TL", "10 TL"),
    c2: cta("ADD_TO_CART", "20 TL", "20 TL"),
  });
  assert.deepEqual(PSPlusPrices.fromConceptPage(html, 1).map((p) => [p.id, p.consoles.join(), p.price.final]), [["p5", "PS5", "20 TL"], ["p4", "PS4", "10 TL"]]);
});

test("satışta olmayan oyunun sayfası fiyatsız döner, başka oyunun sayfası dönmez", () => {
  const html = page({ "Concept:1": { name: "Alien: Isolation 2", products: [] } });
  assert.deepEqual(PSPlusPrices.fromConceptPage(html, 1), []);
  assert.deepEqual(PSPlusPrices.fromConceptPage(html, 1, "Alien: Isolation 2"), []);
  assert.equal(PSPlusPrices.fromConceptPage(html, 1, "Alien Survival"), null);
});

test("'Unavailable' fiyat sayılmaz, yalnızca adı birebir aynı oyunun sayfası döner", () => {
  const results = [result("Game Y Upgrade", "ADD_ON_PACK", "Unavailable"), result("Game Y", "FULL_GAME", "Unavailable")];
  assert.deepEqual(search(results, "Game Y"), { unpricedId: "Game Y" });
  assert.equal(search(results, "Game Z"), null);
});

test("aynı sayfadaki başka oyunun fiyatı yerine yalnızca adı tutan ürün alınır", () => {
  const product = (name, c) => ({ name, edition: { type: "STANDARD" }, storeDisplayClassification: "FULL_GAME", platforms: ["PS4"], webctas: [ref(c)] });
  const html = page({
    "Concept:1": { name: "Red Dead Redemption 2", defaultProduct: ref("Product:r"), products: [ref("Product:r"), ref("Product:o")] },
    "Product:r": product("Red Dead Redemption 2", "c1"),
    "Product:o": product("Red Dead Online", "c2"),
    c1: cta("ADD_TO_CART", "20 TL", "20 TL"),
    c2: cta("ADD_TO_CART", "7 TL", "7 TL"),
  });
  assert.equal(fromConceptPage(html, 1).final, "20 TL");
  assert.equal(fromConceptPage(html, 1, undefined, "Red Dead Online").final, "7 TL");
  assert.deepEqual(PSPlusPrices.fromConceptPage(html, 1, undefined, "Başka Oyun"), []);
});
