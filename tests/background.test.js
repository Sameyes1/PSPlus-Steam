const test = require("node:test");
const assert = require("node:assert/strict");

const store = {};
const session = {};
const urls = [];
let listener;
let permissionAdded;
let online = true;
let allowed = true;
let fetchCount = 0;
let emptyList = false;

globalThis.browser = {
  storage: { local: { get: async (k) => ({ [k]: store[k] }), set: async (o) => Object.assign(store, o) },
    session: { get: async (k) => ({ [k]: session[k] }), set: async (o) => Object.assign(session, o) } },
  permissions: { contains: async () => allowed, onAdded: { addListener: (fn) => (permissionAdded = fn) } },
  runtime: { onMessage: { addListener: (fn) => (listener = fn) } },
};
globalThis.fetch = async (url) => {
  fetchCount++;
  urls.push(String(url));
  if (!online) throw new TypeError("offline");
  const classics = url.includes("plus-classics-list");
  const game = classics
    ? { conceptId: 2, name: "DOOM 3", nameEn: "DOOM 3", device: ["PS4"] }
    : { conceptId: 1, name: "A Hat in Time", nameEn: "A Hat in Time", device: ["PS4"] };
  return { ok: true, json: async () => (emptyList ? [] : [{ games: [game] }]) };
};
console.error = () => {};
for (const file of ["lib/countries", "lib/overrides", "lib/concepts", "lib/match", "lib/prices", "background"]) require(`../steam-ps-plus/${file}.js`);

const send = (message) => new Promise((resolve) => listener(message, null, resolve));
const lookup = (name, country = "TR") => send({ type: "lookup", country, name, appId: 1 });

test("seviye doğru, liste önbellekten gelir", async () => {
  const [hat, doom] = await Promise.all([lookup("A Hat in Time"), lookup("DOOM 3")]);
  assert.equal(hat.match.item.tier, "extra");
  assert.equal(doom.match.item.tier, "top");
  assert.equal((await lookup("Chained Beasts")).match, null);
  assert.equal(fetchCount, 2);
});

test("kartlar için toplu sorgu yalnızca seviyeyi döner", async () => {
  const games = [{ appId: 10, name: "A Hat in Time" }, { appId: 11, name: "DOOM 3" }, { appId: 12, name: "Chained Beasts" }];
  assert.deepEqual(await send({ type: "lookupMany", country: "TR", games }), { tiers: { 10: "extra", 11: "top", 12: null } });
});

test("bağlantı yokken eski liste kullanılır ve belirtilir", async () => {
  store["catalog:TR"].fetchedAt = 0;
  online = false;
  const result = await lookup("A Hat in Time");
  assert.equal(result.stale, true);
  assert.equal(result.match.item.id, 1);
});

test("liste hiç yoksa 'yok' değil hata döner", async () => {
  assert.deepEqual(await lookup("A Hat in Time", "US"), { error: "network" });
  allowed = false;
  assert.deepEqual(await lookup("A Hat in Time", "US"), { error: "permission" });
  online = allowed = true;
  emptyList = true;
  assert.deepEqual(await lookup("A Hat in Time", "DE"), { error: "network" });
});

test("fiyat ayarı kapalıyken ya da izin yokken PS Store'a istek gitmez", async () => {
  emptyList = false;
  const ask = () => send({ type: "price", country: "TR", name: "Chained Beasts", appId: 5 });
  assert.deepEqual(await ask(), { disabled: true });
  store.showPrice = true;
  allowed = false;
  assert.deepEqual(await ask(), { disabled: true });
  assert.equal(urls.filter((u) => /store\.playstation|web\.np/.test(u)).length, 0);
  allowed = true;
  assert.deepEqual(await ask(), { error: "network", url: "https://store.playstation.com/en-tr/search/Chained%20Beasts" });
  assert.equal(urls.filter((u) => u.includes("web.np")).length, 1);
});

test("fiyat ayarını yalnızca PS Store izni açar", async () => {
  allowed = true;
  store.showPrice = false;
  await permissionAdded({ permissions: [], origins: [], data_collection: ["technicalAndInteraction"] });
  assert.equal(store.showPrice, false);
  await permissionAdded({ permissions: [], origins: ["https://store.playstation.com/*", "https://web.np.playstation.com/*"] });
  assert.equal(store.showPrice, true);
});

test("fiyatı olmayan oyunun PS Store sayfa adresi yine de döner", async () => {
  online = allowed = true;
  emptyList = false;
  store.showPrice = true;
  const concept = { __typename: "Concept", id: "77", name: "Alien: Isolation 2" };
  const plain = globalThis.fetch;
  let redirect = null;
  globalThis.fetch = async (url) => {
    if (url.includes("web.np")) return { ok: true, json: async () => ({ data: { universalSearch: { results: [concept] } } }) };
    if (!url.includes("/concept/")) return plain(url);
    const cache = { "Concept:77": { name: concept.name, products: [] } };
    return { ok: true, url: redirect ?? url, text: async () => `<script type="application/json">${JSON.stringify({ cache })}</script>` };
  };
  const ask = (name, appId) => send({ type: "price", country: "TR", name, appId });
  assert.deepEqual(await ask("Alien: Isolation 2", 71), { none: true, url: "https://store.playstation.com/en-tr/concept/77" });
  assert.deepEqual(await ask("Alien", 72), { none: true });
  redirect = "https://store.playstation.com/en-tr/error?widgetStatusCode=204";
  assert.deepEqual(await ask("Alien: Isolation 2", 73), { none: true });
  globalThis.fetch = plain;
});

test("PS Store'daki geçici hata yinelenir, 'fiyat yok' sonucu kısa süre saklanır", async () => {
  online = allowed = true;
  store.showPrice = true;
  const plain = globalThis.fetch;
  const product = {
    __typename: "Product", id: "P1", name: "RoboCop: Rogue City", storeDisplayClassification: "FULL_GAME", platforms: ["PS5"],
    price: { basePrice: "10 TL", discountedPrice: "10 TL", serviceBranding: ["NONE"], isFree: false },
  };
  let answers;
  let calls = 0;
  globalThis.fetch = async (url) => {
    if (!url.includes("web.np")) return plain(url);
    calls++;
    const answer = answers.shift();
    if (typeof answer === "number") return { ok: false, status: answer };
    return { ok: true, status: 200, json: async () => ({ data: { universalSearch: { results: answer } } }) };
  };
  const ask = (appId) => send({ type: "price", country: "TR", name: product.name, appId });

  answers = [503, [product]];
  assert.equal((await ask(81)).offers[0].final, "10 TL");
  answers = [404, [product]];
  assert.equal((await ask(82)).error, "network"); // kalıcı hata yinelenmez
  assert.equal(calls, 3);

  answers = [[], [product]];
  assert.deepEqual(await ask(83), { none: true });
  assert.deepEqual(await ask(83), { none: true });
  assert.equal(calls, 4);
  for (const key of Object.keys(session)) if (key.includes(":83:")) session[key].fetchedAt -= 6 * 60 * 1000;
  assert.equal((await ask(83)).offers[0].final, "10 TL");
  globalThis.fetch = plain;
});

test("arama reddedilirse fiyat playstation.com oyun sayfasından bulunur, yoksa arama linki döner", async () => {
  online = allowed = true;
  store.showPrice = true;
  const plain = globalThis.fetch;
  const text = (body) => ({ ok: true, status: 200, url: "", redirected: false, text: async () => body });
  const concept = {
    "Concept:9": { name: "RoboCop: Rogue City", defaultProduct: { __ref: "Product:P" } },
    "Product:P": { name: "RoboCop: Rogue City", platforms: ["PS5"], webctas: [{ __ref: "c" }] },
    c: { type: "ADD_TO_CART", price: { basePrice: "10 TL", discountedPrice: "10 TL", applicability: "APPLICABLE", serviceBranding: ["NONE"] } },
  };
  globalThis.fetch = async (url) => {
    if (url.includes("web.np")) return { ok: false, status: 403 };
    if (url.endsWith("/en-tr/games/robocop-rogue-city/") || url.endsWith("/games/robocop/") || url.endsWith("/games/hades-2/")) return text('<meta name="conceptId" content="9" />');
    if (url.endsWith("/concept/9")) return text(`<script type="application/json">${JSON.stringify({ cache: concept })}</script>`);
    if (url.includes("/games/")) return { ok: false, status: 404 };
    return plain(url);
  };
  const ask = (name, appId) => send({ type: "price", country: "TR", name, appId });
  const found = await ask("RoboCop: Rogue City", 91);
  assert.equal(found.offers[0].final, "10 TL");
  assert.equal(found.offers[0].url, "https://store.playstation.com/en-tr/concept/9");
  // Sayfa başka bir oyuna aitse fiyatı gösterilmez.
  assert.deepEqual(await ask("RoboCop", 92), { error: "network", url: "https://store.playstation.com/en-tr/search/RoboCop" });
  // Adresteki rakam addakinden farklı yazılmış olabilir (hades-2 / Hades II).
  concept["Concept:9"].name = concept["Product:P"].name = "Hades II";
  assert.equal((await ask("Hades II", 95)).offers[0].final, "10 TL");
  // Tanıtım sayfası olmayan oyunun numarası eklentiyle gelen listeden bulunur.
  PSPlusConcepts.all().set(94, 9);
  assert.equal((await ask("Listed Game", 94)).offers[0].final, "10 TL");
  assert.equal(PSPlusConcepts.get(274520), 232700); // Darkwood
  assert.deepEqual(await ask("Darkwood", 93), { error: "network", url: "https://store.playstation.com/en-tr/search/Darkwood" });
  globalThis.fetch = plain;
});

test("arama 403 aldıktan sonra yeniden denenmez, sonuçsuz oyun kısa süre saklanır", async () => {
  online = allowed = true;
  store.showPrice = true;
  delete session.searchRefusedAt;
  const plain = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (url) => {
    if (!/web\.np|\/games\/|\/concept\//.test(url)) return plain(url);
    asked.push(url);
    return { ok: false, status: url.includes("web.np") ? 403 : 404 };
  };
  const ask = (appId) => send({ type: "price", country: "TR", name: "Unknown Game", appId });
  const searches = () => asked.filter((url) => url.includes("web.np")).length;
  assert.equal((await ask(101)).error, "network");
  const first = asked.length;
  assert.equal((await ask(101)).error, "network"); // saklanan sonuç
  assert.equal(asked.length, first);
  await ask(102);
  assert.equal(searches(), 1);
  session.searchRefusedAt -= 61 * 60 * 1000;
  await ask(103);
  assert.equal(searches(), 2);
  delete session.searchRefusedAt;
  globalThis.fetch = plain;
});
