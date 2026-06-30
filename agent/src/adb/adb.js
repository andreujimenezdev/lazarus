import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/**
 * Fuente de métricas "agentless": en lugar de leer /proc local, consulta un
 * dispositivo Android conectado por ADB. Permite ver datos reales del móvil/
 * tablet en el panel de Lazarus SIN instalar nada en el dispositivo.
 */

let resolvedAdb = null;
let resolvedSerial = process.env.LAZARUS_ADB_SERIAL || null;
let lastCpu = null;

function adbPath() {
  if (resolvedAdb) return resolvedAdb;
  const candidates = [
    process.env.LAZARUS_ADB,
    process.env.LOCALAPPDATA &&
      path.join(
        process.env.LOCALAPPDATA,
        "Android",
        "Sdk",
        "platform-tools",
        "adb.exe",
      ),
    "adb",
  ].filter(Boolean);
  resolvedAdb = candidates.find((c) => c === "adb" || fs.existsSync(c)) || "adb";
  return resolvedAdb;
}

function execAdb(args, { timeout = 6000 } = {}) {
  return new Promise((resolve) => {
    execFile(adbPath(), args, { timeout, windowsHide: true }, (err, stdout) => {
      resolve(err ? null : stdout.toString());
    });
  });
}

async function ensureSerial() {
  if (resolvedSerial) return resolvedSerial;
  const out = await execAdb(["devices"]);
  if (!out) return null;
  const line = out
    .split("\n")
    .slice(1)
    .map((l) => l.trim())
    .find((l) => l.endsWith("\tdevice") || /\sdevice$/.test(l));
  resolvedSerial = line ? line.split(/\s+/)[0] : null;
  return resolvedSerial;
}

async function shell(command) {
  const serial = await ensureSerial();
  if (!serial) return null;
  return execAdb(["-s", serial, "shell", command]);
}

/** ¿Hay un dispositivo accesible por ADB? */
export async function isDeviceAvailable() {
  return Boolean(await ensureSerial());
}

function parseCpuLine(text) {
  const line = (text || "").split("\n").find((l) => l.startsWith("cpu "));
  if (!line) return null;
  const parts = line.trim().split(/\s+/).slice(1).map(Number);
  const idle = parts[3] + (parts[4] || 0);
  const total = parts.reduce((a, b) => a + b, 0);
  return { idle, total };
}

export async function collectSystemMetrics() {
  const [statRaw, memRaw, dfRaw, uptimeRaw, cpuinfoRaw, loadRaw, model] =
    await Promise.all([
      shell("cat /proc/stat"),
      shell("cat /proc/meminfo"),
      shell("df -k /data"),
      shell("cat /proc/uptime"),
      shell("cat /proc/cpuinfo"),
      shell("cat /proc/loadavg"),
      shell("getprop ro.product.model"),
    ]);

  // CPU
  let cpuPercent = 0;
  const now = parseCpuLine(statRaw);
  if (now && lastCpu) {
    const idleDelta = now.idle - lastCpu.idle;
    const totalDelta = now.total - lastCpu.total;
    if (totalDelta > 0)
      cpuPercent = Math.round((1 - idleDelta / totalDelta) * 100);
  }
  if (now) lastCpu = now;

  // Memoria
  let memory = { total: 0, used: 0, free: 0, percent: 0 };
  if (memRaw) {
    const get = (key) => {
      const m = memRaw.match(new RegExp(`${key}:\\s+(\\d+)`));
      return m ? Number(m[1]) * 1024 : 0;
    };
    const total = get("MemTotal");
    const available = get("MemAvailable") || get("MemFree");
    const used = total - available;
    memory = {
      total,
      used,
      free: available,
      percent: total ? Math.round((used / total) * 100) : 0,
    };
  }

  // Almacenamiento
  let storage = null;
  if (dfRaw) {
    const last = dfRaw.trim().split("\n").pop().trim().split(/\s+/);
    if (last.length >= 5) {
      const total = Number(last[1]) * 1024;
      const used = Number(last[2]) * 1024;
      const free = Number(last[3]) * 1024;
      storage = {
        total,
        used,
        free,
        percent: total ? Math.round((used / total) * 100) : 0,
      };
    }
  }

  const uptime = uptimeRaw ? Math.round(Number(uptimeRaw.split(/\s+/)[0])) : 0;
  const cores = cpuinfoRaw
    ? (cpuinfoRaw.match(/^processor/gm) || []).length
    : 0;
  const loadavg = loadRaw
    ? loadRaw.trim().split(/\s+/).slice(0, 3).map(Number)
    : [0, 0, 0];

  return {
    timestamp: Date.now(),
    hostname: model ? model.trim() : "android",
    platform: "android",
    uptime,
    cores,
    loadavg,
    cpu: { percent: cpuPercent },
    memory,
    // Las zonas térmicas del SoC requieren root en Android 12+, así que no
    // están disponibles en modo agentless. La temp de batería sí (abajo).
    storage,
    cpuTemp: null,
  };
}

const STATUS = {
  1: "unknown",
  2: "charging",
  3: "discharging",
  4: "not charging",
  5: "full",
};
const HEALTH = {
  1: "unknown",
  2: "good",
  3: "overheat",
  4: "dead",
  5: "over voltage",
  6: "unspecified failure",
  7: "cold",
};

export async function collectBattery() {
  const raw = await shell("dumpsys battery");
  if (!raw) {
    return {
      level: null,
      temperature: null,
      status: "unknown",
      plugged: null,
      health: "unknown",
      source: "adb-unavailable",
      warnings: [],
      checkedAt: Date.now(),
    };
  }

  const num = (key) => {
    const m = raw.match(new RegExp(`${key}:\\s*(-?\\d+)`));
    return m ? Number(m[1]) : null;
  };
  const bool = (key) => {
    const m = raw.match(new RegExp(`${key}:\\s*(true|false)`));
    return m ? m[1] === "true" : false;
  };

  const level = num("level");
  const tempRaw = num("temperature");
  const statusCode = num("status");
  const healthCode = num("health");
  const plugged = bool("AC powered") || bool("USB powered") || bool("Dock powered");

  const battery = {
    level,
    // dumpsys reporta la temperatura en décimas de grado (279 => 27.9°C).
    temperature: tempRaw != null ? Math.round(tempRaw / 10) : null,
    status: STATUS[statusCode] || "unknown",
    plugged,
    health: HEALTH[healthCode] || "unknown",
    source: "adb",
    checkedAt: Date.now(),
  };

  return decorate(battery);
}

function decorate(battery) {
  const warnings = [];
  if (typeof battery.temperature === "number" && battery.temperature >= 40) {
    warnings.push({
      level: "danger",
      code: "high-temp",
      message: `Temperatura de batería alta (${battery.temperature}°C). Mejora la ventilación.`,
    });
  }
  if (
    typeof battery.level === "number" &&
    battery.plugged &&
    battery.level > 80
  ) {
    warnings.push({
      level: "warn",
      code: "overcharge",
      message: `Cargado al ${battery.level}% y enchufado. En Samsung puedes activar "Protección de batería" (Ajustes → Batería) para limitar la carga al 80% sin root.`,
    });
  }
  return { ...battery, warnings };
}
