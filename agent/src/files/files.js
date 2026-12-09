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

function forbidden(msg = "ruta fuera del ámbito permitido") {
  const err = new Error(msg);
  err.code = "FORBIDDEN";
  return err;
}

function isWithin(rootPath, candidatePath) {
  const rel = path.relative(rootPath, candidatePath);
  return !rel.startsWith("..") && !path.isAbsolute(rel);
}

function validateEntryName(name, label = "nombre inválido") {
  if (
    !name ||
    typeof name !== "string" ||
    name === "." ||
    name === ".." ||
    /[\\/\0]/.test(name)
  ) {
    const err = new Error(label);
    err.code = "BAD_REQUEST";
    throw err;
  }
}

/**
 * Resuelve una ruta garantizando también con `realpath`/`lstat` que ningún
 * enlace simbólico permite escapar fuera del root del NAS.
 * Si `mustExist` es false, valida el ancestro existente más cercano.
 */
export async function resolveSafeReal(relative = "", { mustExist = true } = {}) {
  const root = getRoot();
  const target = resolveSafe(relative);
  const realRoot = await fsp.realpath(root).catch(() => root);

  if (mustExist) {
    const lst = await fsp.lstat(target);
    if (lst.isSymbolicLink()) {
      throw forbidden("enlaces simbólicos no permitidos");
    }
    const realTarget = await fsp.realpath(target);
    if (!isWithin(realRoot, realTarget)) {
      throw forbidden();
    }
    return { abs: realTarget, realRoot };
  }

  // Para destinos nuevos (mkdir, upload, rename/move target): recorre hacia
  // arriba hasta el primer ancestro que exista y comprueba su realpath.
  let probe = target;
  while (true) {
    try {
      const lst = await fsp.lstat(probe);
      if (lst.isSymbolicLink()) {
        throw forbidden("enlaces simbólicos no permitidos");
      }
      const realProbe = await fsp.realpath(probe);
      if (!isWithin(realRoot, realProbe)) {
        throw forbidden();
      }
      break;
    } catch (err) {
      if (err?.code === "FORBIDDEN") throw err;
      if (err?.code !== "ENOENT") throw err;
      const parent = path.dirname(probe);
      if (parent === probe) throw forbidden();
      probe = parent;
    }
  }
  return { abs: target, realRoot };
}

export async function list(relative = "") {
  const { abs, realRoot } = await resolveSafeReal(relative, { mustExist: true });
  const entries = await fsp.readdir(abs, { withFileTypes: true });

  const items = (
    await Promise.all(
      entries.map(async (entry) => {
        if (entry.isSymbolicLink()) return null;
        const full = path.join(abs, entry.name);
        let size = 0;
        let mtime = null;
        try {
          const st = await fsp.lstat(full);
          size = st.size;
          mtime = st.mtimeMs;
        } catch {
          /* permisos, etc. */
        }
        return {
          name: entry.name,
          type: entry.isDirectory() ? "dir" : "file",
          size: entry.isDirectory() ? null : size,
          mtime,
        };
      }),
    )
  ).filter(Boolean);

  // Carpetas primero, luego por nombre.
  items.sort((a, b) => {
    if (a.type !== b.type) return a.type === "dir" ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return {
    root: realRoot,
    path: path.relative(realRoot, abs).split(path.sep).join("/"),
    items,
  };
}

export async function statFile(relative) {
  const { abs } = await resolveSafeReal(relative, { mustExist: true });
  const st = await fsp.stat(abs);
  return { abs, st };
}

export async function makeDir(relative, name) {
  validateEntryName(name, "nombre de carpeta inválido");
  const { abs } = await resolveSafeReal(path.join(relative || "", name), {
    mustExist: false,
  });
  await fsp.mkdir(abs, { recursive: true });
  return { ok: true };
}

export async function remove(relative) {
  const { abs, realRoot } = await resolveSafeReal(relative, { mustExist: true });
  if (abs === realRoot) {
    throw forbidden("no se puede borrar la raíz");
  }
  await fsp.rm(abs, { recursive: true, force: true });
  return { ok: true };
}

/** Devuelve un WriteStream para subir un archivo dentro de `relative` (carpeta). */
export function createUploadStream(relativeDir, filename) {
  validateEntryName(filename, "nombre de archivo inválido");
  const abs = resolveSafe(path.join(relativeDir || "", filename));
  return fs.createWriteStream(abs);
}

/**
 * Escribe un stream de subida en disco con backpressure, límite de tamaño y
 * fichero temporal `.part` que se renombra al finalizar (y se borra si falla o
 * el cliente aborta). No carga el archivo entero en RAM.
 */
export function saveUploadStream(
  relativeDir,
  filename,
  readable,
  { maxBytes = 4 * 1024 * 1024 * 1024 } = {},
) {
  let earlyAborted = Boolean(readable.aborted || readable.destroyed);
  let earlyError = null;
  const onEarlyAbort = () => {
    earlyAborted = true;
  };
  const onEarlyError = (err) => {
    earlyError = err;
  };
  readable.once("aborted", onEarlyAbort);
  readable.once("error", onEarlyError);

  return (async () => {
    try {
      validateEntryName(filename, "nombre de archivo inválido");
      const { abs: dirAbs } = await resolveSafeReal(relativeDir || "", {
        mustExist: true,
      });
      const dirStat = await fsp.stat(dirAbs);
      if (!dirStat.isDirectory()) {
        const err = new Error("destino no es una carpeta");
        err.code = "BAD_REQUEST";
        throw err;
      }

      if (earlyError) throw earlyError;
      if (earlyAborted || readable.aborted || readable.destroyed) {
        const err = new Error("subida cancelada por el cliente");
        err.code = "ABORTED";
        throw err;
      }

      const target = path.join(dirAbs, filename);
      // Si ya existe como symlink, no sobrescribimos a través del enlace.
      const existing = await fsp.lstat(target).catch(() => null);
      if (existing?.isSymbolicLink()) {
        throw forbidden("enlaces simbólicos no permitidos");
      }

      const part = path.join(
        dirAbs,
        `.${filename}.lazarus-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.part`,
      );

      const ws = fs.createWriteStream(part, { flags: "wx" });
      let bytes = 0;
      let aborted = false;

      const cleanup = () =>
        new Promise((res) => {
          const removePart = () => fsp.rm(part, { force: true }).catch(() => {}).finally(res);
          if (ws.closed || ws.destroyed) return removePart();
          ws.once("close", removePart);
          ws.destroy();
        });

      return await new Promise((resolve, reject) => {
        let settled = false;
        const detach = () => {
          readable.off("aborted", onEarlyAbort);
          readable.off("error", onEarlyError);
        };
        const fail = (err) => {
          if (settled) return;
          settled = true;
          aborted = true;
          detach();
          readable.unpipe(ws);
          cleanup().finally(() => reject(err));
        };

        readable.on("data", (chunk) => {
          if (aborted) return;
          bytes += chunk.length;
          if (bytes > maxBytes) {
            const err = new Error("archivo demasiado grande");
            err.code = "PAYLOAD_TOO_LARGE";
            fail(err);
          }
        });

        readable.on("aborted", () => {
          const err = new Error("subida cancelada por el cliente");
          err.code = "ABORTED";
          fail(err);
        });

        readable.on("error", (err) => fail(err));
        ws.on("error", (err) => fail(err));

        ws.on("finish", async () => {
          if (settled || aborted) return;
          detach();
          try {
            await fsp.rename(part, target);
            settled = true;
            resolve({ ok: true, bytes });
          } catch (err) {
            fail(err);
          }
        });

        readable.pipe(ws);
      });
    } catch (err) {
      readable.off("aborted", onEarlyAbort);
      readable.off("error", onEarlyError);
      throw err;
    }
  })();
}

export async function rename(relative, newName) {
  validateEntryName(newName, "nombre inválido");
  const { abs, realRoot } = await resolveSafeReal(relative, { mustExist: true });
  if (abs === realRoot) {
    throw forbidden("no se puede renombrar la raíz");
  }
  const target = path.join(path.dirname(abs), newName);
  const existing = await fsp.lstat(target).catch(() => null);
  if (existing?.isSymbolicLink()) {
    throw forbidden("enlaces simbólicos no permitidos");
  }
  await fsp.rename(abs, target);
  return { ok: true };
}

export async function move(from, toDir) {
  const { abs: absFrom, realRoot } = await resolveSafeReal(from, {
    mustExist: true,
  });
  if (absFrom === realRoot) {
    throw forbidden("no se puede mover la raíz");
  }
  const { abs: absToDir } = await resolveSafeReal(toDir || "", {
    mustExist: true,
  });
  const stat = await fsp.stat(absToDir).catch(() => null);
  if (!stat || !stat.isDirectory()) {
    const err = new Error("destino no es una carpeta");
    err.code = "BAD_REQUEST";
    throw err;
  }
  const target = path.join(absToDir, path.basename(absFrom));
  const existing = await fsp.lstat(target).catch(() => null);
  if (existing?.isSymbolicLink()) {
    throw forbidden("enlaces simbólicos no permitidos");
  }
  await fsp.rename(absFrom, target);
  return { ok: true };
}
