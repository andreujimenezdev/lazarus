import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import exifr from "exifr";
import Jimp from "jimp";
import { resolveSafeReal, getRoot } from "./files.js";
import { getSettings } from "../settings/store.js";

/**
 * Galería de fotos (estilo Immich) sobre el NAS. Dos piezas:
 *
 *  1. listGallery(): recorre recursivamente una carpeta del NAS y devuelve las
 *     imágenes ordenadas por fecha (más recientes primero), para pintar una
 *     cuadrícula agrupada por día.
 *
 *  2. getThumbnail(): genera miniaturas baratas. En dispositivos viejos no se
 *     puede servir la foto completa (varios MB) en cada celda, así que:
 *       - JPEG: se intenta extraer la miniatura EXIF embebida (coste casi nulo,
 *         la traen casi todas las fotos de cámara).
 *       - Si no hay (o es pequeña) o no es JPEG: se redimensiona con jimp, pero
 *         SERIALIZADO (una a la vez) para no saturar CPU/RAM de un móvil antiguo.
 *     El resultado se cachea en disco; las siguientes cargas son instantáneas.
 */

const IMAGE_EXT = new Set([
  "jpg",
  "jpeg",
  "png",
  "gif",
  "webp",
  "bmp",
  "heic",
  "heif",
  "avif",
]);

// Carpetas que nunca aportan fotos del usuario (cachés, papeleras, la propia
// caché de Lazarus). Saltarlas acelera el escaneo y evita basura en la galería.
const SKIP_DIRS = new Set([
  ".thumbnails",
  ".trash",
  ".trashed",
  "cache",
  ".cache",
  "$RECYCLE.BIN",
  ".lazarus-cache",
]);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = path.resolve(__dirname, "../../.lazarus-cache/thumbs");
const CACHE_CAP_BYTES = 100 * 1024 * 1024; // 100 MB de miniaturas como mucho.
const GATHER_CAP = 20000; // tope duro de imágenes a recolectar (seguridad).
const DEFAULT_LIMIT = 120;
const INDEX_TTL_MS = 60 * 1000;

// Caché ligera del escaneo de carpetas para que paginar o reabrir Fotos sea
// instantáneo sin recorrer el disco completo en cada petición.
let indexCache = null;

export function invalidateGalleryCache() {
  indexCache = null;
}

function isImage(name) {
  const ext = name.split(".").pop()?.toLowerCase() || "";
  return IMAGE_EXT.has(ext);
}

/** Normaliza una ruta relativa: barras "/", sin barras sobrantes ni "\". */
function normalizeRel(p) {
  if (!p) return "";
  return String(p)
    .replace(/\\/g, "/")
    .replace(/^\/+|\/+$/g, "");
}

/** Carpetas a escanear según los ajustes (con respaldo a DCIM). */
export function getGalleryConfig() {
  const g = getSettings().gallery || {};
  const folders = [
    ...new Set((g.folders && g.folders.length ? g.folders : ["DCIM"]).map(normalizeRel)),
  ];
  const exclude = [...new Set((g.exclude || []).map(normalizeRel).filter(Boolean))];
  return { folders, exclude };
}

/**
 * Lista las imágenes de una o varias carpetas del NAS (recursivamente),
 * ordenadas por fecha de modificación descendente, con caché en memoria y
 * paginación (`offset`, `limit`).
 */
export async function listGallery({
  folders,
  exclude,
  limit,
  offset = 0,
  refresh = false,
} = {}) {
  const cfg = getGalleryConfig();
  const roots = [
    ...new Set((folders && folders.length ? folders.map(normalizeRel) : cfg.folders)),
  ];
  const excludes = exclude ? exclude.map(normalizeRel).filter(Boolean) : cfg.exclude;
  const root = getRoot();
  const max = Math.max(1, Math.min(GATHER_CAP, Number(limit) || DEFAULT_LIMIT));
  const start = Math.max(0, Math.floor(Number(offset) || 0));
  const cacheKey = JSON.stringify({ root, roots, excludes });

  let found;
  const now = Date.now();
  if (
    !refresh &&
    indexCache &&
    indexCache.key === cacheKey &&
    now - indexCache.at < INDEX_TTL_MS
  ) {
    found = indexCache.found;
  } else {
    const isExcluded = (rel) => {
      const r = normalizeRel(rel);
      return excludes.some((ex) => r === ex || r.startsWith(`${ex}/`));
    };

    const seen = new Set(); // evita duplicados si dos carpetas se solapan
    found = [];

    async function walk(dir) {
      if (found.length >= GATHER_CAP) return;
      const relDir = normalizeRel(path.relative(root, dir));
      if (relDir && isExcluded(relDir)) return;
      let entries;
      try {
        entries = await fsp.readdir(dir, { withFileTypes: true });
      } catch {
        return; // permisos, enlaces rotos, etc.
      }
      for (const entry of entries) {
        if (found.length >= GATHER_CAP) return;
        const name = entry.name;
        if (name.startsWith(".")) continue; // ocultos
        if (entry.isSymbolicLink()) continue; // no seguimos enlaces (seguridad)
        const full = path.join(dir, name);
        if (entry.isDirectory()) {
          if (SKIP_DIRS.has(name.toLowerCase())) continue;
          await walk(full);
        } else if (entry.isFile() && isImage(name)) {
          const rel = path.relative(root, full).split(path.sep).join("/");
          if (seen.has(rel)) continue;
          let st;
          try {
            st = await fsp.stat(full);
          } catch {
            continue;
          }
          seen.add(rel);
          found.push({ path: rel, name, size: st.size, mtime: st.mtimeMs });
        }
      }
    }

    for (const r of roots) {
      let base;
      try {
        ({ abs: base } = await resolveSafeReal(r, { mustExist: true })); // confina al root del NAS
      } catch {
        continue;
      }
      try {
        const st = await fsp.stat(base);
        if (!st.isDirectory()) continue;
      } catch {
        continue; // carpeta inexistente: la ignoramos sin romper
      }
      await walk(base);
    }

    found.sort((a, b) => b.mtime - a.mtime);
    indexCache = { key: cacheKey, at: now, found };
  }

  const items = found.slice(start, start + max);
  return {
    root,
    folders: roots,
    exclude: excludes,
    offset: start,
    limit: max,
    count: items.length,
    total: found.length,
    hasMore: start + items.length < found.length,
    truncated: start + items.length < found.length,
    items,
  };
}

// --- Miniaturas -------------------------------------------------------------

// Cadena de promesas para serializar la generación pesada (jimp): una a la vez.
let jimpChain = Promise.resolve();
function serializeJimp(task) {
  const run = jimpChain.then(task, task);
  jimpChain = run.then(
    () => {},
    () => {},
  );
  return run;
}

function cacheKeyFor(relative, mtime, size, width) {
  return crypto
    .createHash("sha1")
    .update(`${relative}|${mtime}|${size}|${width}`)
    .digest("hex");
}

/**
 * Lee el ancho de un JPEG a partir de su cabecera (marcador SOF), sin decodificar
 * la imagen. Sirve para descartar miniaturas EXIF demasiado pequeñas.
 */
function jpegWidth(buf) {
  if (!buf || buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return 0;
  let i = 2;
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) {
      i += 1;
      continue;
    }
    const marker = buf[i + 1];
    // Marcadores SOF (inicio de frame) que contienen las dimensiones.
    const isSof =
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc;
    if (isSof) {
      return buf.readUInt16BE(i + 7);
    }
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    const len = buf.readUInt16BE(i + 2);
    if (len < 2) return 0;
    i += 2 + len;
  }
  return 0;
}

let writesSincePrune = 0;
async function maybePruneCache() {
  if (++writesSincePrune < 40) return;
  writesSincePrune = 0;
  try {
    const files = await fsp.readdir(CACHE_DIR);
    const stats = [];
    let total = 0;
    for (const f of files) {
      const fp = path.join(CACHE_DIR, f);
      const st = await fsp.stat(fp).catch(() => null);
      if (st && st.isFile()) {
        stats.push({ fp, size: st.size, mtime: st.mtimeMs });
        total += st.size;
      }
    }
    if (total <= CACHE_CAP_BYTES) return;
    stats.sort((a, b) => a.mtime - b.mtime); // más antiguas primero
    for (const s of stats) {
      if (total <= CACHE_CAP_BYTES) break;
      await fsp.rm(s.fp, { force: true }).catch(() => {});
      total -= s.size;
    }
  } catch {
    /* la caché es best-effort */
  }
}

/**
 * Devuelve la ruta absoluta de una miniatura JPEG (creándola y cacheándola si
 * hace falta). El llamante la sirve con res.sendFile().
 */
export async function getThumbnail({ path: relative, width = 320 }) {
  const { abs } = await resolveSafeReal(relative, { mustExist: true });
  const st = await fsp.stat(abs);
  if (st.isDirectory()) {
    const err = new Error("es un directorio");
    err.code = "BAD_REQUEST";
    throw err;
  }
  const w = Math.max(64, Math.min(1024, Math.round(Number(width) || 320)));
  await fsp.mkdir(CACHE_DIR, { recursive: true });
  const key = cacheKeyFor(relative, Math.round(st.mtimeMs), st.size, w);
  const cacheFile = path.join(CACHE_DIR, `${key}.jpg`);

  try {
    await fsp.access(cacheFile);
    return cacheFile; // ya cacheada
  } catch {
    /* miss: hay que generarla */
  }

  const ext = relative.split(".").pop()?.toLowerCase() || "";

  // Vía rápida: miniatura EXIF embebida (sin decodificar la foto completa).
  if (ext === "jpg" || ext === "jpeg") {
    try {
      const embedded = await exifr.thumbnail(abs);
      if (embedded && embedded.length > 0) {
        const buf = Buffer.from(embedded);
        if (jpegWidth(buf) >= w * 0.8) {
          await fsp.writeFile(cacheFile, buf);
          maybePruneCache();
          return cacheFile;
        }
      }
    } catch {
      /* sin EXIF útil: caemos a jimp */
    }
  }

  // Vía lenta: redimensionar con jimp, serializado para no saturar el equipo.
  await serializeJimp(async () => {
    const image = await Jimp.read(abs);
    image.scaleToFit(w, w);
    image.quality(72);
    await image.writeAsync(cacheFile);
  });
  maybePruneCache();
  return cacheFile;
}
