import http from "node:http";
import https from "node:https";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";

import { config } from "./config.js";
import { getToken, checkToken } from "./auth.js";
import { createApp } from "./app.js";
import { createRateLimiter, clientKey } from "./security/ratelimit.js";
import { isTrustedRequest } from "./security/trust.js";
import { resolveTlsOptions } from "./security/tls.js";
import { collectSystemMetrics as localSystem } from "./system/metrics.js";
import { collectBattery as localBattery } from "./battery/battery.js";
import {
  collectSystemMetrics as adbSystem,
  collectBattery as adbBattery,
} from "./adb/adb.js";
import {
  collectMockSystemMetrics,
  collectMockBattery,
  listMockServices,
  listMockDownloads,
  getMockTailscaleStatus,
  getMockPersistence,
  seedMockHistory,
} from "./mock/demo.js";
import { record, getHistory } from "./system/history.js";
import { listServices as realListServices, events as serviceEvents } from "./services/manager.js";
import { getSuiteStatus, suiteEvents } from "./services/suite.js";
import { autostartInstalled } from "./services/runtime.js";
import { listDownloads as realListDownloads } from "./downloads/transmission.js";
import { getMediaDir, ensureMediaDir } from "./files/files.js";
import { getSettings } from "./settings/store.js";
import { getJellyfinPublicInfo } from "./media/jellyfin.js";
import { getTailscaleStatus as realGetTailscaleStatus } from "./net/tailscale.js";
import { runGuardian, getGuardianStatus } from "./guardian/guardian.js";
import { getPersistence as realGetPersistence } from "./system/persistence.js";
import {
  showRunningNotification,
  clearRunningNotification,
} from "./system/notify.js";
import { raiseAlert, getAlerts, alertsEvents } from "./alerts/alerts.js";

const isMock = config.source === "mock";
const isAdb = config.source === "adb";
const collectSystemMetrics = isMock
  ? collectMockSystemMetrics
  : isAdb
    ? adbSystem
    : localSystem;
const collectBattery = isMock
  ? collectMockBattery
  : isAdb
    ? adbBattery
    : localBattery;
const listServices = isMock ? listMockServices : realListServices;
const listDownloads = isMock ? listMockDownloads : realListDownloads;
const getTailscaleStatus = isMock ? getMockTailscaleStatus : realGetTailscaleStatus;
const getPersistence = isMock ? getMockPersistence : realGetPersistence;

if (isMock) seedMockHistory();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TOKEN = getToken();

// Resolvemos TLS antes de montar la app para que las cabeceras (HSTS) y el
// servidor sepan si vamos por HTTPS.
const tlsOptions = await resolveTlsOptions(config);
const isHttps = Boolean(tlsOptions);

const authLimiter = createRateLimiter({
  maxFails: 8,
  windowMs: 5 * 60 * 1000,
  lockMs: 5 * 60 * 1000,
});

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

const app = createApp({
  token: TOKEN,
  isHttps,
  authLimiter,
  onAuthFailure: noteAuthFailure,
  onMutate: () => triggerImmediateRefresh(),
  collectSystemMetrics,
  collectBattery,
  trustLan: config.trustLan,
  webDist: path.resolve(__dirname, "../../web/dist"),
});

// --- Servidor HTTP + WebSocket ---------------------------------------------

const server = isHttps
  ? https.createServer({ key: tlsOptions.key, cert: tlsOptions.cert }, app)
  : http.createServer(app);

const wss = new WebSocketServer({
  server,
  path: "/ws",
  verifyClient: (info, done) => {
    if (isTrustedRequest(info.req, { trustLan: config.trustLan })) {
      return done(true);
    }
    const key = clientKey(info.req);
    if (authLimiter.status(key).locked) {
      return done(false, 429, "Too Many Attempts");
    }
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

async function safeCall(fn, fallback = null) {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

let mediaCache = null;
let mediaCacheAt = 0;
const MEDIA_CACHE_TTL_MS = 10 * 1000;

async function buildMedia(services) {
  const now = Date.now();
  if (mediaCache && now - mediaCacheAt < MEDIA_CACHE_TTL_MS) {
    return mediaCache;
  }
  const jf = services?.find((s) => s.id === "jellyfin");
  const port = jf?.port ?? 8096;
  const info = await getJellyfinPublicInfo(port);
  let libraryPath = null;
  try {
    libraryPath = getMediaDir();
  } catch {
    /* mediaDir mal configurado: lo dejamos en null */
  }
  mediaCache = {
    jellyfin: {
      installed: Boolean(jf?.installed),
      running: Boolean(jf?.running),
      port,
      libraryPath,
      hasApiKey: Boolean(getSettings().jellyfin?.apiKey),
      ...info,
    },
  };
  mediaCacheAt = now;
  return mediaCache;
}

async function snapshot() {
  const [system, battery, services, downloads] = await Promise.all([
    safeCall(collectSystemMetrics, null),
    safeCall(collectBattery, null),
    safeCall(listServices, []),
    safeCall(listDownloads, { available: false, items: [] }),
  ]);
  const [media, tailscale, persistence] = await Promise.all([
    safeCall(() => buildMedia(services), null),
    safeCall(getTailscaleStatus, {
      installed: false,
      running: false,
      connected: false,
    }),
    safeCall(getPersistence, null),
  ]);
  return {
    type: "snapshot",
    mode: config.source,
    system,
    battery,
    services,
    downloads,
    media,
    suite: getSuiteStatus(),
    remote: { tailscale },
    history: getHistory(),
    guardian: getGuardianStatus(),
    persistence,
    alerts: getAlerts(),
  };
}

function monitorThresholds(system) {
  if (system?.storage && system.storage.percent >= 90) {
    raiseAlert({
      source: "system",
      level: "warn",
      code: "storage-low",
      message: `Almacenamiento al ${system.storage.percent}%. Libera espacio para seguir descargando.`,
      cooldownMs: 5 * 60 * 1000,
    });
  }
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

serviceEvents.on("update", (job) => {
  if (wss.clients.size > 0) broadcast({ type: "job", job });
});

alertsEvents.on("alert", (alert) => {
  if (wss.clients.size > 0) broadcast({ type: "alert", alert });
});

suiteEvents.on("suite", (suite) => {
  if (wss.clients.size > 0) broadcast({ type: "suite", suite });
});

// --- Bucle de muestreo single-flight ---------------------------------------

let metricsTimer = null;
let refreshTimer = null;
let tickRunning = false;
let shuttingDown = false;

async function runMetricsTick({ recordPoint = true } = {}) {
  if (tickRunning) return;
  tickRunning = true;
  try {
    const [system, battery] = await Promise.all([
      safeCall(collectSystemMetrics, null),
      safeCall(collectBattery, null),
    ]);

    let historyPoint = null;
    if (system && recordPoint) {
      historyPoint = {
        cpu: system.cpu?.percent ?? null,
        memory: system.memory?.percent ?? null,
        temp: system.cpuTemp ?? battery?.temperature ?? null,
        battery: battery?.level ?? null,
        timestamp: Date.now(),
      };
      record(historyPoint);
      monitorThresholds(system);
    }

    const guardianStatus = getGuardianStatus();
    const guardianNeeded =
      guardianStatus.enabled ||
      guardianStatus.holding ||
      guardianStatus.pausedCount > 0;
    const hasClients = wss.clients.size > 0;

    let downloads = null;
    if (hasClients || guardianNeeded) {
      downloads = await safeCall(listDownloads, { available: false, items: [] });
    }
    if (guardianNeeded) {
      await safeCall(() => runGuardian(battery, downloads));
    }

    if (!hasClients) return;

    const services = await safeCall(listServices, []);
    const [media, tailscale, persistence] = await Promise.all([
      safeCall(() => buildMedia(services), null),
      safeCall(getTailscaleStatus, {
        installed: false,
        running: false,
        connected: false,
      }),
      safeCall(getPersistence, null),
    ]);

    broadcast({
      type: "snapshot",
      mode: config.source,
      system,
      battery,
      services,
      downloads,
      media,
      suite: getSuiteStatus(),
      remote: { tailscale },
      ...(historyPoint ? { historyPoint } : {}),
      guardian: getGuardianStatus(),
      persistence,
      alerts: getAlerts(),
    });
  } finally {
    tickRunning = false;
  }
}

/** Dispara un refresco inmediato (coalescido) tras una acción del usuario. */
function triggerImmediateRefresh() {
  if (shuttingDown || wss.clients.size === 0) return;
  if (refreshTimer) clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    runMetricsTick({ recordPoint: false }).catch(() => {});
  }, 80);
  refreshTimer.unref?.();
}

function scheduleMetricsTick() {
  if (shuttingDown) return;
  metricsTimer = setTimeout(async () => {
    try {
      await runMetricsTick();
    } catch (err) {
      console.error("Error en tick de métricas:", err?.message || err);
    } finally {
      scheduleMetricsTick();
    }
  }, config.metricsIntervalMs);
  metricsTimer.unref?.();
}

scheduleMetricsTick();

// --- Arranque y apagado limpio ---------------------------------------------

const scheme = isHttps ? "https" : "http";

server.listen(config.port, config.host, () => {
  console.log(
    `Lazarus agent escuchando en ${scheme}://${config.host}:${config.port}`,
  );
  console.log(
    `  Fuente de métricas: ${isMock ? "demo simulado (mock)" : isAdb ? "ADB (agentless)" : "local"}`,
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

  ensureMediaDir()
    .then((dir) => console.log(`  Carpeta de medios: ${dir}`))
    .catch(() => {});

  autostartInstalled()
    .then((r) => {
      const started = Object.keys(r).filter((id) => r[id] === "started");
      if (started.length) {
        console.log(`  Servicios reanudados: ${started.join(", ")}`);
      }
    })
    .catch(() => {});

  showRunningNotification({ port: config.port, token: TOKEN })
    .then((shown) => {
      if (shown) {
        console.log("  Notificación de Lazarus publicada en el dispositivo.");
      }
    })
    .catch(() => {});
});

function gracefulShutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  if (metricsTimer) clearTimeout(metricsTimer);
  if (refreshTimer) clearTimeout(refreshTimer);
  clearRunningNotification()
    .catch(() => {})
    .finally(() => {
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(0), 1500).unref();
    });
}
process.on("SIGINT", gracefulShutdown);
process.on("SIGTERM", gracefulShutdown);
