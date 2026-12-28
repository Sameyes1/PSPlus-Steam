const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
require("../steam-ps-plus/lib/i18n.js");
const { MESSAGES, languages, resolve, translate } = PSPlusI18n;
const root = path.join(__dirname, "../steam-ps-plus");

test("her dilde aynı metinler ve aynı yer tutucular var", () => {
  const holes = (text) => (text.match(/\{\w+\}/g) ?? []).sort();
  for (const { code } of languages) {
    assert.deepEqual(Object.keys(MESSAGES[code]).sort(), Object.keys(MESSAGES.tr).sort(), code);
    for (const key of Object.keys(MESSAGES.tr)) assert.deepEqual(holes(MESSAGES[code][key]), holes(MESSAGES.tr[key]), `${code}.${key}`);
    assert.ok(fs.existsSync(path.join(root, "_locales", code, "messages.json")), code);
  }
});

test("kullanılan her metin anahtarı tanımlı", () => {
  const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
  const used = [...read("popup/popup.html").matchAll(/data-i18n(?:-title|-label)?="(\w+)"/g)].map((m) => m[1]);
  for (const file of ["content.js", "popup/popup.js"]) {
    for (const [, args] of read(file).matchAll(/\bt\(([^;]*?)\)/g)) {
      used.push(...[...args.matchAll(/"(\w+)"/g)].map((m) => m[1]).filter((key) => key !== "extra"));
    }
  }
  assert.ok(used.length > 25);
  for (const key of used) assert.ok(key in MESSAGES.en, key);
});

test("dil seçimi: kayıtlı, tarayıcı, İngilizce", () => {
  assert.equal(resolve("de", "tr-TR"), "de");
  assert.equal(resolve("auto", "tr-TR"), "tr");
  assert.equal(resolve(undefined, "pt-BR"), "en");
  assert.equal(translate("tr", "tierTop", { top: "Deluxe" }), "Yalnızca Deluxe");
});
