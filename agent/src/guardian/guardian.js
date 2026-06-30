import { EventEmitter } from "node:events";
import { getSettings } from "../settings/store.js";
import { controlDownload } from "../downloads/transmission.js";
import { raiseAlert } from "../alerts/alerts.js";

/**
 * Battery Guardian: protege el dispositivo pausando descargas automáticamente
 * cuando la temperatura sube demasiado o la batería baja (sin enchufar), y
 * reanudándolas al volver a condiciones seguras.
 *
 * Usa histéresis (umbral de pausa distinto del de reanudación) para evitar
 * oscilaciones, y solo reanuda los torrents que él mismo pausó (respeta los que
 * el usuario pausó a mano).
 */

export const guardianEvents = new EventEmitter();

const state = {
  holding: false,
  tempActive: false,
  battActive: false,
  pausedIds: [],
  reason: null,
  lastEvent: null,
};

function pushEvent(ev) {
  const event = { ...ev, at: Date.now() };
  state.lastEvent = event;
  guardianEvents.emit("event", event);
  raiseAlert({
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
  for (const item of downloads.items) {
    if (item.status === "stopped") continue;
    if (state.pausedIds.includes(item.id)) continue;
    try {
      await controlDownload(item.id, "stop");
      state.pausedIds.push(item.id);
    } catch {
      /* el daemon puede no estar disponible momentáneamente */
    }
  }
}

/** Reanuda solo los torrents que el guardián había pausado. */
async function releaseHold(downloads) {
  const ids = [...state.pausedIds];
  state.pausedIds = [];
  if (!downloads?.available) return;
  const existing = new Set(downloads.items.map((i) => i.id));
  for (const id of ids) {
    if (!existing.has(id)) continue;
    try {
      await controlDownload(id, "start");
    } catch {
      /* ignore */
    }
  }
}

export function getGuardianStatus() {
  const g = getSettings().guardian;
  return {
    enabled: g.enabled,
    holding: state.holding,
    reason: state.reason,
    reasons: { temp: state.tempActive, battery: state.battActive },
    pausedCount: state.pausedIds.length,
    lastEvent: state.lastEvent,
  };
}

export async function runGuardian(battery, downloads) {
  const g = getSettings().guardian;

  if (!g.enabled) {
    if (state.holding) {
      await releaseHold(downloads);
      state.holding = false;
      state.tempActive = false;
      state.battActive = false;
      state.reason = null;
      pushEvent({
        type: "released",
        level: "info",
        message: "Guardián desactivado: descargas reanudadas.",
      });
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
  } else if (state.holding) {
    await releaseHold(downloads);
    state.holding = false;
    state.reason = null;
    pushEvent({
      type: "resumed",
      level: "ok",
      message: "Condiciones normales: descargas reanudadas.",
    });
  }

  return getGuardianStatus();
}
