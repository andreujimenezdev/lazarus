import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { updateSettings } from "../src/settings/store.js";
import { listGallery, invalidateGalleryCache } from "../src/files/gallery.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const settingsPath = path.resolve(__dirname, "../.lazarus-settings.json");

let tmpDir;
let prevSettingsRaw = null;

before(async () => {
  if (fs.existsSync(settingsPath)) {
    prevSettingsRaw = await fsp.readFile(settingsPath, "utf8");
  }
  tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "lazarus-gallery-test-"));
  const dcim = path.join(tmpDir, "DCIM");
  await fsp.mkdir(dcim, { recursive: true });
  for (let i = 1; i <= 5; i++) {
    const fp = path.join(dcim, `foto-${i}.jpg`);
    await fsp.writeFile(fp, `img-${i}`);
    const t = new Date(Date.now() - (5 - i) * 1000);
    await fsp.utimes(fp, t, t);
  }
  updateSettings({ filesRoot: tmpDir, gallery: { folders: ["DCIM"], exclude: [] } });
  invalidateGalleryCache();
});

after(async () => {
  if (prevSettingsRaw !== null) {
    await fsp.writeFile(settingsPath, prevSettingsRaw, "utf8");
  } else {
    await fsp.rm(settingsPath, { force: true });
  }
  await fsp.rm(tmpDir, { recursive: true, force: true });
});

test("listGallery: pagina con offset/limit y calcula hasMore correctamente", async () => {
  const page1 = await listGallery({ limit: 2, offset: 0, refresh: true });
  assert.equal(page1.total, 5);
  assert.equal(page1.count, 2);
  assert.equal(page1.hasMore, true);
  assert.deepEqual(
    page1.items.map((i) => i.name),
    ["foto-5.jpg", "foto-4.jpg"],
  );

  const page2 = await listGallery({ limit: 2, offset: 2 });
  assert.equal(page2.count, 2);
  assert.equal(page2.hasMore, true);
  assert.deepEqual(
    page2.items.map((i) => i.name),
    ["foto-3.jpg", "foto-2.jpg"],
  );

  const page3 = await listGallery({ limit: 2, offset: 4 });
  assert.equal(page3.count, 1);
  assert.equal(page3.hasMore, false);
  assert.deepEqual(
    page3.items.map((i) => i.name),
    ["foto-1.jpg"],
  );
});

test("listGallery: usa caché en memoria y refresca al pedir refresh:true", async () => {
  const dcim = path.join(tmpDir, "DCIM");
  await fsp.writeFile(path.join(dcim, "foto-6.jpg"), "img-6");

  // Sin refresh, devuelve el índice cacheado (5)
  const cached = await listGallery({ limit: 10, offset: 0 });
  assert.equal(cached.total, 5);

  // Con refresh:true, ve la foto nueva (6)
  const fresh = await listGallery({ limit: 10, offset: 0, refresh: true });
  assert.equal(fresh.total, 6);
});
