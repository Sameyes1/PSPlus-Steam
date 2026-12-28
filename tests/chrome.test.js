const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.join(__dirname, "..");
const firefox = JSON.parse(fs.readFileSync(path.join(root, "steam-ps-plus/manifest.json"), "utf8"));

test("Chrome paketi aynı sürüm ve izinlerle, Chrome'un beklediği biçimde üretilir", async () => {
  const { chromeManifest, serviceWorker } = await import("../chrome/build.mjs");
  const manifest = chromeManifest(firefox);
  for (const key of ["name", "version", "permissions", "host_permissions", "optional_host_permissions", "content_scripts"]) {
    assert.deepEqual(manifest[key], firefox[key], key);
  }
  assert.equal(manifest.browser_specific_settings, undefined);
  assert.deepEqual(manifest.background, { service_worker: "service-worker.js" });
  for (const icon of Object.values(manifest.icons)) assert.ok(fs.existsSync(path.join(root, "chrome", icon)), icon);
  const loaded = [];
  new Function("importScripts", serviceWorker(firefox))((...files) => loaded.push(...files));
  assert.deepEqual(loaded, firefox.background.scripts);
});
