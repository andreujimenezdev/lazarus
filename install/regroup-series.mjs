// Reagrupa los episodios sueltos de Series/ en subcarpetas por nombre de serie,
// usando la MISMA heurística que el agente (seriesShowName). Opera vía la API
// del agente (rutas confinadas al NAS, sin globs de shell).
// Uso: node install/regroup-series.mjs [http://localhost:8420]
import { seriesShowName } from "../agent/src/downloads/transmission.js";

const base = process.argv[2] || "http://localhost:8420";
const token = process.env.LAZARUS_TOKEN || "";
const headers = token ? { Authorization: `Bearer ${token}` } : {};

async function api(path, opts = {}) {
  const res = await fetch(base + path, {
    ...opts,
    headers: { ...headers, ...(opts.headers || {}) },
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(`${res.status} ${path}: ${body.error || ""}`);
  }
  return res.json();
}

const listed = await api(`/api/files?path=${encodeURIComponent("Media/Series")}`);
const dirs = (listed.items || []).filter((i) => i.type === "dir");

// show -> [carpetas de episodio]
const groups = new Map();
const already = [];
for (const d of dirs) {
  const show = seriesShowName(d.name);
  if (!show || show === d.name) {
    already.push(d.name);
    continue;
  }
  if (!groups.has(show)) groups.set(show, []);
  groups.get(show).push(d.name);
}

console.log("Carpetas ya agrupadas (sin tocar):", already);
console.log("Agrupaciones planificadas:");
for (const [show, eps] of groups) {
  console.log(`  ${show}/  <-  ${eps.length} capítulo(s)`);
}

for (const [show, eps] of groups) {
  const showRel = `Media/Series/${show}`;
  // Crea la carpeta de la serie si no existe (mkdir es idempotente en el fs).
  await api("/api/files/mkdir", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ path: "Media/Series", name: show }),
  }).catch((e) => {
    // Si ya existe, mkdir puede devolver error; lo toleramos.
    if (!/exists|ya existe/i.test(String(e.message))) {
      console.warn(`mkdir ${showRel}: ${e.message}`);
    }
  });
  for (const ep of eps) {
    await api("/api/files/move", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ from: `Media/Series/${ep}`, to: showRel }),
    });
    console.log(`  movido: ${ep} -> ${show}/`);
  }
}

console.log("\nEstado final de Media/Series/:");
const after = await api(`/api/files?path=${encodeURIComponent("Media/Series")}`);
for (const i of after.items || []) console.log(`  ${i.type === "dir" ? "📁" : "📄"} ${i.name}`);
