import { catalog } from "../services/catalog.js";
import { record } from "../system/history.js";

/**
 * Proveedor de datos simulados para el modo demo (`LAZARUS_SOURCE=mock` o
 * `npm run demo`). Permite probar y enseñar Lazarus desde cualquier PC en
 * 10 segundos sin necesidad de conectar un Android físico ni Termux.
 */

const startedAt = Date.now() - 4 * 24 * 3600 * 1000 - 7 * 3600 * 1000;
let tick = 0;

function wave(base, amp, phase, min = 0, max = 100) {
  const v = base + Math.sin(tick * 0.45 + phase) * amp;
  return Math.round(Math.min(max, Math.max(min, v)));
}

export async function collectMockSystemMetrics() {
  tick += 1;
  const cpuPercent = wave(24, 14, 0, 5, 88);
  const memPercent = wave(54, 6, 1.3, 35, 85);
  const totalMem = 3 * 1024 * 1024 * 1024;
  const usedMem = Math.round((totalMem * memPercent) / 100);
  const totalDisk = 32 * 1024 * 1024 * 1024;
  const usedDisk = Math.round(totalDisk * 0.61);

  return {
    timestamp: Date.now(),
    hostname: "moto-g5-plus (demo)",
    platform: "android",
    uptime: Math.floor((Date.now() - startedAt) / 1000),
    cores: 8,
    loadavg: [
      Number((cpuPercent / 25).toFixed(2)),
      Number((cpuPercent / 28).toFixed(2)),
      0.85,
    ],
    cpu: { percent: cpuPercent },
    memory: {
      total: totalMem,
      used: usedMem,
      free: totalMem - usedMem,
      percent: memPercent,
    },
    storage: {
      total: totalDisk,
      used: usedDisk,
      free: totalDisk - usedDisk,
      percent: 61,
    },
    cpuTemp: wave(41, 4, 2.1, 32, 62),
  };
}

export async function collectMockBattery() {
  const level = 78;
  const temperature = wave(33, 2, 0.7, 28, 44);
  return {
    level,
    temperature,
    status: "not charging",
    plugged: true,
    health: "good",
    source: "mock",
    warnings: [],
    checkedAt: Date.now(),
  };
}

const INSTALLED_DEMO = new Set([
  "transmission",
  "minidlna",
  "tailscale",
  "adguardhome",
  "syncthing",
]);
const RUNNING_DEMO = new Set(["transmission", "minidlna", "tailscale", "adguardhome"]);

export async function listMockServices() {
  return catalog.map((s) => {
    const installed = INSTALLED_DEMO.has(s.id);
    const running = RUNNING_DEMO.has(s.id);
    return {
      id: s.id,
      name: s.name,
      category: s.category,
      viability: s.viability,
      description: s.description,
      icon: s.icon,
      port: s.port ?? null,
      docsUrl: s.docsUrl ?? null,
      requiresProot: Boolean(s.requiresProot),
      suite: Boolean(s.suite),
      canStart: Boolean(s.start),
      canStop: Boolean(s.stop),
      installed,
      running,
      status: installed ? "installed" : "available",
      step: 0,
      totalSteps: s.steps?.length ?? 0,
      log: null,
    };
  });
}

let demoPct = 64;
export async function listMockDownloads() {
  demoPct = demoPct >= 99 ? 42 : demoPct + 1;
  return {
    available: true,
    items: [
      {
        id: 1,
        name: "Big.Buck.Bunny.2008.1080p.BluRay.x264",
        percent: demoPct,
        status: "downloading",
        rateDownload: 3_450_000,
        rateUpload: 210_000,
        totalSize: 1_850_000_000,
        eta: Math.max(15, (100 - demoPct) * 6),
        peers: 18,
        error: null,
        filesPath: "Media/Películas/Big.Buck.Bunny.2008.1080p.BluRay.x264",
      },
      {
        id: 2,
        name: "Sintel.2010.1080p.Remastered.mkv",
        percent: 100,
        status: "seeding",
        rateDownload: 0,
        rateUpload: 120_000,
        totalSize: 940_000_000,
        eta: null,
        peers: 6,
        error: null,
        filesPath: "Media/Películas/Sintel.2010.1080p.Remastered.mkv",
      },
      {
        id: 3,
        name: "Cosmos.S01E01.1080p.WEB-DL.mkv",
        percent: 100,
        status: "stopped",
        rateDownload: 0,
        rateUpload: 0,
        totalSize: 1_420_000_000,
        eta: null,
        peers: 0,
        error: null,
        filesPath: "Media/Series/Cosmos/Cosmos.S01E01.1080p.WEB-DL.mkv",
      },
    ],
  };
}

export async function getMockTailscaleStatus() {
  return {
    installed: true,
    running: true,
    connected: true,
    backendState: "Running",
    ip: "100.101.42.17",
    host: "lazarus-moto-g5",
    dnsName: "lazarus-moto-g5.tailnet-demo.ts.net",
  };
}

export async function getMockPersistence() {
  return {
    isTermux: true,
    arch: "arm",
    androidSdk: 27,
    vendor: {
      manufacturer: "motorola",
      brand: "motorola",
      model: "Moto G (5) Plus",
      key: "motorola",
    },
    agentUptime: Math.round(process.uptime()),
    deviceUptime: Math.floor((Date.now() - startedAt) / 1000),
    bootConfigured: true,
    serviceConfigured: true,
    termuxApi: true,
    phantomMonitor: { state: "na", raw: null },
  };
}

/** Precarga puntos iniciales para que los sparklines salgan poblados al abrir. */
export function seedMockHistory() {
  for (let i = 0; i < 24; i++) {
    tick = i;
    record({
      cpu: wave(24, 14, 0, 5, 88),
      memory: wave(54, 6, 1.3, 35, 85),
      temp: wave(41, 4, 2.1, 32, 62),
      battery: 78,
    });
  }
}
