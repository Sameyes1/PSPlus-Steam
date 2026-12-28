const test = require("node:test");
const assert = require("node:assert/strict");
require("../steam-ps-plus/lib/feedback.js");
const { url, priceSummary, technicalAllowed } = PSPlusFeedback;

test("form adresi alanları doğru doldurur, boş bilgiyi atlar", () => {
  const query = new URL(url({ type: "bug", game: "Ratchet & Clank: Rift Apart", info: { Country: "TR", Price: "" } })).searchParams;
  assert.equal(query.get("entry.1120898803"), "Bug / Hata");
  assert.equal(query.get("entry.631101854"), "Ratchet & Clank: Rift Apart");
  assert.equal(query.get("entry.1559325408"), "Country: TR");
  const request = new URL(url({ type: "request", technical: { Version: "1" } })).searchParams;
  assert.equal(request.get("entry.1559325408"), "Version: 1");
  assert.equal(request.get("entry.1120898803"), "Request / İstek");
  assert.equal(request.has("entry.631101854"), false);
});

test("teknik veri izni yoksa sürüm ve ayarlar forma girmez", async () => {
  const query = new URL(url({ type: "request", technical: false })).searchParams;
  assert.equal(query.has("entry.1559325408"), false);
  const api = (granted, manifest = { browser_specific_settings: {} }) => ({
    permissions: { getAll: async () => granted },
    runtime: { getManifest: () => manifest },
  });
  assert.equal(await technicalAllowed(api({ data_collection: ["technicalAndInteraction"] })), true);
  assert.equal(await technicalAllowed(api({ data_collection: ["websiteContent"] })), false);
  assert.equal(await technicalAllowed(api({})), false);
  assert.equal(await technicalAllowed(api({}, {})), true, "Chrome");
});

test("fiyat özeti", () => {
  assert.equal(priceSummary(undefined), "off");
  assert.equal(priceSummary({ none: true }), "not found");
  assert.equal(priceSummary({ error: "network" }), "error");
  const offers = [
    { consoles: ["PS5"], base: "749 TL", final: "524 TL", member: { final: "349 TL" } },
    { consoles: ["PS4"], base: "10 TL", final: "10 TL" },
    { consoles: [], free: true },
  ];
  assert.equal(priceSummary({ offers }), "PS5 524 TL (749 TL), PS Plus 349 TL; PS4 10 TL; free");
});
