import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatBytes } from "../api/format.js";
import { useDialogs } from "./Dialog.jsx";
import { EmptyState, FilesSkeleton } from "./States.jsx";
import {
  IconUp,
  IconFolder,
  IconFile,
  IconFileImage,
  IconMedia,
  IconPencil,
  IconMoveTo,
  IconArrowDown,
  IconTrash,
  IconClose,
  IconHome,
} from "./icons.jsx";

function formatDate(ms) {
  if (!ms) return "—";
  const d = new Date(ms);
  return d.toLocaleString();
}

function parentPath(p) {
  if (!p) return "";
  const parts = p.split("/").filter(Boolean);
  parts.pop();
  return parts.join("/");
}

const EXT = {
  image: ["jpg", "jpeg", "png", "gif", "webp", "bmp", "svg", "avif"],
  video: ["mp4", "webm", "mkv", "mov", "m4v", "ogv"],
  audio: ["mp3", "wav", "ogg", "flac", "m4a", "aac", "opus"],
  text: ["txt", "md", "log", "json", "js", "ts", "css", "html", "xml", "yml", "yaml", "csv", "sh"],
};

function fileKind(name) {
  const ext = name.split(".").pop()?.toLowerCase() || "";
  for (const [kind, list] of Object.entries(EXT)) {
    if (list.includes(ext)) return kind;
  }
  return "other";
}

// Normaliza para buscar sin distinguir acentos ni mayúsculas ("pelicula" ~ "Película").
function normalize(s) {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

const SORT_STORE = "lazarus_nas_sort";
const SORT_KEYS = ["name", "date", "size"];

function readSort() {
  try {
    const [key, dir] = (localStorage.getItem(SORT_STORE) || "").split(":");
    if (SORT_KEYS.includes(key) && (dir === "asc" || dir === "desc")) {
      return { key, dir };
    }
  } catch {
    /* ignore */
  }
  return { key: "name", dir: "asc" };
}

/** Compara dos elementos según el criterio elegido. Carpetas siempre primero. */
function compareItems(a, b, key, dir) {
  if (a.type !== b.type) return a.type === "dir" ? -1 : 1;
  let r = 0;
  if (key === "date") r = (a.mtime || 0) - (b.mtime || 0);
  else if (key === "size") r = (a.size || 0) - (b.size || 0);
  if (r === 0) {
    r = a.name.localeCompare(b.name, undefined, {
      numeric: true,
      sensitivity: "base",
    });
  }
  return dir === "asc" ? r : -r;
}

export function FilesPanel({ token, target }) {
  const [path, setPath] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null);
  const [highlight, setHighlight] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [sort, setSort] = useState(readSort);
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState(() => new Set());
  const [thumbFail, setThumbFail] = useState(() => new Set());
  const { confirm, prompt, dialog } = useDialogs();
  const fileInputRef = useRef(null);
  const hlRef = useRef(null);
  const dragDepth = useRef(0);

  useEffect(() => {
    try {
      localStorage.setItem(SORT_STORE, `${sort.key}:${sort.dir}`);
    } catch {
      /* ignore */
    }
  }, [sort]);

  // Al pulsar el criterio activo se invierte el sentido; al cambiar de criterio
  // se usa un sentido por defecto sensato (nombre: A→Z; fecha/tamaño: mayor primero).
  function chooseSort(key) {
    setSort((cur) =>
      cur.key === key
        ? { key, dir: cur.dir === "asc" ? "desc" : "asc" }
        : { key, dir: key === "name" ? "asc" : "desc" },
    );
  }

  const items = useMemo(
    () =>
      [...(data?.items || [])].sort((a, b) =>
        compareItems(a, b, sort.key, sort.dir),
      ),
    [data, sort],
  );

  // Filtrado por nombre dentro de la carpeta actual (cliente, sin acentos).
  const visible = useMemo(() => {
    const q = normalize(filter).trim();
    return q ? items.filter((i) => normalize(i.name).includes(q)) : items;
  }, [items, filter]);

  const authFetch = useCallback(
    (url, opts = {}) =>
      fetch(url, {
        ...opts,
        headers: { Authorization: `Bearer ${token}`, ...(opts.headers || {}) },
      }),
    [token],
  );

  const load = useCallback(
    async (target) => {
      setLoading(true);
      setError("");
      setFilter("");
      setSelected(new Set());
      setThumbFail(new Set());
      try {
        const res = await authFetch(
          `/api/files?path=${encodeURIComponent(target)}`,
        );
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || `Error ${res.status}`);
        }
        const json = await res.json();
        setData(json);
        setPath(json.path);
      } catch (err) {
        setError(err.message || "No se pudo listar");
      } finally {
        setLoading(false);
      }
    },
    [authFetch],
  );

  useEffect(() => {
    load("");
  }, [load]);

  // Cuando llega un objetivo (p.ej. "abrir en Archivos" desde una descarga),
  // navega a su carpeta y resalta el elemento durante unos segundos.
  useEffect(() => {
    if (!target) return undefined;
    load(target.path);
    setHighlight(target.highlight || null);
    const t = setTimeout(() => setHighlight(null), 5000);
    return () => clearTimeout(t);
  }, [target?.nonce, load]);

  // Desplaza la fila resaltada a la vista una vez cargada la carpeta.
  useEffect(() => {
    if (highlight && hlRef.current) {
      hlRef.current.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [highlight, data]);

  // Cerrar la previsualización con Escape.
  useEffect(() => {
    if (!preview) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") setPreview(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [preview]);

  function fullPath(item) {
    return path ? `${path}/${item.name}` : item.name;
  }

  function downloadHref(item) {
    return `/api/files/download?path=${encodeURIComponent(fullPath(item))}&token=${encodeURIComponent(token)}`;
  }

  function rawHref(item) {
    return `/api/files/raw?path=${encodeURIComponent(fullPath(item))}&token=${encodeURIComponent(token)}`;
  }

  function thumbHref(item) {
    return `/api/files/thumb?path=${encodeURIComponent(fullPath(item))}&w=64&token=${encodeURIComponent(token)}`;
  }

  function toggleSelect(name) {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(name) ? next.delete(name) : next.add(name);
      return next;
    });
  }

  function clearSelection() {
    setSelected(new Set());
  }

  // Selecciona/deselecciona todos los elementos visibles (respeta el filtro).
  function toggleSelectAll() {
    setSelected((prev) => {
      const allSelected = visible.length > 0 && visible.every((i) => prev.has(i.name));
      return allSelected ? new Set() : new Set(visible.map((i) => i.name));
    });
  }

  // Borra en lote los seleccionados (uno a uno; los endpoints son por elemento).
  async function bulkDelete() {
    const names = [...selected];
    if (names.length === 0) return;
    const ok = await confirm({
      title: `Borrar ${names.length} elemento${names.length === 1 ? "" : "s"}`,
      message: `Se van a borrar ${names.length} elemento${names.length === 1 ? "" : "s"} de esta carpeta. Esta acción no se puede deshacer.`,
      confirmLabel: "Borrar",
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    setError("");
    try {
      for (const name of names) {
        const full = path ? `${path}/${name}` : name;
        const res = await authFetch(`/api/files?path=${encodeURIComponent(full)}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || `Error ${res.status} al borrar ${name}`);
        }
      }
      await load(path);
    } catch (err) {
      setError(err.message || "No se pudo borrar la selección");
      await load(path);
    } finally {
      setBusy(false);
    }
  }

  // Mueve en lote los seleccionados a una carpeta destino (se pide una sola vez).
  async function bulkMove() {
    const names = [...selected];
    if (names.length === 0) return;
    const to = await prompt({
      title: `Mover ${names.length} elemento${names.length === 1 ? "" : "s"}`,
      label: "Carpeta de destino (ruta relativa a la raíz; vacío = raíz)",
      initial: path,
      placeholder: "p. ej. Media/Series",
      confirmLabel: "Mover",
      allowEmpty: true,
    });
    if (to === null) return;
    setBusy(true);
    setError("");
    try {
      for (const name of names) {
        const from = path ? `${path}/${name}` : name;
        const res = await authFetch("/api/files/move", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ from, to }),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || `Error ${res.status} al mover ${name}`);
        }
      }
      await load(path);
    } catch (err) {
      setError(err.message || "No se pudo mover la selección");
      await load(path);
    } finally {
      setBusy(false);
    }
  }

  async function onMainClick(item) {
    if (item.type === "dir") {
      load(fullPath(item));
      return;
    }
    const kind = fileKind(item.name);
    if (kind === "other") return;
    const p = { name: item.name, kind, src: rawHref(item), text: null };
    if (kind === "text") {
      try {
        const res = await authFetch(rawHref(item));
        p.text = await res.text();
      } catch {
        p.text = "(no se pudo cargar el contenido)";
      }
    }
    setPreview(p);
  }

  async function handleRename(item) {
    const name = await prompt({
      title: "Renombrar",
      label: "Nuevo nombre",
      initial: item.name,
      confirmLabel: "Renombrar",
    });
    if (name === null || name === "" || name === item.name) return;
    setBusy(true);
    setError("");
    try {
      const res = await authFetch("/api/files/rename", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: fullPath(item), name }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Error ${res.status}`);
      }
      await load(path);
    } catch (err) {
      setError(err.message || "No se pudo renombrar");
    } finally {
      setBusy(false);
    }
  }

  async function handleMove(item) {
    const to = await prompt({
      title: `Mover «${item.name}»`,
      label: "Carpeta de destino (ruta relativa a la raíz; vacío = raíz)",
      initial: path,
      placeholder: "p. ej. Media/Peliculas",
      confirmLabel: "Mover",
      allowEmpty: true,
    });
    if (to === null) return;
    setBusy(true);
    setError("");
    try {
      const res = await authFetch("/api/files/move", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ from: fullPath(item), to }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Error ${res.status}`);
      }
      await load(path);
    } catch (err) {
      setError(err.message || "No se pudo mover");
    } finally {
      setBusy(false);
    }
  }

  async function handleMkdir() {
    const name = await prompt({
      title: "Nueva carpeta",
      label: "Nombre de la carpeta",
      placeholder: "p. ej. Nueva carpeta",
      confirmLabel: "Crear",
    });
    if (name === null || name === "") return;
    setBusy(true);
    setError("");
    try {
      const res = await authFetch("/api/files/mkdir", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path, name }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Error ${res.status}`);
      }
      await load(path);
    } catch (err) {
      setError(err.message || "No se pudo crear la carpeta");
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(item) {
    const full = path ? `${path}/${item.name}` : item.name;
    const ok = await confirm({
      title: `Borrar «${item.name}»`,
      message: "Esta acción no se puede deshacer.",
      confirmLabel: "Borrar",
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    setError("");
    try {
      const res = await authFetch(
        `/api/files?path=${encodeURIComponent(full)}`,
        { method: "DELETE" },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Error ${res.status}`);
      }
      await load(path);
    } catch (err) {
      setError(err.message || "No se pudo borrar");
    } finally {
      setBusy(false);
    }
  }

  async function uploadFiles(fileList) {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;
    setBusy(true);
    setError("");
    try {
      for (const file of files) {
        const res = await authFetch(
          `/api/files/upload?path=${encodeURIComponent(path)}&name=${encodeURIComponent(file.name)}`,
          { method: "POST", body: file },
        );
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || `Error ${res.status} al subir ${file.name}`);
        }
      }
      await load(path);
    } catch (err) {
      setError(err.message || "No se pudo subir");
    } finally {
      setBusy(false);
    }
  }

  async function handleUpload(e) {
    const files = e.target.files;
    await uploadFiles(files);
    e.target.value = "";
  }

  function handleDragEnter(e) {
    if (!e.dataTransfer?.types?.includes("Files")) return;
    e.preventDefault();
    dragDepth.current += 1;
    setDragging(true);
  }

  function handleDragOver(e) {
    if (!e.dataTransfer?.types?.includes("Files")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  }

  function handleDragLeave() {
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) setDragging(false);
  }

  function handleDrop(e) {
    if (!e.dataTransfer?.types?.includes("Files")) return;
    e.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    if (!busy) uploadFiles(e.dataTransfer.files);
  }

  const crumbs = path ? path.split("/").filter(Boolean) : [];

  return (
    <div
      className={`card files ${dragging ? "files--drag" : ""}`}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="files__bar">
        <div className="files__crumbs">
          <button
            className="crumb crumb--home"
            onClick={() => load("")}
            title="Raíz"
            aria-label="Raíz"
          >
            <IconHome size={16} />
          </button>
          {crumbs.map((c, i) => {
            const target = crumbs.slice(0, i + 1).join("/");
            return (
              <span key={target}>
                <span className="crumb-sep">/</span>
                <button className="crumb" onClick={() => load(target)}>
                  {c}
                </button>
              </span>
            );
          })}
        </div>
        <div className="files__actions">
          <button
            className="btn btn--ghost btn--sm"
            onClick={handleMkdir}
            disabled={busy}
          >
            Nueva carpeta
          </button>
          <button
            className="btn btn--sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={busy}
          >
            Subir
          </button>
          <input
            ref={fileInputRef}
            type="file"
            hidden
            multiple
            onChange={handleUpload}
          />
        </div>
      </div>

      <div className="files__sort">
        <span className="files__sort-label">Ordenar:</span>
        {[
          ["name", "Nombre"],
          ["date", "Fecha"],
          ["size", "Tamaño"],
        ].map(([k, label]) => (
          <button
            key={k}
            className={`chip chip--sm files__sort-btn ${sort.key === k ? "chip--ok" : ""}`}
            onClick={() => chooseSort(k)}
            type="button"
            aria-pressed={sort.key === k}
          >
            {label}
            {sort.key === k ? (sort.dir === "asc" ? " ↑" : " ↓") : ""}
          </button>
        ))}
        <div className="files__search">
          <input
            className="input input--sm"
            type="search"
            value={filter}
            placeholder="Filtrar en esta carpeta…"
            aria-label="Filtrar archivos en esta carpeta"
            onChange={(e) => setFilter(e.target.value)}
          />
          {filter && (
            <button
              className="icon-btn files__search-clear"
              onClick={() => setFilter("")}
              title="Limpiar filtro"
              aria-label="Limpiar filtro"
            >
              <IconClose size={14} />
            </button>
          )}
        </div>
      </div>

      {selected.size > 0 && (
        <div className="files__selbar">
          <span className="files__selcount">
            {selected.size} seleccionado{selected.size === 1 ? "" : "s"}
          </span>
          <div className="files__selactions">
            <button
              className="btn btn--ghost btn--sm"
              onClick={toggleSelectAll}
              disabled={busy}
            >
              {visible.length > 0 && visible.every((i) => selected.has(i.name))
                ? "Quitar todo"
                : "Seleccionar todo"}
            </button>
            <button className="btn btn--ghost btn--sm" onClick={bulkMove} disabled={busy}>
              Mover
            </button>
            <button
              className="btn btn--ghost btn--sm icon-btn--danger"
              onClick={bulkDelete}
              disabled={busy}
            >
              Borrar
            </button>
            <button
              className="btn btn--ghost btn--sm"
              onClick={clearSelection}
              disabled={busy}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {error && <p className="dl__error">{error}</p>}

      {loading ? (
        <FilesSkeleton />
      ) : (
        <div className="files__list">
          {path && (
            <button
              className="filerow filerow--up"
              onClick={() => load(parentPath(path))}
            >
              <span className="filerow__icon">
                <IconUp size={18} />
              </span>
              <span className="filerow__name">..</span>
            </button>
          )}
          {items.length === 0 && (
            <EmptyState
              icon={<IconFolder size={26} />}
              title="Carpeta vacía"
              hint="Arrastra archivos aquí o usa Subir para añadirlos."
            />
          )}
          {items.length > 0 && visible.length === 0 && (
            <EmptyState
              title="Sin resultados"
              hint={`Ningún elemento de esta carpeta coincide con «${filter}».`}
            />
          )}
          {visible.map((item) => {
            const kind = item.type === "file" ? fileKind(item.name) : null;
            const previewable = item.type === "file" && kind !== "other";
            const isHl = highlight && item.name === highlight;
            const isSel = selected.has(item.name);
            const showThumb = kind === "image" && !thumbFail.has(item.name);
            return (
              <div
                className={`filerow ${isHl ? "filerow--hl" : ""} ${isSel ? "filerow--sel" : ""}`}
                key={item.name}
                ref={isHl ? hlRef : null}
              >
                <input
                  type="checkbox"
                  className="filerow__check"
                  checked={isSel}
                  onChange={() => toggleSelect(item.name)}
                  aria-label={`Seleccionar ${item.name}`}
                />
                <button
                  className="filerow__main"
                  onClick={() => onMainClick(item)}
                  disabled={item.type === "file" && !previewable}
                  title={previewable ? "Previsualizar" : undefined}
                >
                  {showThumb ? (
                    <img
                      className="filerow__thumb"
                      src={thumbHref(item)}
                      alt=""
                      loading="lazy"
                      onError={() =>
                        setThumbFail((s) => new Set(s).add(item.name))
                      }
                    />
                  ) : (
                    <span
                      className={`filerow__icon filerow__icon--${item.type === "dir" ? "dir" : "file"}`}
                    >
                      {item.type === "dir" ? (
                        <IconFolder size={18} />
                      ) : kind === "video" ? (
                        <IconMedia size={18} />
                      ) : kind === "image" ? (
                        <IconFileImage size={18} />
                      ) : (
                        <IconFile size={18} />
                      )}
                    </span>
                  )}
                  <span className="filerow__name">{item.name}</span>
                </button>
                <span className="filerow__size">
                  {item.type === "dir" ? "—" : formatBytes(item.size)}
                </span>
                <span className="filerow__date">{formatDate(item.mtime)}</span>
                <span className="filerow__ops">
                  <button
                    className="icon-btn"
                    title="Renombrar"
                    aria-label="Renombrar"
                    onClick={() => handleRename(item)}
                    disabled={busy}
                  >
                    <IconPencil size={15} />
                  </button>
                  <button
                    className="icon-btn"
                    title="Mover"
                    aria-label="Mover"
                    onClick={() => handleMove(item)}
                    disabled={busy}
                  >
                    <IconMoveTo size={15} />
                  </button>
                  {item.type === "file" && (
                    <a
                      className="icon-btn"
                      href={downloadHref(item)}
                      title="Descargar"
                      aria-label="Descargar"
                    >
                      <IconArrowDown size={15} />
                    </a>
                  )}
                  <button
                    className="icon-btn icon-btn--danger"
                    title="Borrar"
                    aria-label="Borrar"
                    onClick={() => handleDelete(item)}
                    disabled={busy}
                  >
                    <IconTrash size={15} />
                  </button>
                </span>
              </div>
            );
          })}
        </div>
      )}

      {data?.root && <p className="files__root">Raíz: {data.root}</p>}

      {dragging && (
        <div className="files__dropzone" aria-hidden="true">
          <span className="files__dropzone-icon">
            <IconArrowDown size={26} />
          </span>
          Suelta para subir{path ? ` a /${path}` : " a la raíz"}
        </div>
      )}

      {preview && (
        <div className="modal" onClick={() => setPreview(null)}>
          <div className="modal__body" onClick={(e) => e.stopPropagation()}>
            <div className="modal__head">
              <span className="modal__title" title={preview.name}>
                {preview.name}
              </span>
              <button
                className="icon-btn"
                onClick={() => setPreview(null)}
                title="Cerrar"
                aria-label="Cerrar"
              >
                <IconClose size={15} />
              </button>
            </div>
            <div className="modal__content">
              {preview.kind === "image" && (
                <img className="preview-media" src={preview.src} alt={preview.name} />
              )}
              {preview.kind === "video" && (
                <video className="preview-media" src={preview.src} controls autoPlay />
              )}
              {preview.kind === "audio" && (
                <audio src={preview.src} controls autoPlay />
              )}
              {preview.kind === "text" && (
                <pre className="preview-text">{preview.text}</pre>
              )}
            </div>
          </div>
        </div>
      )}

      {dialog}
    </div>
  );
}
