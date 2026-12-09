import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { run, commandExists } from "../util/exec.js";

/**
 * "Doctor" de persistencia: comprueba, en la medida en que Termux lo permite sin
 * root, qué piezas anti-Android-mata-procesos están en su sitio. Lo que no se
 * puede verificar desde dentro (optimización de batería, wake lock real) se deja
 * como paso manual con instrucciones en el panel.
 */

const PREFIX = process.env.PREFIX || "";

function isTermux() {
  return (
    PREFIX.includes("com.termux") ||
    fs.existsSync("/data/data/com.termux/files/usr")
  );
}

function bootConfigured() {
  try {
    const dir = path.join(os.homedir(), ".termux", "boot");
    return fs.existsSync(dir) && fs.readdirSync(dir).length > 0;
  } catch {
    return false;
  }
}

function serviceConfigured() {
  try {
    return fs.existsSync(path.join(PREFIX, "var", "service", "lazarus", "run"));
  } catch {
    return false;
  }
}

async function androidSdk() {
  const v = await run("getprop ro.build.version.sdk");
  const n = v ? Number(v.trim()) : NaN;
  return Number.isFinite(n) ? n : null;
}

/**
 * Identifica el fabricante para poder dar los pasos exactos anti-mata-procesos
 * de cada capa (MIUI, One UI, ColorOS…). La clave `key` la usa el panel para
 * elegir las instrucciones y el enlace a dontkillmyapp.com.
 */
async function deviceVendor() {
  const [manufacturer, brand, model] = await Promise.all([
    run("getprop ro.product.manufacturer"),
    run("getprop ro.product.brand"),
    run("getprop ro.product.model"),
  ]);
  const m = (manufacturer || "").trim();
  const b = (brand || "").trim();
  const md = (model || "").trim();
  const hay = `${m} ${b}`.toLowerCase();

  let key = "general";
  if (/xiaomi|redmi|poco/.test(hay)) key = "xiaomi";
  else if (/samsung/.test(hay)) key = "samsung";
  else if (/oneplus/.test(hay)) key = "oneplus";
  else if (/realme/.test(hay)) key = "realme";
  else if (/oppo/.test(hay)) key = "oppo";
  else if (/vivo|iqoo/.test(hay)) key = "vivo";
  else if (/honor/.test(hay)) key = "honor";
  else if (/huawei/.test(hay)) key = "huawei";
  else if (/google|pixel/.test(hay)) key = "google";
  else if (/motorola|moto|lenovo/.test(hay)) key = "motorola";
  else if (/nokia|hmd/.test(hay)) key = "nokia";
  else if (/sony/.test(hay)) key = "sony";
  else if (/asus/.test(hay)) key = "asus";

  return {
    manufacturer: m || null,
    brand: b || null,
    model: md || null,
    key,
  };
}

/**
 * Lee (best-effort) el ajuste del Phantom Process Killer. Solo existe en
 * Android 12+ (SDK 31). En versiones anteriores no aplica: lo marcamos como
 * "n/a" para no alarmar.
 */
async function phantomMonitor(sdk) {
  if (typeof sdk === "number" && sdk < 31) {
    return { state: "na", raw: null };
  }
  const value = await run(
    "settings get global settings_enable_monitor_phantom_procs",
  );
  if (value === null) return { state: "unknown", raw: null };
  const v = value.trim().toLowerCase();
  if (v === "false") return { state: "disabled", raw: v }; // bien
  if (v === "true") return { state: "enabled", raw: v }; // mal
  return { state: "unknown", raw: v }; // 'null' u otros
}

// Caché de 60s para las sondas de sistema (getprop, settings, commandExists):
// son datos casi estáticos y consultarlos cada 2s desperdicia CPU/batería.
let probeCache = null;
let probeCacheAt = 0;
const PROBE_TTL_MS = 60 * 1000;

export async function getPersistence() {
  const termux = isTermux();
  if (!termux) {
    // En PC (dev) no aplica; devolvemos lo mínimo para no asustar en el panel.
    return {
      isTermux: false,
      agentUptime: Math.round(process.uptime()),
      deviceUptime: Math.round(os.uptime()),
    };
  }

  const now = Date.now();
  if (!probeCache || now - probeCacheAt >= PROBE_TTL_MS) {
    const [hasTermuxApi, sdk, vendor] = await Promise.all([
      commandExists("termux-wake-lock"),
      androidSdk(),
      deviceVendor(),
    ]);
    const phantom = await phantomMonitor(sdk);
    probeCache = {
      arch: process.arch, // 'arm' (32) o 'arm64' (64): mismo agente en ambos
      androidSdk: sdk,
      vendor,
      bootConfigured: bootConfigured(),
      serviceConfigured: serviceConfigured(),
      termuxApi: hasTermuxApi,
      phantomMonitor: phantom,
    };
    probeCacheAt = now;
  }

  return {
    isTermux: true,
    ...probeCache,
    agentUptime: Math.round(process.uptime()),
    deviceUptime: Math.round(os.uptime()),
  };
}

/** Adquiere un wake lock de Termux para evitar el sueño profundo de la CPU. */
export async function acquireWakeLock() {
  const ok = await commandExists("termux-wake-lock");
  if (!ok) {
    const err = new Error(
      "termux-wake-lock no disponible. Instala el paquete termux-api.",
    );
    err.code = "NOT_FOUND";
    throw err;
  }
  await run("termux-wake-lock");
  return { ok: true };
}
