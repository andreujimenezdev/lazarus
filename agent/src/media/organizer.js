import fsp from "node:fs/promises";
import path from "node:path";
import { getMediaDir } from "../files/files.js";

/**
 * Organizador de biblioteca para Jellyfin. Convierte los nombres "scene" de las
 * descargas (típicos de sitios españoles: `[Cap.101]`, carpetas por episodio,
 * archivos `.url` de propaganda) a la convención que Jellyfin entiende:
 *
 *   Series/<Serie>/Season 01/<Serie> S01E01.mkv
 *   Películas/<Título> (Año)/<Título> (Año).mkv
 *
 * Funciona en dos fases: primero se calcula un plan (dry-run) que la UI muestra
 * para que el usuario lo revise, y solo si confirma se aplica. Nunca borra
 * vídeo: solo mueve/renombra, elimina basura conocida (.url) y poda carpetas
 * vacías. Las descargas incompletas (.part) se dejan intactas.
 */

const VIDEO_EXTS = new Set([
  ".mkv",
  ".avi",
  ".mp4",
  ".m4v",
  ".mov",
  ".ts",
  ".wmv",
  ".flv",
  ".mpg",
  ".mpeg",
]);
const SUB_EXTS = new Set([".srt", ".sub", ".ass", ".ssa", ".vtt"]);
// Basura segura de eliminar: enlaces de propaganda que acompañan a las descargas.
const JUNK_EXTS = new Set([".url"]);

const SERIES_DIRS = ["series", "tv", "shows", "temporadas"];
const MOVIE_DIRS = ["películas", "peliculas", "movies", "pelis", "cine"];

function pad2(n) {
  return String(n).padStart(2, "0");
}

/** Extrae temporada/episodio de un nombre. Soporta SxxEyy, NxNN y [Cap.NNN]. */
export function parseEpisode(name) {
  let m = name.match(/[Ss](\d{1,2})[ ._-]?[Ee](\d{1,3})/);
  if (m) return { season: Number(m[1]), episode: Number(m[2]) };

  m = name.match(/\b(\d{1,2})x(\d{1,3})\b/i);
  if (m) return { season: Number(m[1]), episode: Number(m[2]) };

  // Convención española: "Cap.101" = Temporada 1, Episodio 01. Los dos últimos
  // dígitos son el episodio; el resto (si hay) es la temporada.
  m = name.match(/cap(?:[ií]tulo)?\.?\s*(\d{2,4})/i);
  if (m) {
    const d = m[1];
    if (d.length <= 2) return { season: 1, episode: Number(d) };
    return { season: Number(d.slice(0, -2)), episode: Number(d.slice(-2)) };
  }
  return null;
}

/** Limpia el nombre de una serie: quita [tags], "- Temporada N" y paréntesis no-año. */
export function cleanSeriesName(folder) {
  let s = folder.replace(/\[[^\]]*\]/g, " ");
  s = s.replace(/\(([^)]*)\)/g, (all, inner) =>
    /(19|20)\d{2}/.test(inner) ? all : " ",
  );
  s = s.replace(/-?\s*temporada\s*\d+/gi, " ");
  s = s.replace(/[._]+/g, " ");
  s = s.replace(/\s+/g, " ").trim();
  return s || folder;
}

/** Deriva "Título" y "Año" del nombre de una carpeta de película. */
export function movieNameYear(folder) {
  const noTags = folder.replace(/\[[^\]]*\]/g, " ");
  const ym = noTags.match(/(19|20)\d{2}/);
  const year = ym ? ym[0] : null;
  let title = ym ? noTags.slice(0, ym.index) : noTags;
  title = title.replace(/\([^)]*\)/g, " ");
  // Limpia paréntesis/corchetes huérfanos (p. ej. el "(" que abre el año).
  title = title.replace(/[()[\]]/g, " ");
  title = title.replace(/[._]+/g, " ");
  title = title.replace(/\s+/g, " ").trim();
  return { title: title || cleanSeriesName(folder), year };
}

function isVideo(name) {
  return VIDEO_EXTS.has(path.extname(name).toLowerCase());
}
function isSub(name) {
  return SUB_EXTS.has(path.extname(name).toLowerCase());
}
function isJunk(name) {
  return JUNK_EXTS.has(path.extname(name).toLowerCase());
}
function isPart(name) {
  return name.toLowerCase().endsWith(".part");
}

async function readdirSafe(dir) {
  try {
    return await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

/** Lista recursiva de archivos (con tamaño) bajo `dir`. */
async function walkFiles(dir) {
  const out = [];
  const entries = await readdirSafe(dir);
  for (const e of entries) {
    if (e.isSymbolicLink()) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      out.push(...(await walkFiles(full)));
    } else {
      let size = 0;
      try {
        size = (await fsp.stat(full)).size;
      } catch {
        /* ignore */
      }
      out.push({ path: full, name: e.name, size });
    }
  }
  return out;
}

/** Localiza la subcarpeta de Series y la de Películas dentro de Media. */
async function findSections(mediaDir) {
  const entries = await readdirSafe(mediaDir);
  const dirs = entries.filter((e) => e.isDirectory());
  const find = (set) =>
    dirs.find((d) => set.includes(d.name.toLowerCase()))?.name ?? null;
  return {
    seriesDir: find(SERIES_DIRS),
    moviesDir: find(MOVIE_DIRS),
  };
}

function planSeries(mediaDir, seriesDirName, actions, warnings) {
  return (async () => {
    const base = path.join(mediaDir, seriesDirName);
    const tops = (await readdirSafe(base)).filter((e) => e.isDirectory());
    const usedDest = new Set();

    for (const top of tops) {
      const topAbs = path.join(base, top.name);
      const clean = cleanSeriesName(top.name);
      const files = await walkFiles(topAbs);

      for (const f of files) {
        if (isPart(f.name)) continue; // descarga incompleta: intocable
        if (isJunk(f.name)) {
          actions.push({ type: "delete", from: f.path });
          continue;
        }
        const video = isVideo(f.name);
        const sub = isSub(f.name);
        if (!video && !sub) continue;

        const parent = path.basename(path.dirname(f.path));
        const ep = parseEpisode(f.name) || parseEpisode(parent);
        if (!ep) {
          warnings.push(
            `No pude identificar el episodio de "${top.name}/${f.name}"`,
          );
          continue;
        }
        const ext = path.extname(f.name).toLowerCase();
        const seasonDir = path.join(topAbs, `Season ${pad2(ep.season)}`);
        const stem = `${clean} S${pad2(ep.season)}E${pad2(ep.episode)}`;
        let dest = path.join(seasonDir, `${stem}${ext}`);
        // Evita colisiones (mismo episodio en dos releases distintas).
        let n = 2;
        while (usedDest.has(dest)) {
          dest = path.join(seasonDir, `${stem} (${n})${ext}`);
          n += 1;
        }
        usedDest.add(dest);
        if (dest !== f.path) {
          actions.push({ type: "move", from: f.path, to: dest });
        }
      }
    }
  })();
}

function planMovies(mediaDir, moviesDirName, actions, warnings) {
  return (async () => {
    const base = path.join(mediaDir, moviesDirName);
    const tops = (await readdirSafe(base)).filter((e) => e.isDirectory());

    for (const top of tops) {
      const topAbs = path.join(base, top.name);
      const files = await walkFiles(topAbs);
      const videos = files
        .filter((f) => isVideo(f.name) && !isPart(f.name))
        .sort((a, b) => b.size - a.size);

      for (const f of files) {
        if (isJunk(f.name)) actions.push({ type: "delete", from: f.path });
      }
      if (videos.length === 0) continue;

      const { title, year } = movieNameYear(top.name);
      const folderName = year ? `${title} (${year})` : title;
      const main = videos[0];
      const ext = path.extname(main.name).toLowerCase();
      const destDir = path.join(base, folderName);
      const dest = path.join(destDir, `${folderName}${ext}`);
      if (dest !== main.path) {
        actions.push({ type: "move", from: main.path, to: dest });
      }
      if (videos.length > 1) {
        warnings.push(
          `"${top.name}" tiene ${videos.length} vídeos; solo se ordena el principal.`,
        );
      }
    }
  })();
}

/** Elimina, de abajo a arriba, las carpetas vacías bajo `base` (sin borrar `base`). */
async function pruneEmpty(base) {
  const entries = await readdirSafe(base);
  for (const e of entries) {
    if (e.isDirectory()) {
      const full = path.join(base, e.name);
      await pruneEmpty(full);
      const rest = await readdirSafe(full);
      if (rest.length === 0) {
        await fsp.rmdir(full).catch(() => {});
      }
    }
  }
}

/**
 * Calcula el plan y, si `apply` es true, lo ejecuta. Devuelve el plan con rutas
 * relativas a Media (legibles para la UI) y un resumen.
 */
export async function organizeLibrary({ apply = false } = {}) {
  const mediaDir = getMediaDir();
  const { seriesDir, moviesDir } = await findSections(mediaDir);

  const actions = [];
  const warnings = [];

  if (seriesDir) await planSeries(mediaDir, seriesDir, actions, warnings);
  if (moviesDir) await planMovies(mediaDir, moviesDir, actions, warnings);
  if (!seriesDir && !moviesDir) {
    warnings.push(
      "No encontré carpetas 'Series' ni 'Películas' dentro de Media.",
    );
  }

  const rel = (p) => path.relative(mediaDir, p).split(path.sep).join("/");
  const moves = actions.filter((a) => a.type === "move");
  const deletes = actions.filter((a) => a.type === "delete");

  let applied = false;
  if (apply && actions.length > 0) {
    for (const a of moves) {
      try {
        await fsp.mkdir(path.dirname(a.to), { recursive: true });
        await fsp.rename(a.from, a.to);
      } catch (err) {
        warnings.push(`No pude mover ${rel(a.from)}: ${err.message}`);
      }
    }
    for (const a of deletes) {
      await fsp.rm(a.from, { force: true }).catch(() => {});
    }
    if (seriesDir) await pruneEmpty(path.join(mediaDir, seriesDir));
    if (moviesDir) await pruneEmpty(path.join(mediaDir, moviesDir));
    applied = true;
  }

  return {
    applied,
    summary: {
      moves: moves.length,
      deletes: deletes.length,
      warnings: warnings.length,
    },
    moves: moves.map((a) => ({ from: rel(a.from), to: rel(a.to) })),
    deletes: deletes.map((a) => rel(a.from)),
    warnings,
  };
}
