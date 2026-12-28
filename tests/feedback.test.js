const test = require("node:test");
const assert = require("node:assert/strict");
require("../steam-ps-plus/lib/feedback.js");
const { url, priceSummary } = PSPlusFeedback;

test("form adresi alanları doğru doldurur, boş bilgiyi atlar", () => {
  const query = new URL(url({ type: "bug", game: "Ratchet & Clank: Rift Apart", info: { Country: "TR", Price: "" } })).searchParams;
  assert.equal(query.get("entry.1120898803"), "Bug / Hata");
  assert.equal(query.get("entry.631101854"), "Ratchet & Clank: Rift Apart");
  assert.equal(query.get("entry.1559325408"), "Country: TR");
  const request = new URL(url({ type: "request", info: { Version: "1" } })).searchParams;
  assert.equal(request.get("entry.1120898803"), "Request / İstek");
  assert.equal(request.has("entry.631101854"), false);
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
