// Çalıştırmak için: node --test
const test = require("node:test");
const assert = require("node:assert/strict");
require("../steam-ps-plus/lib/countries.js");
require("../steam-ps-plus/lib/overrides.js");
require("../steam-ps-plus/lib/match.js");

const item = (id, ...names) => ({ id, names, devices: ["PS4"], tier: "extra" });
const find = (items, name, appId = 1) => PSPlusMatch.find(PSPlusMatch.createIndex(items), name, appId, PSPlusOverrides);

test("platform ekleri ve ticari marka işaretleri yok sayılır", () => {
  for (const [ps, steam] of [
    ["A Little to the Left PS4 & PS5", "A Little to the Left"],
    ["GODS EATER BURST PS4™ & PS5®", "Gods Eater Burst"],
    ["Terraria – PlayStation®4 Edition", "Terraria"],
    ["Train Sim World® 5: Standard Edition PS4 & PS5", "Train Sim World® 5"],
    ["The Crew Motorfest Cross-Gen Bundle", "The Crew Motorfest"],
    ["Watch Dogs®2", "Watch_Dogs® 2"],
    ["Another Crab’s Treasure", "Another Crab's Treasure"],
  ]) assert.equal(find([item(5, ps)], steam)?.exact, true, ps);
});

test("sürüm adı farkı eşleşir ama birebir sayılmaz", () => {
  for (const [ps, steam] of [
    ["Shadow of the Tomb Raider", "Shadow of the Tomb Raider: Definitive Edition"],
    ["Alone in the Dark: The New Nightmare (2001)", "Alone in the Dark: The New Nightmare"],
    ["Tomb Raider: Definitive Edition", "Tomb Raider Game of the Year"],
    ["STRIDER", "STRIDER™ / ストライダー飛竜®"],
  ]) assert.equal(find([item(5, ps)], steam)?.exact, false, ps);
});

test("devam oyunları ve benzer adlar eşleşmez", () => {
  for (const [ps, steam] of [
    ["Five Nights at Freddy's: Help Wanted", "Five Nights at Freddy's: Help Wanted 2"],
    ["Ratchet & Clank™", "Ratchet & Clank: Rift Apart"],
    ["The Last of Us™ Remastered", "The Last of Us™ Part II Remastered"],
    ["Hollow Knight Voidheart Edition", "Hollow Knight: Silksong"],
  ]) assert.equal(find([item(5, ps)], steam), null, ps);
});

test("aynı adlı remake, klasik oyunla karışmaz", () => {
  const classic = [item(10005150, "Resident Evil 2")];
  assert.equal(find(classic, "Resident Evil 2", 883710), null);
  assert.equal(find(classic, "Resident Evil 2 (1998)", 4249110).item.id, 10005150);
  assert.equal(find([...classic, item(7, "Resident Evil 2")], "Resident Evil 2", 883710).item.id, 7);
});

test("DOOM (2016), DOOM (1993) ile karışmaz", () => {
  assert.equal(find([item(233884, "DOOM (1993)")], "DOOM", 379720), null);
});

test("istisna listesindeki oyun farklı adla bulunur", () => {
  assert.equal(find([item(232654, "Hollow Knight Voidheart Edition")], "Hollow Knight", 367520).item.id, 232654);
});

test("ülke listesi tutarlı", () => {
  assert.equal(PSPlusCountries.byCode.TR.topTier, "Deluxe");
  assert.equal(PSPlusCountries.byCode.US.topTier, "Premium");
  for (const { code, name } of PSPlusCountries.list("tr")) {
    assert.match(PSPlusCountries.byCode[code].locale, /^[a-z]{2}-[a-z]{2}$/);
    assert.notEqual(name, code);
    assert.match(PSPlusCountries.byCode[code].currency, /^([A-Z]{3}|TL)$/, code);
  }
});

test("PS4 ve PS5 için ayrı listelenen oyunun konsolları birleşir, başka seviyeninki karışmaz", () => {
  const entry = (name, device, tier) => ({ id: 1, names: [name], devices: [device], tier });
  const index = PSPlusMatch.createIndex([
    entry("Hogwarts Legacy PS4 Version", "PS4", "extra"),
    entry("Hogwarts Legacy PS5 Version", "PS5", "extra"),
    entry("Hogwarts Legacy VR", "PSVR2", "top"),
  ]);
  const { item } = PSPlusMatch.find(index, "Hogwarts Legacy", 9, { same: {}, different: {} });
  assert.deepEqual(item.devices, ["PS4", "PS5"]);
});
