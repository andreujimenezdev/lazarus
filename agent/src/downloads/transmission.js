import path from "node:path";
import { getSettings } from "../settings/store.js";
import {
  relativeFromRoot,
  ensureMediaDir,
  ensureMediaSubdir,
} from "../files/files.js";

/**
 * Cliente mínimo de Transmission por su RPC (JSON sobre HTTP).
 * Maneja el handshake del header X-Transmission-Session-Id (respuesta 409) y
 * traduce los torrents al formato que consume el panel de Lazarus.
 *
 * Docs del protocolo: transmission/extras/rpc-spec.txt
 */

let sessionId = null;

const STATUS = {
  0: "stopped",
  1: "check-wait",
  2: "checking",
  3: "download-wait",
  4: "downloading",
  5: "seed-wait",
  6: "seeding",
};

function authHeader() {
  const { user, pass } = getSettings().transmission;
  if (!user) return {};
  const token = Buffer.from(`${user}:${pass ?? ""}`).toString("base64");
  return { Authorization: `Basic ${token}` };
}

async function rpc(method, args = {}) {
  const body = JSON.stringify({ method, arguments: args });

  const doFetch = () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    return fetch(getSettings().transmission.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(sessionId ? { "X-Transmission-Session-Id": sessionId } : {}),
        ...authHeader(),
      },
      body,
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
  };

  let res = await doFetch();

  // El primer 409 nos entrega el session-id; reintentamos una vez.
  if (res.status === 409) {
    sessionId = res.headers.get("X-Transmission-Session-Id");
    res = await doFetch();
  }

  if (!res.ok) {
    throw new Error(`transmission rpc ${res.status}`);
  }
  const json = await res.json();
  if (json.result !== "success") {
    throw new Error(`transmission: ${json.result}`);
  }
  return json.arguments;
}

const FIELDS = [
  "id",
  "name",
  "percentDone",
  "status",
  "rateDownload",
  "rateUpload",
  "totalSize",
  "eta",
  "errorString",
  "peersConnected",
  "downloadDir",
];

function mapTorrent(t) {
  // Ruta del contenido descargado relativa a la raíz del NAS (o null si cae
  // fuera de ella): permite "abrir en Archivos" desde el panel de descargas.
  const filesPath =
    t.downloadDir && t.name
      ? relativeFromRoot(path.join(t.downloadDir, t.name))
      : null;

  return {
    id: t.id,
    name: t.name,
    percent: Math.round((t.percentDone || 0) * 100),
    status: STATUS[t.status] ?? "unknown",
    rateDownload: t.rateDownload || 0,
    rateUpload: t.rateUpload || 0,
    totalSize: t.totalSize || 0,
    eta: t.eta != null && t.eta >= 0 ? t.eta : null,
    peers: t.peersConnected || 0,
    error: t.errorString || null,
    filesPath,
  };
}

/** Lista los torrents actuales. Devuelve estado de disponibilidad del daemon. */
export async function listDownloads() {
  try {
    const { torrents } = await rpc("torrent-get", { fields: FIELDS });
    return { available: true, items: torrents.map(mapTorrent) };
  } catch (error) {
    return { available: false, items: [], error: error.message };
  }
}

// Heurística para separar series de películas a partir del nombre del torrent:
// patrones SxxExx, 1x03, "temporada", "season", "capítulo", "episodio" y el
// formato "Cap.101" / "Cap 101" muy habitual en releases en español.
const SERIES_RE =
  /(?:^|[^a-z])s\d{1,2}\s?e\d{1,2}(?:[^a-z]|$)|\b\d{1,2}x\d{2}\b|temporada|\bseason\b|cap[ií]tulo|episodi|\bcap\.?\s?\d{1,3}\b/i;

export function classifyMedia(name) {
  return name && SERIES_RE.test(name) ? "Series" : "Películas";
}

/**
 * Extrae el nombre de la serie a partir del nombre del torrent, para agrupar
 * todos sus episodios en una sola carpeta (Media/Series/<nombre>).
 *
 * Estrategia: quita los corchetes (calidad, "[Cap.101]", idioma…) y recorta a
 * partir de patrones de episodio sin corchetes (S01E02, 1x03, "Cap.101",
 * "temporada 2"). Lo que queda es el nombre de la serie. Sanitiza caracteres
 * no válidos para sistema de ficheros.
 *
 *   "33 Dias [HDTV 720p][Cap.101]"      -> "33 Dias"
 *   "Margo necesita dinero [Cap.102]"   -> "Margo necesita dinero"
 *   "Show.Name.S01E02.1080p.WEB"        -> "Show Name"
 *   "Una Serie 1x03 Espanol"            -> "Una Serie"
 */
export function seriesShowName(name) {
  if (!name) return null;
  let s = String(name);
  // 1) Quitar bloques entre corchetes (calidad, Cap.xxx, idioma, etc.).
  s = s.replace(/\[[^\]]*\]/g, " ");
  // 2) Recortar a partir de marcadores de episodio sin corchetes.
  s = s.replace(/[\.\s_\-]*s\d{1,2}\s?e\d{1,2}.*$/i, " ");
  s = s.replace(/[\.\s_\-]*\d{1,2}x\d{2}.*$/i, " ");
  s = s.replace(/[\.\s_\-]*cap\.?\s?\d{1,3}.*$/i, " ");
  s = s.replace(/[\.\s_\-]*temporada\b.*$/i, " ");
  s = s.replace(/[\.\s_\-]*\bseason\b.*$/i, " ");
  // 3) Separadores comunes a espacios y limpieza.
  s = s.replace(/[._]+/g, " ").replace(/\s+/g, " ").trim();
  // 4) Sanitizar caracteres no válidos para carpetas.
  s = s.replace(/[\\/:*?"<>|]/g, "").trim();
  return s || null;
}

/** Nombre legible de un magnet (parámetro dn), o null. */
export function magnetName(magnet) {
  try {
    const query = magnet.slice(magnet.indexOf("?") + 1);
    return new URLSearchParams(query).get("dn");
  } catch {
    return null;
  }
}

/**
 * Extrae el campo bencode info.name de un .torrent (Buffer) sin dependencias.
 * Busca la clave "4:name" => "<len>:<bytes>" y devuelve su valor UTF-8.
 */
export function torrentName(buf) {
  const marker = Buffer.from("4:name");
  let idx = buf.indexOf(marker);
  while (idx >= 0) {
    let p = idx + marker.length;
    let len = 0;
    let hasDigits = false;
    while (p < buf.length && buf[p] >= 0x30 && buf[p] <= 0x39) {
      len = len * 10 + (buf[p] - 0x30);
      p += 1;
      hasDigits = true;
    }
    if (hasDigits && buf[p] === 0x3a /* ':' */) {
      return buf.slice(p + 1, p + 1 + len).toString("utf8");
    }
    idx = buf.indexOf(marker, idx + 1);
  }
  return null;
}

// Elige la subcarpeta de Media (Películas/Series) según el nombre y la crea.
// Si la organización está desactivada o algo falla, cae en la raíz de Media.
// Con groupSeries activo, las series se agrupan en Media/Series/<nombre serie>.
async function targetDir(name) {
  const settings = getSettings();
  if (settings.organizeMedia === false) {
    return safeMediaDir();
  }
  try {
    const kind = classifyMedia(name);
    if (kind === "Series" && settings.groupSeries !== false) {
      const show = seriesShowName(name);
      if (show) return await ensureMediaSubdir(`Series/${show}`);
    }
    return await ensureMediaSubdir(kind);
  } catch {
    return safeMediaDir();
  }
}

async function safeMediaDir() {
  try {
    return await ensureMediaDir();
  } catch {
    return null;
  }
}

// Aplica el destino de descarga calculado; si es null, deja el de Transmission.
function applyDownloadDir(args, dir) {
  if (dir) args["download-dir"] = dir;
  return args;
}

function mapAddResult(result) {
  const added = result["torrent-added"] || result["torrent-duplicate"];
  return {
    id: added?.id ?? null,
    name: added?.name ?? null,
    duplicate: Boolean(result["torrent-duplicate"]),
  };
}

/** Añade un torrent por enlace magnet (o URL .torrent). */
export async function addMagnet(magnet) {
  if (!magnet || typeof magnet !== "string") {
    const err = new Error("magnet requerido");
    err.code = "BAD_REQUEST";
    throw err;
  }
  const dir = await targetDir(magnetName(magnet));
  const args = applyDownloadDir({ filename: magnet }, dir);
  return mapAddResult(await rpc("torrent-add", args));
}

/**
 * Añade un torrent a partir del contenido de un archivo .torrent.
 * Acepta un Buffer (binario crudo) o una cadena base64 del metainfo.
 */
export async function addTorrentFile(data) {
  let metainfo;
  if (Buffer.isBuffer(data)) {
    metainfo = data.toString("base64");
  } else if (typeof data === "string" && data.length > 0) {
    // Admite tanto base64 puro como data URLs (data:...;base64,XXXX).
    const comma = data.indexOf(",");
    metainfo = data.startsWith("data:") && comma >= 0 ? data.slice(comma + 1) : data;
  }
  if (!metainfo) {
    const err = new Error("archivo .torrent requerido");
    err.code = "BAD_REQUEST";
    throw err;
  }
  const name = Buffer.isBuffer(data) ? torrentName(data) : null;
  const dir = await targetDir(name);
  const args = applyDownloadDir({ metainfo }, dir);
  return mapAddResult(await rpc("torrent-add", args));
}

/** Acciones sobre un torrent: start | stop | remove | remove-data. */
export async function controlDownload(id, action) {
  const numericId = Number(id);
  switch (action) {
    case "start":
      return rpc("torrent-start", { ids: [numericId] });
    case "stop":
      return rpc("torrent-stop", { ids: [numericId] });
    case "remove":
      return rpc("torrent-remove", { ids: [numericId] });
    case "remove-data":
      return rpc("torrent-remove", {
        ids: [numericId],
        "delete-local-data": true,
      });
    default: {
      const err = new Error(`accion desconocida: ${action}`);
      err.code = "BAD_REQUEST";
      throw err;
    }
  }
}
