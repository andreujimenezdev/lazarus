import { spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { run } from "../util/exec.js";
import { catalog, findService } from "./catalog.js";
import { startService } from "./runtime.js";

/** Emite "update" con el estado de un job cada vez que cambia (logs incluidos). */
export const events = new EventEmitter();

/** Estado en memoria de instalaciones. id -> { status, log, step, totalSteps }. */
const jobs = new Map();

const LOG_CAP = 8000;

// Pequena cache para no lanzar comandos de deteccion en cada tick del WebSocket.
let cache = null;
let cacheAt = 0;
const CACHE_TTL = 3000;

function invalidateCache() {
  cache = null;
}

async function probe(command) {
  if (!command) return false;
  return Boolean(await run(command));
}

function publicFields(service) {
  return {
    id: service.id,
    name: service.name,
    category: service.category,
    viability: service.viability,
    description: service.description,
    icon: service.icon,
    port: service.port ?? null,
    docsUrl: service.docsUrl ?? null,
    requiresProot: Boolean(service.requiresProot),
    suite: Boolean(service.suite),
    canStart: Boolean(service.start),
    canStop: Boolean(service.stop),
  };
}

function jobState(id) {
  const job = jobs.get(id);
  if (!job) return null;
  return {
    id,
    status: job.status,
    log: job.log,
    step: job.step,
    totalSteps: job.totalSteps,
  };
}

/** Catalogo + estado actual (instalado / corriendo / job en curso) de cada servicio. */
export async function listServices() {
  const now = Date.now();
  if (cache && now - cacheAt < CACHE_TTL) return cache;

  const list = await Promise.all(
    catalog.map(async (service) => {
      const installed = await probe(service.detect);
      const running = installed ? await probe(service.isRunning) : false;
      const job = jobs.get(service.id);
      return {
        ...publicFields(service),
        installed,
        running,
        status: job?.status ?? (installed ? "installed" : "available"),
        step: job?.step ?? 0,
        totalSteps: job?.totalSteps ?? (service.steps?.length ?? 0),
        log: job?.log ?? null,
      };
    }),
  );

  cache = list;
  cacheAt = now;
  return list;
}

function appendLog(id, job, text) {
  job.log = (job.log + text).slice(-LOG_CAP);
  events.emit("update", jobState(id));
}

function execStep(command, onLine) {
  return new Promise((resolve) => {
    const child = spawn(command, { shell: true, windowsHide: true });

    const handle = (buf) => {
      const lines = buf.toString().split(/\r?\n/);
      for (const line of lines) {
        if (line !== "") onLine(line + "\n");
      }
    };

    child.stdout.on("data", handle);
    child.stderr.on("data", handle);
    child.on("error", (err) => {
      onLine(`error: ${err.message}\n`);
      resolve(1);
    });
    child.on("close", (code) => resolve(code ?? 0));
  });
}

async function runSteps(service, job) {
  invalidateCache();
  const steps = service.steps ?? [];

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    job.step = i + 1;
    appendLog(service.id, job, `\n▶ ${step.name}\n`);

    const code = await execStep(step.run, (line) =>
      appendLog(service.id, job, line),
    );

    if (code !== 0) {
      job.status = "error";
      appendLog(
        service.id,
        job,
        `\n✖ Fallo en "${step.name}" (codigo ${code})\n`,
      );
      invalidateCache();
      return;
    }
  }

  job.status = "installed";
  appendLog(service.id, job, "\n✔ Instalacion completada\n");
  invalidateCache();

  // Auto-arranque: deja el servicio corriendo justo tras instalarlo.
  if (service.start) {
    try {
      const r = await startService(service.id);
      if (r?.started) appendLog(service.id, job, "▶ Servicio iniciado\n");
    } catch {
      /* el arranque puede fallar en este aparato; no es fatal */
    }
  }
}

/** Espera a que un job en curso termine (instalado o error) y devuelve su estado. */
function waitForJob(id) {
  return new Promise((resolve) => {
    const onUpdate = (state) => {
      if (state?.id === id && state.status !== "installing") {
        events.off("update", onUpdate);
        resolve(state.status);
      }
    };
    events.on("update", onUpdate);
  });
}

/**
 * Arranca (o engancha) la instalación de un servicio. Devuelve una promesa que
 * resuelve con el estado final ("installed" | "error"). Compartido por la API
 * (fire-and-forget) y por el orquestador de la suite (que espera el resultado).
 */
function startInstall(id) {
  const service = findService(id);
  if (!service) {
    const err = new Error(`Servicio desconocido: ${id}`);
    err.code = "NOT_FOUND";
    throw err;
  }

  const existing = jobs.get(id);
  if (existing?.status === "installing") return waitForJob(id);

  const job = {
    status: "installing",
    log: "",
    step: 0,
    totalSteps: service.steps?.length ?? 0,
  };
  jobs.set(id, job);
  events.emit("update", jobState(id));

  return runSteps(service, job)
    .catch((error) => {
      job.status = "error";
      appendLog(id, job, `\nerror inesperado: ${error?.message || error}\n`);
    })
    .then(() => job.status);
}

/** Lanza la instalacion de un servicio en segundo plano por pasos. */
export function installService(id) {
  const promise = startInstall(id);
  promise.catch(() => {});
  return jobState(id);
}

/** Igual que installService pero esperable: resuelve con el estado final. */
export function runServiceInstall(id) {
  return startInstall(id);
}
