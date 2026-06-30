import { spawn } from "node:child_process";
import { catalog, findService } from "./catalog.js";
import { run } from "../util/exec.js";

/**
 * Ciclo de vida de los servicios: arrancar, parar y auto-arrancar lo instalado.
 *
 * Los daemons se lanzan "detached" para que sobrevivan a peticiones puntuales;
 * la persistencia tras reinicios la da Termux:Boot (arranca el agente) + el
 * auto-arranque de abajo (el agente levanta lo que esté instalado y parado).
 */

async function isRunning(service) {
  if (!service?.isRunning) return false;
  return Boolean(await run(service.isRunning));
}

async function isInstalled(service) {
  if (!service?.detect) return false;
  return Boolean(await run(service.detect));
}

export async function startService(id) {
  const service = findService(id);
  if (!service) {
    const err = new Error(`Servicio desconocido: ${id}`);
    err.code = "NOT_FOUND";
    throw err;
  }
  if (!service.start) return { ok: false, reason: "no-start" };
  if (await isRunning(service)) return { ok: true, already: true };

  const child = spawn(service.start, {
    shell: true,
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  });
  child.unref();
  return { ok: true, started: true };
}

export async function stopService(id) {
  const service = findService(id);
  if (!service) {
    const err = new Error(`Servicio desconocido: ${id}`);
    err.code = "NOT_FOUND";
    throw err;
  }
  if (!service.stop) return { ok: false, reason: "no-stop" };
  await run(service.stop);
  return { ok: true, stopped: true };
}

/**
 * Al arrancar el agente: levanta cada servicio instalado que tenga arranque y
 * no esté ya corriendo. Es lo que da continuidad tras un reinicio del aparato.
 */
export async function autostartInstalled() {
  const results = {};
  for (const service of catalog) {
    if (!service.start) continue;
    if (!(await isInstalled(service))) continue;
    if (await isRunning(service)) continue;
    try {
      await startService(service.id);
      results[service.id] = "started";
    } catch {
      results[service.id] = "error";
    }
  }
  return results;
}
