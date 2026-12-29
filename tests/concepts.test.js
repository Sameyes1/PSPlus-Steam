const test = require("node:test");
const assert = require("node:assert/strict");
require("../steam-ps-plus/lib/concepts.js");

test("yedek listedeki numaralar yazılıp aynen geri okunur", async () => {
  const { conceptsFile } = await import("../tools/concepts-file.mjs");
  const bundled = PSPlusConcepts;
  const pairs = [["1466060", "10009530"], [70, 5], [274520, 232700]];
  new Function(conceptsFile(pairs))();
  const written = PSPlusConcepts;
  globalThis.PSPlusConcepts = bundled;
  assert.deepEqual([...written.all()], [[70, 5], [274520, 232700], [1466060, 10009530]]);
  assert.equal(written.get("274520"), 232700);
  assert.equal(written.get(1), undefined);
});

test("eklentiyle gelen liste dolu ve geçerli", () => {
  const all = [...PSPlusConcepts.all()];
  assert.ok(all.length > 6000);
  assert.ok(all.every(([steam, concept]) => Number.isInteger(steam) && steam > 0 && concept > 100000));
});
