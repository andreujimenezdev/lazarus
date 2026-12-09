import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitizeSettingsPatch } from "../src/settings/sanitize.js";

const current = {
  filesRoot: null,
  mediaDir: "Media",
  organizeMedia: true,
  groupSeries: true,
  gallery: { folders: ["DCIM"], exclude: [] },
  transmission: { url: "http://127.0.0.1:9091/transmission/rpc", user: null, pass: null },
  jellyfin: { url: "http://127.0.0.1:8096", apiKey: null },
  batteryTempWarning: 40,
  batteryChargeCeiling: 80,
  guardian: {
    enabled: false,
    pauseOnHighTemp: true,
    tempLimit: 42,
    resumeTempLimit: 38,
    pauseOnLowBattery: true,
    batteryFloor: 30,
  },
};

test("sanitizeSettingsPatch: ignora entradas inválidas y campos desconocidos", () => {
  assert.deepEqual(sanitizeSettingsPatch(null, current), {});
  assert.deepEqual(sanitizeSettingsPatch("bad", current), {});
  const p = sanitizeSettingsPatch({ unknownKey: 123, organizeMedia: false }, current);
  assert.equal("unknownKey" in p, false);
  assert.equal(p.organizeMedia, false);
});

test("sanitizeSettingsPatch: acota rangos numéricos de batería y guardian", () => {
  const p = sanitizeSettingsPatch(
    {
      batteryTempWarning: 999,
      batteryChargeCeiling: 10,
      guardian: {
        tempLimit: 5,
        resumeTempLimit: "no-num",
        batteryFloor: 150,
      },
    },
    current,
  );
  assert.equal(p.batteryTempWarning, 80);
  assert.equal(p.batteryChargeCeiling, 50);
  assert.equal(p.guardian.tempLimit, 25);
  assert.equal(p.guardian.resumeTempLimit, 38); // fallback al valor actual
  assert.equal(p.guardian.batteryFloor, 90);
});

test("sanitizeSettingsPatch: rechaza path traversal en mediaDir y gallery", () => {
  const p = sanitizeSettingsPatch(
    {
      mediaDir: "../../etc",
      gallery: {
        folders: ["/DCIM/", "DCIM", "../secret", "Pictures\\Vacation"],
        exclude: ["DCIM/.thumbnails", "../bad", ""],
      },
    },
    current,
  );
  assert.equal(p.mediaDir, "Media");
  assert.deepEqual(p.gallery.folders, ["DCIM", "Pictures/Vacation"]);
  assert.deepEqual(p.gallery.exclude, ["DCIM/.thumbnails"]);
});
