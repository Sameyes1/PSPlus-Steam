const test = require("node:test");
const assert = require("node:assert/strict");

const store = {};
let listener;
let online = true;
let allowed = true;
let fetchCount = 0;
let emptyList = false;

globalThis.browser = {
  storage: { local: { get: async (k) => ({ [k]: store[k] }), set: async (o) => Object.assign(store, o) } },
  permissions: { contains: async () => allowed },
  runtime: { onMessage: { addListener: (fn) => (listener = fn) } },
};
globalThis.fetch = async (url) => {
  fetchCount++;
  if (!online) throw new TypeError("offline");
  const classics = url.includes("plus-classics-list");
  const game = classics
    ? { conceptId: 2, name: "DOOM 3", nameEn: "DOOM 3", device: ["PS4"] }
    : { conceptId: 1, name: "A Hat in Time", nameEn: "A Hat in Time", device: ["PS4"] };
  return { ok: true, json: async () => (emptyList ? [] : [{ games: [game] }]) };
};
console.error = () => {};
for (const file of ["lib/countries", "lib/overrides", "lib/match", "background"]) require(`../steam-ps-plus/${file}.js`);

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
