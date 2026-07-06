import fs from "node:fs";
import path from "node:path";
import { EventEmitter } from "node:events";
import { fileURLToPath } from "node:url";
import { config } from "../config.js";

/**
 * Store de configuración persistente. Es la fuente de verdad viva del agente:
 * arranca con los valores de config.js (que vienen de variables de entorno),
 * fusiona lo guardado en disco, y notifica cambios por eventos.
 *
 * Los módulos (files, transmission, battery, guardian) leen de aquí en caliente,
 * de modo que cambiar un ajuste desde el panel surte efecto sin reiniciar.
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const settingsFile = path.resolve(__dirname, "../../.lazarus-settings.json");

export const settingsEvents = new EventEmitter();

function defaults() {
  return {
    filesRoot: config.filesRoot,
    // Carpeta de medios (relativa a la raíz del NAS): ahí descarga Transmission
    // y ahí debe apuntar la biblioteca de Jellyfin. Es el "pegamento" del flujo.
    mediaDir: "Media",
    // Clasifica automáticamente las descargas en Media/Películas y Media/Series
    // según el nombre del torrent. Desactívalo para descargar todo en Media.
    organizeMedia: true,
    // Cuando organizeMedia está activo, agrupa los episodios de una misma serie
    // en una subcarpeta por serie (Media/Series/<nombre>) para que Jellyfin los
    // organice como una sola serie con varios episodios en vez de entradas
    // sueltas. Desactívalo si la heurística de nombre no encaja con tus releases.
    groupSeries: true,
    // Galería de fotos: carpetas (relativas a la raíz) a escanear y subcarpetas
    // a excluir. Por defecto DCIM (cámara + capturas en Android).
    gallery: {
      folders: ["DCIM"],
      exclude: [],
    },
    transmission: {
      url: config.transmission.url,
      user: config.transmission.user,
      pass: config.transmission.pass,
    },
    jellyfin: {
      url: "http://127.0.0.1:8096",
      // API key creada en Jellyfin (Panel → Avanzado → Claves API) para poder
      // disparar escaneos de biblioteca desde Lazarus.
      apiKey: null,
    },
    batteryTempWarning: config.batteryTempWarning,
    batteryChargeCeiling: config.batteryChargeCeiling,
    guardian: {
      enabled: false,
      pauseOnHighTemp: true,
      tempLimit: 42,
      resumeTempLimit: 38,
      pauseOnLowBattery: true,
      batteryFloor: 30,
    },
  };
}

function deepMerge(base, patch) {
  if (!patch || typeof patch !== "object") return base;
  const out = Array.isArray(base) ? [...base] : { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (
      value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      out[key] &&
      typeof out[key] === "object"
    ) {
      out[key] = deepMerge(out[key], value);
    } else {
      out[key] = value;
    }
  }
  return out;
}

let current = defaults();

function load() {
  try {
    if (fs.existsSync(settingsFile)) {
      const raw = JSON.parse(fs.readFileSync(settingsFile, "utf8"));
      current = deepMerge(defaults(), raw);
    }
  } catch {
    /* fichero corrupto o ilegible: nos quedamos con los defaults */
  }
}

function persist() {
  try {
    fs.writeFileSync(settingsFile, JSON.stringify(current, null, 2), {
      mode: 0o600,
    });
  } catch {
    /* si no se puede escribir, el ajuste vive solo en memoria */
  }
}

load();

export function getSettings() {
  return current;
}

export function updateSettings(patch) {
  const previous = current;
  current = deepMerge(current, patch);
  persist();
  settingsEvents.emit("change", current, previous);
  return current;
}
