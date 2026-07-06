import http from "node:http";
import https from "node:https";
import path from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import express from "express";
import { WebSocketServer } from "ws";

import { config } from "./config.js";
import { getToken, checkToken } from "./auth.js";
import { securityHeaders } from "./security/headers.js";
import { createRateLimiter, clientKey } from "./security/ratelimit.js";
import { isTrustedRequest } from "./security/trust.js";
import { resolveTlsOptions } from "./security/tls.js";
import { collectSystemMetrics as localSystem } from "./system/metrics.js";
import { collectBattery as localBattery } from "./battery/battery.js";
import {
  collectSystemMetrics as adbSystem,
  collectBattery as adbBattery,
} from "./adb/adb.js";
import { record, getHistory } from "./system/history.js";
import {
  listServices,
  installService,
  events as serviceEvents,
} from "./services/manager.js";
import {
  installSuite,
  getSuiteStatus,
  suiteEvents,
} from "./services/suite.js";
import {
  startService,
  stopService,
  autostartInstalled,
} from "./services/runtime.js";
import {
  listDownloads,
  addMagnet,
  addTorrentFile,
  controlDownload,
} from "./downloads/transmission.js";
import {
  list as listFiles,
  statFile,
  makeDir,
  remove as removeFile,
  createUploadStream,
  rename as renameFile,
  move as moveFile,
  getMediaDir,
  ensureMediaDir,
} from "./files/files.js";
import { listGallery, getThumbnail } from "./files/gallery.js";
import { getSettings, updateSettings } from "./settings/store.js";
import { getJellyfinPublicInfo, refreshLibrary } from "./media/jellyfin.js";
import { getTailscaleStatus, connectTailscale } from "./net/tailscale.js";
import { runGuardian, getGuardianStatus } from "./guardian/guardian.js";
import { getPersistence, acquireWakeLock } from "./system/persistence.js";
import {
  showRunningNotification,
  clearRunningNotification,
} from "./system/notify.js";
import {
  raiseAlert,
  getAlerts,
  clearAlerts,
  alertsEvents,
} from "./alerts/alerts.js";

// Selecciona la fuente de métricas según la configuración.
const useAdb = config.source === "adb";
const collectSystemMetrics = useAdb ? adbSystem : localSystem;
const collectBattery = useAdb ? adbBattery : localBattery;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TOKEN = getToken();

// Resolvemos TLS antes de montar la app para que las cabeceras (HSTS) y el
// servidor sepan si vamos por HTTPS. (top-level await: ESM)
const tlsOptions = await resolveTlsOptions(config);
const isHttps = Boolean(tlsOptions);

// Limitador compartido entre la API REST y el WebSocket: frena fuerza bruta
// contra el token desde una misma IP.
const authLimiter = createRateLimiter({
  maxFails: 8,
  windowMs: 5 * 60 * 1000,
  lockMs: 5 * 60 * 1000,
});

const app = express();
app.disable("x-powered-by");
// Límite de tamaño del cuerpo para evitar abusos de memoria.
app.use(express.json({ limit: "1mb" }));
app.use(securityHeaders({ https: isHttps }));

/** Registra el fallo de auth y, si dispara el bloqueo, levanta una alerta. */
function noteAuthFailure(key) {
  const r = authLimiter.fail(key);
  if (r.justLocked) {
    raiseAlert({
      source: "security",
      level: "warn",
      code: "auth-bruteforce",
      message: `Demasiados intentos de acceso fallidos desde ${key}. Acceso bloqueado temporalmente.`,
      cooldownMs: 60 * 1000,
    });
  }
  return r;
}

// --- Autenticacion (solo para /api/*, excepto /api/health) ------------------

app.use("/api", (req, res, next) => {
  if (req.path === "/health") return next();
  // La red local de confianza (loopback / LAN privada) no necesita token: el
  // propio dispositivo y los equipos de casa entran directos. El acceso remoto
  // sí pasa por la validación de token de más abajo.
  if (isTrustedRequest(req, { trustLan: config.trustLan })) return next();
  const key = clientKey(req);
  const blocked = authLimiter.status(key);
  if (blocked.locked) {
    res.setHeader("Retry-After", Math.ceil(blocked.retryAfterMs / 1000));
    return res.status(429).json({ error: "too_many_attempts" });
  }
  const header = req.headers.authorization || "";
  const bearer = header.startsWith("Bearer ") ? header.slice(7) : null;
  const provided = bearer || req.query.token;
  if (!checkToken(provided, TOKEN)) {
    noteAuthFailure(key);
    return res.status(401).json({ error: "unauthorized" });
  }
  authLimiter.success(key);
  next();
});

// --- API REST ---------------------------------------------------------------

app.get("/api/health", (req, res) => {
  // authRequired indica al panel si ESTE cliente necesita token. Desde la red
  // local de confianza es false, y el panel entra sin pedir login.
  const trusted = isTrustedRequest(req, { trustLan: config.trustLan });
  res.json({
    ok: true,
    name: "lazarus-agent",
    version: "0.3.0",
    auth: true,
    authRequired: !trusted,
    mode: config.source,
  });
});

app.get("/api/system", async (_req, res) => {
  res.json(await collectSystemMetrics());
});

app.get("/api/battery", async (_req, res) => {
  res.json(await collectBattery());
});

app.get("/api/history", (_req, res) => {
  res.json(getHistory());
});

app.get("/api/services", async (_req, res) => {
  res.json(await listServices());
});

app.post("/api/services/:id/install", async (req, res) => {
  try {
    res.json(installService(req.params.id));
  } catch (error) {
    const status = error.code === "NOT_FOUND" ? 404 : 500;
    res.status(status).json({ error: error.message });
  }
});

app.post("/api/services/:id/start", async (req, res) => {
  try {
    res.json(await startService(req.params.id));
  } catch (error) {
    const status = error.code === "NOT_FOUND" ? 404 : 500;
    res.status(status).json({ error: error.message });
  }
});

app.post("/api/services/:id/stop", async (req, res) => {
  try {
    res.json(await stopService(req.params.id));
  } catch (error) {
    const status = error.code === "NOT_FOUND" ? 404 : 500;
    res.status(status).json({ error: error.message });
  }
});

// --- Suite (instalación de todo el paquete de una vez) ----------------------

app.get("/api/suite", (_req, res) => {
  res.json(getSuiteStatus());
});

app.post("/api/suite/install", (_req, res) => {
  res.json(installSuite());
});

// --- Acceso remoto (Tailscale) ---------------------------------------------

app.post("/api/tailscale/connect", async (_req, res) => {
  try {
    res.json(await connectTailscale());
  } catch (error) {
    const status = error.code === "NOT_FOUND" ? 404 : 502;
    res.status(status).json({ error: error.message });
  }
});

// --- Persistencia (anti-Android-mata-procesos) -----------------------------

app.post("/api/persistence/wakelock", async (_req, res) => {
  try {
    res.json(await acquireWakeLock());
  } catch (error) {
    const status = error.code === "NOT_FOUND" ? 404 : 500;
    res.status(status).json({ error: error.message });
  }
});

// --- Multimedia (Jellyfin) -------------------------------------------------

app.post("/api/media/jellyfin/scan", async (_req, res) => {
  try {
    const { url, apiKey } = getSettings().jellyfin || {};
    const port = Number(new URL(url || "http://127.0.0.1:8096").port) || 8096;
    res.json(await refreshLibrary(apiKey, port));
  } catch (error) {
    const status =
      error.code === "BAD_REQUEST"
        ? 400
        : error.code === "UNAUTHORIZED"
          ? 401
          : 502;
    res.status(status).json({ error: error.message });
  }
});

app.get("/api/downloads", async (_req, res) => {
  res.json(await listDownloads());
});

app.post("/api/downloads", async (req, res) => {
  try {
    // Acepta un magnet/URL .torrent, o el metainfo de un .torrent en base64.
    const metainfo = req.body?.metainfo;
    res.json(
      metainfo
        ? await addTorrentFile(metainfo)
        : await addMagnet(req.body?.magnet),
    );
  } catch (error) {
    const status = error.code === "BAD_REQUEST" ? 400 : 502;
    res.status(status).json({ error: error.message });
  }
});

// Subida de un archivo .torrent (binario crudo). Va por su propio parser para
// no chocar con el límite del body JSON y evitar inflar a base64 en tránsito.
app.post(
  "/api/downloads/file",
  express.raw({
    type: ["application/x-bittorrent", "application/octet-stream"],
    limit: "10mb",
  }),
  async (req, res) => {
    try {
      res.json(await addTorrentFile(req.body));
    } catch (error) {
      const status = error.code === "BAD_REQUEST" ? 400 : 502;
      res.status(status).json({ error: error.message });
    }
  },
);

app.post("/api/downloads/:id/:action", async (req, res) => {
  try {
    await controlDownload(req.params.id, req.params.action);
    res.json({ ok: true });
  } catch (error) {
    const status = error.code === "BAD_REQUEST" ? 400 : 502;
    res.status(status).json({ error: error.message });
  }
});

// --- NAS / explorador de archivos ------------------------------------------

function fileErrorStatus(code) {
  if (code === "FORBIDDEN") return 403;
  if (code === "BAD_REQUEST") return 400;
  if (code === "ENOENT") return 404;
  return 500;
}

app.get("/api/files", async (req, res) => {
  try {
    res.json(await listFiles(req.query.path || ""));
  } catch (error) {
    res.status(fileErrorStatus(error.code)).json({ error: error.message });
  }
});

app.get("/api/files/download", async (req, res) => {
  try {
    const { abs, st } = await statFile(req.query.path || "");
    if (st.isDirectory()) {
      return res.status(400).json({ error: "es un directorio" });
    }
    res.download(abs);
  } catch (error) {
    res.status(fileErrorStatus(error.code)).json({ error: error.message });
  }
});

// Servir inline (previsualización/streaming con soporte de Range para vídeo).
app.get("/api/files/raw", async (req, res) => {
  try {
    const { abs, st } = await statFile(req.query.path || "");
    if (st.isDirectory()) {
      return res.status(400).json({ error: "es un directorio" });
    }
    res.sendFile(abs);
  } catch (error) {
    res.status(fileErrorStatus(error.code)).json({ error: error.message });
  }
});

app.post("/api/files/rename", async (req, res) => {
  try {
    res.json(await renameFile(req.body?.path || "", req.body?.name));
  } catch (error) {
    res.status(fileErrorStatus(error.code)).json({ error: error.message });
  }
});

app.post("/api/files/move", async (req, res) => {
  try {
    res.json(await moveFile(req.body?.from || "", req.body?.to || ""));
  } catch (error) {
    res.status(fileErrorStatus(error.code)).json({ error: error.message });
  }
});

app.post("/api/files/mkdir", async (req, res) => {
  try {
    res.json(await makeDir(req.body?.path || "", req.body?.name));
  } catch (error) {
    res.status(fileErrorStatus(error.code)).json({ error: error.message });
  }
});

app.delete("/api/files", async (req, res) => {
  try {
    res.json(await removeFile(req.query.path || ""));
  } catch (error) {
    res.status(fileErrorStatus(error.code)).json({ error: error.message });
  }
});

// --- Galería de fotos (estilo Immich) --------------------------------------

// Lista recursiva de imágenes bajo una carpeta, ordenadas por fecha.
app.get("/api/files/gallery", async (req, res) => {
  try {
    // Sin ?path= usa las carpetas configuradas en ajustes; con ?path= se fuerza
    // una carpeta concreta (útil para vistas puntuales).
    const opts = { limit: req.query.limit };
    if (req.query.path) opts.folders = [req.query.path];
    res.json(await listGallery(opts));
  } catch (error) {
    res.status(fileErrorStatus(error.code)).json({ error: error.message });
  }
});

// Miniatura JPEG cacheada de una imagen (?path=&w=).
app.get("/api/files/thumb", async (req, res) => {
  try {
    const file = await getThumbnail({
      path: req.query.path || "",
      width: req.query.w,
    });
    res.type("image/jpeg");
    // La URL incluye la fecha (?v=) como cache-buster, así que el navegador
    // puede cachear con tranquilidad: si la foto cambia, cambia la URL.
    res.setHeader("Cache-Control", "private, max-age=604800");
    res.sendFile(file);
  } catch (error) {
    res.status(fileErrorStatus(error.code)).json({ error: error.message });
  }
});

// Subida: cuerpo binario crudo; carpeta destino y nombre van por query.
app.post(
  "/api/files/upload",
  express.raw({ type: "*/*", limit: "4gb" }),
  async (req, res) => {
    try {
      const stream = createUploadStream(req.query.path || "", req.query.name);
      stream.on("error", () => {
        if (!res.headersSent) res.status(500).json({ error: "write error" });
      });
      stream.end(req.body, () => res.json({ ok: true }));
    } catch (error) {
      res.status(fileErrorStatus(error.code)).json({ error: error.message });
    }
  },
);

// --- Ajustes ----------------------------------------------------------------

function num(value, fallback, { min = -Infinity, max = Infinity } = {}) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** Filtra el patch entrante a campos conocidos y con tipos válidos. */
function sanitizeSettingsPatch(body, current) {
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

app.get("/api/settings", (req, res) => {
  res.json(getSettings());
});

app.put("/api/settings", (req, res) => {
  const patch = sanitizeSettingsPatch(req.body, getSettings());
  const updated = updateSettings(patch);
  res.json(updated);
});

// --- Alertas ----------------------------------------------------------------

app.get("/api/alerts", (req, res) => {
  res.json({ items: getAlerts() });
});

app.delete("/api/alerts", (req, res) => {
  const level = typeof req.query.level === "string" ? req.query.level : "";
  clearAlerts(level || undefined);
  res.json({ ok: true });
});

// --- Panel web estatico (build de Vite, si existe) --------------------------

const webDist = path.resolve(__dirname, "../../web/dist");
if (fs.existsSync(webDist)) {
  // Los assets de Vite llevan hash en el nombre: se pueden cachear largo tiempo.
  app.use(
    express.static(webDist, {
      maxAge: "1y",
      immutable: true,
      setHeaders: (res, filePath) => {
        // El index.html NO: sin caché, para que una actualización referencie
        // siempre los assets nuevos y el usuario no se quede con la UI anterior.
        if (path.basename(filePath) === "index.html") {
          res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
        }
      },
    }),
  );
  app.get("*", (_req, res) => {
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    res.sendFile(path.join(webDist, "index.html"));
  });
}

// --- Servidor HTTP + WebSocket ---------------------------------------------

const server = isHttps
  ? https.createServer({ key: tlsOptions.key, cert: tlsOptions.cert }, app)
  : http.createServer(app);
const wss = new WebSocketServer({
  server,
  path: "/ws",
  verifyClient: (info, done) => {
    // Misma política que la API REST: la red local de confianza no pide token.
    if (isTrustedRequest(info.req, { trustLan: config.trustLan })) {
      return done(true);
    }
    const key = clientKey(info.req);
    if (authLimiter.status(key).locked) return done(false, 429, "Too Many Attempts");
    try {
      const url = new URL(info.req.url, "http://localhost");
      const provided = url.searchParams.get("token");
      if (checkToken(provided, TOKEN)) {
        authLimiter.success(key);
        return done(true);
      }
    } catch {
      /* fallthrough */
    }
    noteAuthFailure(key);
    done(false, 401, "Unauthorized");
  },
});

function broadcast(message) {
  const payload = JSON.stringify(message);
  for (const client of wss.clients) {
    if (client.readyState === 1) client.send(payload);
  }
}

/**
 * Estado de los servicios multimedia. La detección por shell (catalog) es
 * específica de Termux; aquí usamos un sondeo HTTP real a 127.0.0.1, que es la
 * verdad sobre si Jellyfin responde (funciona igual en dispositivo y en dev).
 */
async function buildMedia(services) {
  const jf = services?.find((s) => s.id === "jellyfin");
  const port = jf?.port ?? 8096;
  const info = await getJellyfinPublicInfo(port);
  let libraryPath = null;
  try {
    libraryPath = getMediaDir();
  } catch {
    /* mediaDir mal configurado: lo dejamos en null */
  }
  return {
    jellyfin: {
      installed: Boolean(jf?.installed),
      running: Boolean(jf?.running),
      port,
      libraryPath,
      hasApiKey: Boolean(getSettings().jellyfin?.apiKey),
      ...info,
    },
  };
}

async function snapshot() {
  const [system, battery, services, downloads] = await Promise.all([
    collectSystemMetrics(),
    collectBattery(),
    listServices(),
    listDownloads(),
  ]);
  return {
    type: "snapshot",
    mode: config.source,
    system,
    battery,
    services,
    downloads,
    media: await buildMedia(services),
    suite: getSuiteStatus(),
    remote: { tailscale: await getTailscaleStatus() },
    history: getHistory(),
    guardian: getGuardianStatus(),
    persistence: await getPersistence(),
    alerts: getAlerts(),
  };
}

/** Vigila umbrales de sistema (disco/temperatura) y levanta alertas. */
function monitorThresholds(system, battery) {
  if (system?.storage && system.storage.percent >= 90) {
    raiseAlert({
      source: "system",
      level: "warn",
      code: "storage-low",
      message: `Almacenamiento al ${system.storage.percent}%. Libera espacio para seguir descargando.`,
      cooldownMs: 5 * 60 * 1000,
    });
  }
  // Alerta de CPU/SoC con un límite realista: un procesador vive holgadamente
  // entre 40 y 70°C, así que solo avisamos cuando de verdad está caliente. La
  // temperatura de batería tiene su propia alerta (umbral batteryTempWarning).
  const cpuTemp = system?.cpuTemp;
  if (typeof cpuTemp === "number" && cpuTemp >= 85) {
    raiseAlert({
      source: "system",
      level: "warn",
      code: "temp-high",
      message: `Temperatura de CPU alta (${cpuTemp}°C). Mejora la ventilación del dispositivo.`,
      cooldownMs: 5 * 60 * 1000,
    });
  }
}

wss.on("connection", async (socket) => {
  try {
    socket.send(JSON.stringify(await snapshot()));
  } catch {
    /* el cliente puede haberse cerrado */
  }
});

// Reenvia los cambios de estado de instalaciones en tiempo real.
serviceEvents.on("update", (job) => {
  if (wss.clients.size > 0) broadcast({ type: "job", job });
});

// Alertas en vivo (guardian, umbrales de disco/temperatura, etc.).
alertsEvents.on("alert", (alert) => {
  if (wss.clients.size > 0) broadcast({ type: "alert", alert });
});

// Progreso agregado de la instalación de la suite.
suiteEvents.on("suite", (suite) => {
  if (wss.clients.size > 0) broadcast({ type: "suite", suite });
});

// Muestrea métricas en cada tick: alimenta el histórico y, si hay clientes, difunde.
setInterval(async () => {
  const [system, battery] = await Promise.all([
    collectSystemMetrics(),
    collectBattery(),
  ]);
  record({
    cpu: system.cpu.percent,
    memory: system.memory.percent,
    // Si el SoC no expone temperatura (sin root en Android 12+), usamos la de
    // la batería como aproximación para no dejar la serie vacía.
    temp: system.cpuTemp ?? battery.temperature,
    battery: battery.level,
  });

  monitorThresholds(system, battery);

  const guardianOn = getSettings().guardian.enabled;
  const hasClients = wss.clients.size > 0;

  // Las descargas se consultan si hay clientes o si el guardián está activo
  // (debe proteger el dispositivo aunque nadie tenga el panel abierto).
  let downloads = null;
  if (hasClients || guardianOn) downloads = await listDownloads();
  if (guardianOn) await runGuardian(battery, downloads);

  if (!hasClients) return;
  const services = await listServices();
  broadcast({
    type: "snapshot",
    mode: config.source,
    system,
    battery,
    services,
    downloads,
    media: await buildMedia(services),
    suite: getSuiteStatus(),
    remote: { tailscale: await getTailscaleStatus() },
    history: getHistory(),
    guardian: getGuardianStatus(),
    persistence: await getPersistence(),
    alerts: getAlerts(),
  });
}, config.metricsIntervalMs);

const scheme = isHttps ? "https" : "http";

server.listen(config.port, config.host, () => {
  console.log(
    `Lazarus agent escuchando en ${scheme}://${config.host}:${config.port}`,
  );
  console.log(
    `  Fuente de métricas: ${config.source === "adb" ? "ADB (agentless)" : "local"}`,
  );
  if (isHttps) {
    console.log(
      `  TLS: ${tlsOptions.mode === "provided" ? "certificado propio" : "autofirmado (el navegador avisará la 1ª vez)"}`,
    );
  } else {
    console.log(
      "  TLS: desactivado (HTTP). Para acceso remoto, Tailscale ya cifra el tránsito.",
    );
  }
  console.log("");
  console.log("  Token de acceso al panel:");
  console.log(`  ${TOKEN}`);
  console.log("");
  console.log(
    `  Abre el panel y pega el token. Acceso directo: ${scheme}://localhost:${config.port}/?token=${TOKEN}`,
  );

  // Asegura que exista la carpeta de medios (destino de descargas + biblioteca
  // de Jellyfin) para que el usuario pueda apuntar ahí desde el primer momento.
  ensureMediaDir()
    .then((dir) => console.log(`  Carpeta de medios: ${dir}`))
    .catch(() => {});

  // Persistencia tras reinicio: levanta los servicios instalados que estén
  // parados (el agente ya lo arranca Termux:Boot).
  autostartInstalled()
    .then((r) => {
      const started = Object.keys(r).filter((id) => r[id] === "started");
      if (started.length) console.log(`  Servicios reanudados: ${started.join(", ")}`);
    })
    .catch(() => {});

  // Presencia en el móvil: notificación persistente con la URL del panel
  // (solo en Termux con Termux:API; en otros entornos no hace nada).
  showRunningNotification({ port: config.port, token: TOKEN })
    .then((shown) => {
      if (shown) console.log("  Notificación de Lazarus publicada en el dispositivo.");
    })
    .catch(() => {});
});

// Al apagar el agente, retira la notificación persistente para no dejarla
// "fantasma" en la barra. runit (sv) y Ctrl+C envían estas señales.
let shuttingDown = false;
function gracefulShutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  clearRunningNotification()
    .catch(() => {})
    .finally(() => {
      server.close(() => process.exit(0));
      // Si algo retiene el servidor, salimos igualmente pasado un margen.
      setTimeout(() => process.exit(0), 1500).unref();
    });
}
process.on("SIGINT", gracefulShutdown);
process.on("SIGTERM", gracefulShutdown);
