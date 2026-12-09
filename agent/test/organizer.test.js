import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { updateSettings } from "../src/settings/store.js";
import {
  parseEpisode,
  cleanSeriesName,
  movieNameYear,
  organizeLibrary,
} from "../src/media/organizer.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const settingsPath = path.resolve(__dirname, "../.lazarus-settings.json");

let tmpDir;
let prevSettingsRaw = null;

before(async () => {
  if (fs.existsSync(settingsPath)) {
    prevSettingsRaw = await fsp.readFile(settingsPath, "utf8");
  }
  tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "lazarus-org-test-"));
  updateSettings({ filesRoot: tmpDir, mediaDir: "Media" });
});

after(async () => {
  if (prevSettingsRaw !== null) {
    await fsp.writeFile(settingsPath, prevSettingsRaw, "utf8");
  } else {
    await fsp.rm(settingsPath, { force: true });
  }
  await fsp.rm(tmpDir, { recursive: true, force: true });
});

test("parseEpisode: soporta SxxEyy, NxNN y Cap.NNN", () => {
  assert.deepEqual(parseEpisode("Show.S02E05.1080p.mkv"), { season: 2, episode: 5 });
  assert.deepEqual(parseEpisode("Serie 1x09 HDTV.avi"), { season: 1, episode: 9 });
  assert.deepEqual(parseEpisode("33 Dias [Cap.101].mkv"), { season: 1, episode: 1 });
  assert.deepEqual(parseEpisode("Algo [Cap.1204].mp4"), { season: 12, episode: 4 });
  assert.deepEqual(parseEpisode("Miniserie Cap 04.mkv"), { season: 1, episode: 4 });
  assert.equal(parseEpisode("Pelicula 2024 1080p.mkv"), null);
});

test("cleanSeriesName y movieNameYear: limpian tags de scene", () => {
  assert.equal(cleanSeriesName("33.Dias.[HDTV 720p] - Temporada 1"), "33 Dias");
  assert.deepEqual(movieNameYear("Inception.2010.[BluRay.1080p]"), {
    title: "Inception",
    year: "2010",
  });
  assert.deepEqual(movieNameYear("Dune (2021) [4K]"), {
    title: "Dune",
    year: "2021",
  });
});

test("organizeLibrary: dry-run no toca disco; apply mueve, borra .url y respeta .part", async () => {
  const media = path.join(tmpDir, "Media");
  const epDir = path.join(media, "Series", "33 Dias", "33 Dias [Cap.101]");
  const movDir = path.join(media, "Películas", "Inception.2010.[BluRay]");
  await fsp.mkdir(epDir, { recursive: true });
  await fsp.mkdir(movDir, { recursive: true });

  await fsp.writeFile(path.join(epDir, "33.Dias.Cap.101.mkv"), "video-ep");
  await fsp.writeFile(path.join(epDir, "descarga.mkv.part"), "incompleto");
  await fsp.writeFile(path.join(epDir, "web.url"), "[InternetShortcut]");
  await fsp.writeFile(path.join(movDir, "Inception.2010.mkv"), "video-movie-big");

  // Dry-run
  const plan = await organizeLibrary({ apply: false });
  assert.equal(plan.applied, false);
  assert.equal(plan.summary.moves, 2);
  assert.equal(plan.summary.deletes, 1);
  assert.equal(fs.existsSync(path.join(epDir, "33.Dias.Cap.101.mkv")), true);

  // Apply
  const res = await organizeLibrary({ apply: true });
  assert.equal(res.applied, true);
  assert.equal(
    fs.existsSync(
      path.join(media, "Series", "33 Dias", "Season 01", "33 Dias S01E01.mkv"),
    ),
    true,
  );
  assert.equal(
    fs.existsSync(
      path.join(media, "Películas", "Inception (2010)", "Inception (2010).mkv"),
    ),
    true,
  );
  // .part intacto y .url borrado
  assert.equal(fs.existsSync(path.join(epDir, "descarga.mkv.part")), true);
  assert.equal(fs.existsSync(path.join(epDir, "web.url")), false);
});
