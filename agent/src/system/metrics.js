import os from "node:os";
import fs from "node:fs/promises";
import { run } from "../util/exec.js";

/** Lectura instantanea de tiempos de CPU agregados (Linux /proc/stat). */
async function readCpuTimes() {
  try {
    const stat = await fs.readFile("/proc/stat", "utf8");
    const line = stat.split("\n").find((l) => l.startsWith("cpu "));
    if (!line) return null;
    const parts = line.trim().split(/\s+/).slice(1).map(Number);
    const idle = parts[3] + (parts[4] || 0); // idle + iowait
    const total = parts.reduce((a, b) => a + b, 0);
    return { idle, total };
  } catch {
    return null;
  }
}

let lastCpu = null;
let procStatReliable = true;

/** Núcleos de forma síncrona (os.cpus() puede venir vacío en Android). */
function coresCount() {
  const n = os.cpus()?.length || 0;
  if (n > 0) return n;
  try {
    return os.availableParallelism();
  } catch {
    return 1;
  }
}

/** Estimación de uso de CPU a partir de la carga media (fallback robusto). */
function loadavgUsage() {
  const load = os.loadavg()[0];
  const cores = coresCount() || 1;
  return Math.min(100, Math.max(0, Math.round((load / cores) * 100)));
}

/**
 * Uso de CPU en %. Preferimos el delta de /proc/stat, pero en Android sin root
 * el campo "idle" llega congelado a las apps (Termux), lo que daría un 100%
 * falso permanente. Si detectamos esa congelación, caemos a loadavg.
 */
async function getCpuUsage() {
  if (!procStatReliable) return loadavgUsage();
  const now = await readCpuTimes();
  if (!now) return loadavgUsage();
  if (!lastCpu) {
    lastCpu = now;
    return loadavgUsage();
  }
  const idleDelta = now.idle - lastCpu.idle;
  const totalDelta = now.total - lastCpu.total;
  lastCpu = now;
  if (totalDelta <= 0) return loadavgUsage();
  if (idleDelta <= 0) {
    // idle no avanza pese a haber actividad -> /proc/stat no es fiable aquí.
    procStatReliable = false;
    return loadavgUsage();
  }
  return Math.round((1 - idleDelta / totalDelta) * 100);
}

/** Memoria en bytes y porcentaje. */
function getMemory() {
  const total = os.totalmem();
  const free = os.freemem();
  const used = total - free;
  return {
    total,
    used,
    free,
    percent: total ? Math.round((used / total) * 100) : 0,
  };
}

/** Uso de disco del almacenamiento principal via `df` (Linux/Termux). */
async function getStorage() {
  const out = await run("df -kP $HOME 2>/dev/null || df -kP /");
  if (!out) return null;
  const lines = out.split("\n");
  const last = lines[lines.length - 1].trim().split(/\s+/);
  if (last.length < 5) return null;
  const total = Number(last[1]) * 1024;
  const used = Number(last[2]) * 1024;
  const free = Number(last[3]) * 1024;
  return {
    total,
    used,
    free,
    percent: total ? Math.round((used / total) * 100) : 0,
  };
}

/**
 * Normaliza una lectura de zona térmica a grados Celsius. El kernel no es
 * consistente entre dispositivos: unos reportan miligrados (36800), otros
 * decigrados (368 → 36.8°C) y algunos grados directos (37). Como un SoC real
 * vive entre ~10 y ~110°C, usamos el orden de magnitud para decidir la escala.
 */
function normalizeTemp(value) {
  if (!Number.isFinite(value) || value <= 0) return null;
  let t = value;
  if (t > 1000) t = t / 1000; // miligrados (36800 -> 36.8)
  else if (t > 100) t = t / 10; // decigrados (433 -> 43.3)
  // <= 100: ya en grados
  return t;
}

// Nombres de zona que corresponden a la CPU/SoC. El kernel expone decenas de
// zonas (batería, PMIC, módem, cámara, "skin"/carcasa…) y muchas están calientes
// o mal calibradas; quedarnos con el máximo de TODAS daba lecturas disparatadas
// (p.ej. un sensor "sys-therm" a 81°C con la CPU real a 40°C).
const CPU_ZONE_RE = /(?:^|[-_])(?:cpu|cpuss|tsens|mtktscpu|apc|kryo)/i;

/** Temperatura de CPU/SoC leyendo las zonas termicas del kernel. */
async function getCpuTemp() {
  try {
    const base = "/sys/class/thermal";
    const zones = await fs.readdir(base).catch(() => []);
    const cpuTemps = [];
    const allTemps = [];
    for (const zone of zones) {
      if (!zone.startsWith("thermal_zone")) continue;
      const raw = await fs
        .readFile(`${base}/${zone}/temp`, "utf8")
        .catch(() => null);
      if (!raw) continue;
      const t = normalizeTemp(Number(raw.trim()));
      // Rango plausible de un sensor de temperatura: descarta basura como
      // -40°C (sensor desconectado) o zonas que en realidad son voltaje/corriente.
      if (t == null || t < 5 || t > 120) continue;
      allTemps.push(t);
      const type = (
        await fs.readFile(`${base}/${zone}/type`, "utf8").catch(() => "")
      ).trim();
      if (CPU_ZONE_RE.test(type)) cpuTemps.push(t);
    }
    // Con zonas de CPU identificadas, el núcleo más caliente es lo relevante.
    if (cpuTemps.length) return Math.round(Math.max(...cpuTemps));
    // Sin tipos de CPU fiables, la mediana de las zonas plausibles evita que un
    // sensor disparatado infle la lectura (mucho más robusto que el máximo).
    if (!allTemps.length) return null;
    allTemps.sort((a, b) => a - b);
    return Math.round(allTemps[Math.floor(allTemps.length / 2)]);
  } catch {
    return null;
  }
}

/** Número de núcleos, con fallbacks porque os.cpus() devuelve [] en Android. */
async function getCores() {
  const n = os.cpus()?.length || 0;
  if (n > 0) return n;
  try {
    const ci = await fs.readFile("/proc/cpuinfo", "utf8");
    const m = ci.match(/^processor\s*:/gm);
    if (m && m.length) return m.length;
  } catch {
    /* sin /proc/cpuinfo legible */
  }
  try {
    return os.availableParallelism();
  } catch {
    return 1;
  }
}

export async function collectSystemMetrics() {
  const [cpu, storage, temp, cores] = await Promise.all([
    getCpuUsage(),
    getStorage(),
    getCpuTemp(),
    getCores(),
  ]);
  return {
    timestamp: Date.now(),
    hostname: os.hostname(),
    platform: os.platform(),
    uptime: os.uptime(),
    cores,
    loadavg: os.loadavg(),
    cpu: { percent: cpu },
    memory: getMemory(),
    storage,
    cpuTemp: temp,
  };
}
