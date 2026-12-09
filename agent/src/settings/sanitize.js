function num(value, fallback, { min = -Infinity, max = Infinity } = {}) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** Filtra el patch entrante a campos conocidos y con tipos válidos. */
export function sanitizeSettingsPatch(body, current) {
  const patch = {};
  if (body == null || typeof body !== "object") return patch;

  if ("filesRoot" in body) {
    patch.filesRoot =
      body.filesRoot && String(body.filesRoot).trim()
        ? String(body.filesRoot).trim()
        : null;
  }
  if ("mediaDir" in body) {
    const v = String(body.mediaDir || "").trim();
    // Solo un nombre/ruta relativa simple; nada de subir de carpeta ni absolutos.
    patch.mediaDir =
      v && !v.startsWith("/") && !v.includes("..") ? v : current.mediaDir;
  }
  if ("organizeMedia" in body) {
    patch.organizeMedia = Boolean(body.organizeMedia);
  }
  if ("groupSeries" in body) {
    patch.groupSeries = Boolean(body.groupSeries);
  }
  if (body.gallery && typeof body.gallery === "object") {
    // Carpetas de la galería: rutas relativas seguras (sin absolutos ni "..").
    const cleanList = (arr) =>
      Array.isArray(arr)
        ? [
            ...new Set(
              arr
                .map((p) =>
                  String(p || "")
                    .trim()
                    .replace(/\\/g, "/")
                    .replace(/^\/+|\/+$/g, ""),
                )
                .filter((p) => !p.includes("..")),
            ),
          ]
        : undefined;
    patch.gallery = {};
    const folders = cleanList(body.gallery.folders);
    const exclude = cleanList(body.gallery.exclude);
    if (folders) patch.gallery.folders = folders;
    if (exclude) patch.gallery.exclude = exclude.filter(Boolean);
  }
  if (body.transmission && typeof body.transmission === "object") {
    const t = body.transmission;
    patch.transmission = {};
    if ("url" in t) patch.transmission.url = String(t.url || "").trim();
    if ("user" in t)
      patch.transmission.user = t.user ? String(t.user).trim() : null;
    if ("pass" in t)
      patch.transmission.pass = t.pass ? String(t.pass) : null;
  }
  if (body.jellyfin && typeof body.jellyfin === "object") {
    const j = body.jellyfin;
    patch.jellyfin = {};
    if ("url" in j) patch.jellyfin.url = String(j.url || "").trim();
    if ("apiKey" in j)
      patch.jellyfin.apiKey = j.apiKey ? String(j.apiKey).trim() : null;
  }
  if ("batteryTempWarning" in body) {
    patch.batteryTempWarning = num(
      body.batteryTempWarning,
      current.batteryTempWarning,
      { min: 20, max: 80 },
    );
  }
  if ("batteryChargeCeiling" in body) {
    patch.batteryChargeCeiling = num(
      body.batteryChargeCeiling,
      current.batteryChargeCeiling,
      { min: 50, max: 100 },
    );
  }
  if (body.guardian && typeof body.guardian === "object") {
    const g = body.guardian;
    patch.guardian = {};
    if ("enabled" in g) patch.guardian.enabled = Boolean(g.enabled);
    if ("pauseOnHighTemp" in g)
      patch.guardian.pauseOnHighTemp = Boolean(g.pauseOnHighTemp);
    if ("pauseOnLowBattery" in g)
      patch.guardian.pauseOnLowBattery = Boolean(g.pauseOnLowBattery);
    if ("tempLimit" in g)
      patch.guardian.tempLimit = num(g.tempLimit, current.guardian.tempLimit, {
        min: 25,
        max: 70,
      });
    if ("resumeTempLimit" in g)
      patch.guardian.resumeTempLimit = num(
        g.resumeTempLimit,
        current.guardian.resumeTempLimit,
        { min: 20, max: 65 },
      );
    if ("batteryFloor" in g)
      patch.guardian.batteryFloor = num(
        g.batteryFloor,
        current.guardian.batteryFloor,
        { min: 5, max: 90 },
      );
  }
  return patch;
}
