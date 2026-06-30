import { run, commandExists } from "../util/exec.js";
import { getSettings } from "../settings/store.js";

/**
 * Lee el estado de la bateria. En Termux usa `termux-battery-status`
 * (requiere el paquete Termux:API). Fuera de Termux intenta leer sysfs,
 * y si nada esta disponible devuelve un estado "desconocido".
 */
export async function collectBattery() {
  // 1) Termux:API -> JSON estructurado.
  if (await commandExists("termux-battery-status")) {
    const out = await run("termux-battery-status");
    if (out) {
      try {
        const data = JSON.parse(out);
        const level = data.percentage ?? null;
        const tempC =
          typeof data.temperature === "number"
            ? Math.round(data.temperature)
            : null;
        return decorate({
          level,
          temperature: tempC,
          status: (data.status || "UNKNOWN").toLowerCase(),
          plugged: data.plugged && data.plugged !== "UNPLUGGED",
          health: (data.health || "UNKNOWN").toLowerCase(),
          source: "termux-api",
        });
      } catch {
        /* cae al siguiente metodo */
      }
    }
  }

  // 2) sysfs (Linux generico).
  const capacity = await run(
    "cat /sys/class/power_supply/*/capacity 2>/dev/null | head -n1",
  );
  if (capacity) {
    const statusRaw = await run(
      "cat /sys/class/power_supply/*/status 2>/dev/null | head -n1",
    );
    return decorate({
      level: Number(capacity),
      temperature: null,
      status: (statusRaw || "unknown").toLowerCase(),
      plugged: statusRaw ? /charging|full/i.test(statusRaw) : null,
      health: "unknown",
      source: "sysfs",
    });
  }

  // 3) Sin datos (p.ej. desarrollo en PC sin bateria accesible).
  return decorate({
    level: null,
    temperature: null,
    status: "unknown",
    plugged: null,
    health: "unknown",
    source: "unavailable",
  });
}

/** Anade avisos y recomendaciones de salud de bateria. */
function decorate(battery) {
  const warnings = [];
  const { batteryTempWarning, batteryChargeCeiling } = getSettings();

  if (
    typeof battery.temperature === "number" &&
    battery.temperature >= batteryTempWarning
  ) {
    warnings.push({
      level: "danger",
      code: "high-temp",
      message: `Temperatura de bateria alta (${battery.temperature}°C). El calor es el principal enemigo de la bateria; mejora la ventilacion.`,
    });
  }

  if (
    typeof battery.level === "number" &&
    battery.plugged &&
    battery.level > batteryChargeCeiling
  ) {
    warnings.push({
      level: "warn",
      code: "overcharge",
      message: `Cargado al ${battery.level}% y enchufado. Mantenerlo cerca del 100% acelera el desgaste; lo ideal es limitar la carga a ~${batteryChargeCeiling}%.`,
    });
  }

  if (battery.health && !["good", "unknown"].includes(battery.health)) {
    warnings.push({
      level: "warn",
      code: "health",
      message: `Estado de salud de la bateria reportado como "${battery.health}".`,
    });
  }

  return { ...battery, warnings, checkedAt: Date.now() };
}
