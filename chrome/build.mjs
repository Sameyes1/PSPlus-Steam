// steam-ps-plus klasöründen Chrome paketini üretir: dist/chrome ve dist/*.zip
// Çalıştırma: node chrome/build.mjs
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const out = path.join(root, "dist/chrome");

export function chromeManifest(firefox) {
  const { browser_specific_settings: _, background, ...manifest } = firefox;
  const icons = Object.fromEntries([16, 32, 48, 128].map((size) => [size, `icons/icon-${size}.png`]));
  return {
    ...manifest,
    minimum_chrome_version: "120",
    icons,
    action: { ...manifest.action, default_icon: icons },
    background: { service_worker: "service-worker.js" },
  };
}

// Chrome arka planda tek dosya ister; Firefox'taki betikler aynı sırayla yüklenir.
export const serviceWorker = (firefox) => `importScripts(${firefox.background.scripts.map((file) => JSON.stringify(file)).join(", ")});\n`;

function zip(files) {
  const locals = [];
  const central = [];
  let offset = 0;
  for (const [name, data] of files) {
    const packed = zlib.deflateRawSync(data, { level: 9 });
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(0x0800, 2);
    common.writeUInt16LE(8, 4);
    common.writeUInt16LE(0x21, 8);
    common.writeUInt32LE(zlib.crc32(data), 10);
    common.writeUInt32LE(packed.length, 14);
    common.writeUInt32LE(data.length, 18);
    common.writeUInt16LE(Buffer.byteLength(name), 22);
    const position = Buffer.alloc(14);
    position.writeUInt32LE(offset, 10);
    const local = Buffer.concat([Buffer.from("PK\x03\x04"), common, Buffer.from(name), packed]);
    central.push(Buffer.concat([Buffer.from("PK\x01\x02\x14\x00", "latin1"), common, position, Buffer.from(name)]));
    locals.push(local);
    offset += local.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06", "latin1");
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  fs.rmSync(out, { recursive: true, force: true });
  fs.cpSync(path.join(root, "steam-ps-plus"), out, { recursive: true });
  fs.cpSync(path.join(here, "icons"), path.join(out, "icons"), { recursive: true });
  fs.copyFileSync(path.join(root, "LICENSE"), path.join(out, "LICENSE"));
  const firefox = JSON.parse(fs.readFileSync(path.join(root, "steam-ps-plus/manifest.json"), "utf8"));
  const manifest = chromeManifest(firefox);
  fs.writeFileSync(path.join(out, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  fs.writeFileSync(path.join(out, "service-worker.js"), serviceWorker(firefox));

  const files = fs.readdirSync(out, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))
    .map((file) => [path.relative(out, file).replaceAll("\\", "/"), fs.readFileSync(file)])
    .sort(([a], [b]) => (a < b ? -1 : 1));
  const target = path.join(root, `dist/playstation-plus-on-steam-chrome-${manifest.version}.zip`);
  fs.writeFileSync(target, zip(files));
  console.log(`${files.length} dosya: ${path.relative(root, target)}`);
}
