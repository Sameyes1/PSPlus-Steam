const test = require("node:test");
const assert = require("node:assert/strict");
require("../steam-ps-plus/lib/match.js");
require("../steam-ps-plus/lib/prices.js");
const { fromConceptPage, fromSearch } = PSPlusPrices;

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
