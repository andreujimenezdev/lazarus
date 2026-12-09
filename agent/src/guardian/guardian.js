import fs from "node:fs";
import path from "node:path";
import { EventEmitter } from "node:events";
import { fileURLToPath } from "node:url";
import { getSettings } from "../settings/store.js";
import { controlDownload } from "../downloads/transmission.js";
import { raiseAlert } from "../alerts/alerts.js";

/**
 * Battery Guardian: protege el dispositivo pausando descargas automáticamente
 * cuando la temperatura sube demasiado o la batería baja (sin enchufar), y
 * reanudándolas al volver a condiciones seguras.
 *
 * Usa histéresis (umbral de pausa distinto del de reanudación) para evitar
 * oscilaciones, solo reanuda los torrents que él mismo pausó (respeta los que
 * el usuario pausó a mano) y persiste los IDs pausados en disco para no
 * olvidarlos si Transmission falla momentáneamente o el agente se reinicia.
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultStateFile = path.resolve(__dirname, "../../.lazarus-guardian.json");

export function createGuardian({
  getSettingsFn = getSettings,
  controlDownloadFn = controlDownload,
  raiseAlertFn = raiseAlert,
  stateFile = defaultStateFile,
} = {}) {
  const guardianEvents = new EventEmitter();

  const state = {
    holding: false,
    tempActive: false,
    battActive: false,
    pausedIds: [],
    reason: null,
    lastEvent: null,
  };

  function loadPersisted() {
    if (!stateFile) return;
    try {
      if (!fs.existsSync(stateFile)) return;
      const raw = JSON.parse(fs.readFileSync(stateFile, "utf8"));
      if (Array.isArray(raw?.pausedIds) && raw.pausedIds.length > 0) {
        state.pausedIds = raw.pausedIds.filter((id) => Number.isFinite(Number(id)));
        state.holding = state.pausedIds.length > 0;
      }
    } catch {
      /* fichero corrupto o ilegible: arrancamos limpio */
    }
  }

  function persist() {
    if (!stateFile) return;
    try {
      if (state.pausedIds.length === 0) {
        if (fs.existsSync(stateFile)) fs.unlinkSync(stateFile);
        return;
      }
      fs.writeFileSync(
        stateFile,
        JSON.stringify({ pausedIds: state.pausedIds }, null, 2),
        { mode: 0o600 },
      );
    } catch {
      /* best-effort: en entornos de solo lectura vive en memoria */
    }
  }

  loadPersisted();

  function pushEvent(ev) {
    const event = { ...ev, at: Date.now() };
    state.lastEvent = event;
    guardianEvents.emit("event", event);
    raiseAlertFn({
      source: "guardian",
      level: ev.level === "ok" ? "info" : ev.level || "info",
      code: `guardian-${ev.type}`,
      message: ev.message,
      cooldownMs: 0,
    });
  }

  function reasonText(g, temp, level) {
    const parts = [];
    if (state.tempActive)
      parts.push(`temperatura ${temp}°C (límite ${g.tempLimit}°C)`);
    if (state.battActive)
      parts.push(`batería ${level}% (mínimo ${g.batteryFloor}%)`);
    return parts.join(" y ");
  }

  /** Pausa los torrents activos (no parados) y registra cuáles pausó. */
  async function enforceHold(downloads) {
    if (!downloads?.available) return;
    let changed = false;
    for (const item of downloads.items) {
      if (item.status === "stopped") continue;
      if (state.pausedIds.includes(item.id)) continue;
      try {
        await controlDownloadFn(item.id, "stop");
        state.pausedIds.push(item.id);
        changed = true;
      } catch {
        /* el daemon puede no estar disponible momentáneamente */
      }
    }
    if (changed) persist();
  }

  /**
   * Reanuda solo los torrents que el guardián había pausado.
   * Si Transmission no está disponible o un `start` falla, conserva el ID en
   * `pausedIds` para reintentar en el siguiente tick en lugar de olvidarlo.
   * Devuelve true cuando no queda ningún ID pendiente de reanudar.
   */
  async function releaseHold(downloads) {
    if (state.pausedIds.length === 0) return true;
    if (!downloads?.available) return false;

    const existing = new Set(downloads.items.map((i) => i.id));
    const remaining = [];

    for (const id of state.pausedIds) {
      if (!existing.has(id)) continue; // torrent borrado por el usuario
      try {
        await controlDownloadFn(id, "start");
      } catch {
        remaining.push(id); // reintentar en el próximo tick
      }
    }

    state.pausedIds = remaining;
    persist();
    return remaining.length === 0;
  }

  function getGuardianStatus() {
    const g = getSettingsFn().guardian;
    return {
      enabled: g.enabled,
      holding: state.holding,
      reason: state.reason,
      reasons: { temp: state.tempActive, battery: state.battActive },
      pausedCount: state.pausedIds.length,
      lastEvent: state.lastEvent,
    };
  }

  async function runGuardian(battery, downloads) {
    const g = getSettingsFn().guardian;

    if (!g.enabled) {
      if (state.holding || state.pausedIds.length > 0) {
        const allReleased = await releaseHold(downloads);
        state.tempActive = false;
        state.battActive = false;
        if (allReleased) {
          state.holding = false;
          state.reason = null;
          pushEvent({
            type: "released",
            level: "info",
            message: "Guardián desactivado: descargas reanudadas.",
          });
        }
      }
      return getGuardianStatus();
    }

    const temp = battery?.temperature;
    const level = battery?.level;
    const plugged = battery?.plugged;

    // Temperatura con histéresis.
    if (g.pauseOnHighTemp && typeof temp === "number") {
      if (temp >= g.tempLimit) state.tempActive = true;
      else if (temp <= g.resumeTempLimit) state.tempActive = false;
    } else {
      state.tempActive = false;
    }

    // Batería con histéresis (solo cuenta si no está enchufado).
    if (g.pauseOnLowBattery && typeof level === "number") {
      if (!plugged && level <= g.batteryFloor) state.battActive = true;
      else if (plugged || level > g.batteryFloor) state.battActive = false;
    } else {
      state.battActive = false;
    }

    const shouldHold = state.tempActive || state.battActive;

    if (shouldHold) {
      await enforceHold(downloads);
      state.reason = reasonText(g, temp, level);
      if (!state.holding) {
        state.holding = true;
        pushEvent({
          type: "paused",
          level: "warn",
          message: `Descargas pausadas: ${state.reason}.`,
        });
      }
    } else if (state.holding || state.pausedIds.length > 0) {
      const allReleased = await releaseHold(downloads);
      if (allReleased) {
        state.holding = false;
        state.reason = null;
        pushEvent({
          type: "resumed",
          level: "ok",
          message: "Condiciones normales: descargas reanudadas.",
        });
      }
    }

    return getGuardianStatus();
  }

  return { guardianEvents, getGuardianStatus, runGuardian };
}

const defaultGuardian = createGuardian();
export const guardianEvents = defaultGuardian.guardianEvents;
export const getGuardianStatus = defaultGuardian.getGuardianStatus;
export const runGuardian = defaultGuardian.runGuardian;
