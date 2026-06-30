import { EventEmitter } from "node:events";
import { suiteIds, findService } from "./catalog.js";
import { run } from "../util/exec.js";
import { runServiceInstall } from "./manager.js";

/**
 * Orquestador de la "suite Lazarus": instala todos los servicios del paquete de
 * una sola vez, en orden, saltando los ya instalados y siguiendo aunque alguno
 * falle (best-effort). Reutiliza el motor de instalación por pasos (con logs en
 * vivo por servicio) y emite su propio progreso agregado.
 */

export const suiteEvents = new EventEmitter();

let state = {
  status: "idle", // idle | installing | done | error
  current: null, // id del servicio en curso
  results: {}, // id -> "installed" | "error" | "skipped"
  startedAt: null,
  finishedAt: null,
};

function emit() {
  suiteEvents.emit("suite", getSuiteStatus());
}

export function getSuiteStatus() {
  return { ...state, ids: suiteIds, results: { ...state.results } };
}

async function isInstalled(service) {
  if (!service?.detect) return false;
  return Boolean(await run(service.detect));
}

/** Instala (o continúa) la suite completa. No bloquea: corre en segundo plano. */
export function installSuite() {
  if (state.status === "installing") return getSuiteStatus();

  state = {
    status: "installing",
    current: null,
    results: {},
    startedAt: Date.now(),
    finishedAt: null,
  };
  emit();

  (async () => {
    for (const id of suiteIds) {
      const service = findService(id);
      if (!service) continue;
      state.current = id;
      emit();

      if (await isInstalled(service)) {
        state.results[id] = "skipped";
        emit();
        continue;
      }

      let final = "error";
      try {
        final = await runServiceInstall(id);
      } catch {
        final = "error";
      }
      state.results[id] = final;
      emit();
    }

    state.current = null;
    state.finishedAt = Date.now();
    state.status = Object.values(state.results).includes("error")
      ? "error"
      : "done";
    emit();
  })();

  return getSuiteStatus();
}
