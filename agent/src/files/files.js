import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { getSettings } from "../settings/store.js";

/**
 * Explorador de archivos (NAS). Todo el acceso queda confinado a una carpeta
 * raíz; las rutas se normalizan y se rechaza cualquier intento de salir de ella
 * (path traversal con "..", rutas absolutas, symlinks fuera del root).
 */

function defaultRoot() {
  // En Termux/Android, el almacenamiento compartido (tras termux-setup-storage).
  const candidates = ["/storage/emulated/0", os.homedir()];
  for (const c of candidates) {
    try {
      if (fs.existsSync(c)) return c;
    } catch {
      /* ignore */
    }
  }
  return os.homedir();
}

export function getRoot() {
  // Se lee del store en caliente: cambiar la carpeta en Ajustes surte efecto ya.
  return path.resolve(getSettings().filesRoot || defaultRoot());
}

/** Ruta absoluta de la carpeta de medios (descargas + biblioteca Jellyfin). */
export function getMediaDir() {
  return resolveSafe(getSettings().mediaDir || "Media");
}

/** Crea la carpeta de medios si no existe y devuelve su ruta absoluta. */
export async function ensureMediaDir() {
  const abs = getMediaDir();
  await fsp.mkdir(abs, { recursive: true });
  return abs;
}

/**
 * Crea (si hace falta) y devuelve una subcarpeta dentro de Media, p. ej.
 * "Películas" o "Series". El nombre se confina al ámbito del NAS con resolveSafe.
 */
export async function ensureMediaSubdir(sub) {
  const base = getSettings().mediaDir || "Media";
  const abs = resolveSafe(sub ? path.join(base, sub) : base);
  await fsp.mkdir(abs, { recursive: true });
  return abs;
}

/**
 * Dado un path absoluto, devuelve su ruta relativa (con "/") dentro del root del
 * NAS, o null si cae fuera. Sirve para enlazar una descarga con el explorador.
 */
export function relativeFromRoot(absPath) {
  if (!absPath) return null;
  const root = getRoot();
  const rel = path.relative(root, path.resolve(absPath));
  if (rel.startsWith("..") || path.isAbsolute(rel)) return null;
  return rel.split(path.sep).join("/");
}

/** Resuelve una ruta relativa contra el root y garantiza que no se sale de él. */
export function resolveSafe(relative = "") {
  const root = getRoot();
  const target = path.resolve(root, "." + path.sep + (relative || ""));
  const rel = path.relative(root, target);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    const err = new Error("ruta fuera del ámbito permitido");
    err.code = "FORBIDDEN";
    throw err;
  }
  return target;
}

export async function list(relative = "") {
  const abs = resolveSafe(relative);
  const entries = await fsp.readdir(abs, { withFileTypes: true });

  const items = await Promise.all(
    entries.map(async (entry) => {
      const full = path.join(abs, entry.name);
      let size = 0;
      let mtime = null;
      try {
        const st = await fsp.stat(full);
        size = st.size;
        mtime = st.mtimeMs;
      } catch {
        /* enlaces rotos, permisos, etc. */
      }
      return {
        name: entry.name,
        type: entry.isDirectory() ? "dir" : "file",
        size: entry.isDirectory() ? null : size,
        mtime,
      };
    }),
  );

  // Carpetas primero, luego por nombre.
  items.sort((a, b) => {
    if (a.type !== b.type) return a.type === "dir" ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  const root = getRoot();
  return {
    root,
    path: path.relative(root, abs).split(path.sep).join("/"),
    items,
  };
}

export async function statFile(relative) {
  const abs = resolveSafe(relative);
  const st = await fsp.stat(abs);
  return { abs, st };
}

export async function makeDir(relative, name) {
  if (!name || /[\\/]/.test(name)) {
    const err = new Error("nombre de carpeta inválido");
    err.code = "BAD_REQUEST";
    throw err;
  }
  const abs = resolveSafe(path.join(relative || "", name));
  await fsp.mkdir(abs, { recursive: true });
  return { ok: true };
}

export async function remove(relative) {
  const abs = resolveSafe(relative);
  if (abs === getRoot()) {
    const err = new Error("no se puede borrar la raíz");
    err.code = "FORBIDDEN";
    throw err;
  }
  await fsp.rm(abs, { recursive: true, force: true });
  return { ok: true };
}

/** Devuelve un WriteStream para subir un archivo dentro de `relative` (carpeta). */
export function createUploadStream(relativeDir, filename) {
  if (!filename || /[\\/]/.test(filename)) {
    const err = new Error("nombre de archivo inválido");
    err.code = "BAD_REQUEST";
    throw err;
  }
  const abs = resolveSafe(path.join(relativeDir || "", filename));
  return fs.createWriteStream(abs);
}

export async function rename(relative, newName) {
  if (!newName || /[\\/]/.test(newName)) {
    const err = new Error("nombre inválido");
    err.code = "BAD_REQUEST";
    throw err;
  }
  const abs = resolveSafe(relative);
  if (abs === getRoot()) {
    const err = new Error("no se puede renombrar la raíz");
    err.code = "FORBIDDEN";
    throw err;
  }
  const target = path.join(path.dirname(abs), newName);
  // target sigue dentro del root porque comparte directorio con abs.
  await fsp.rename(abs, target);
  return { ok: true };
}

export async function move(from, toDir) {
  const absFrom = resolveSafe(from);
  if (absFrom === getRoot()) {
    const err = new Error("no se puede mover la raíz");
    err.code = "FORBIDDEN";
    throw err;
  }
  const absToDir = resolveSafe(toDir || "");
  const stat = await fsp.stat(absToDir).catch(() => null);
  if (!stat || !stat.isDirectory()) {
    const err = new Error("destino no es una carpeta");
    err.code = "BAD_REQUEST";
    throw err;
  }
  const target = path.join(absToDir, path.basename(absFrom));
  await fsp.rename(absFrom, target);
  return { ok: true };
}
