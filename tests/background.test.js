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
for (const file of ["lib/countries", "lib/overrides", "lib/match", "lib/prices", "background"]) require(`../steam-ps-plus/${file}.js`);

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
  assert.deepEqual(await ask(), { error: "network" });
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
