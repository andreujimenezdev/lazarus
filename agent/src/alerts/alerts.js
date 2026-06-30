import { EventEmitter } from "node:events";

/**
 * Hub central de alertas. Cualquier módulo (guardian, monitor de umbrales,
 * servicios) levanta alertas aquí. Mantiene un buffer reciente y evita el spam
 * con un cooldown por código de alerta.
 */

const MAX = 50;
const buffer = []; // más reciente primero
const lastRaised = new Map(); // code -> timestamp

export const alertsEvents = new EventEmitter();

export function raiseAlert({
  source,
  level = "info",
  code,
  message,
  cooldownMs = 60000,
}) {
  const now = Date.now();
  const prev = lastRaised.get(code);
  if (cooldownMs > 0 && prev && now - prev < cooldownMs) return null;
  lastRaised.set(code, now);

  const alert = { id: `${code}-${now}`, source, level, code, message, at: now };
  buffer.unshift(alert);
  if (buffer.length > MAX) buffer.pop();
  alertsEvents.emit("alert", alert);
  return alert;
}

export function getAlerts() {
  return buffer;
}

// Vacía el histórico. Con `level` (info|warn|danger|ok) borra solo ese tipo;
// sin argumento, borra todo.
export function clearAlerts(level) {
  if (!level) {
    buffer.length = 0;
    return;
  }
  const kept = buffer.filter((a) => a.level !== level);
  buffer.length = 0;
  buffer.push(...kept);
}
