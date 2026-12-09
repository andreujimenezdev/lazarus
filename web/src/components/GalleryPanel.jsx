import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  IconClose,
  IconArrowDown,
  IconGallery,
  IconFolder,
  IconHome,
  IconCheck,
} from "./icons.jsx";
import { EmptyState, GallerySkeleton } from "./States.jsx";

const PAGE_SIZE = 120;

/**
 * Galería de fotos estilo Immich sobre el NAS. Pide al agente la lista de
 * imágenes (recursiva, ordenada por fecha), las agrupa por día y pinta una
 * cuadrícula de miniaturas con carga perezosa. Al tocar una se abre un visor
 * (lightbox) a resolución completa con navegación anterior/siguiente.
 *
 * Las miniaturas las genera y cachea el agente (/api/files/thumb); aquí solo se
 * piden por <img>, con el token en la query (un <img> no puede llevar cabecera).
 */

function sameDay(a, b) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function dayLabel(ms) {
  const d = new Date(ms);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (sameDay(d, today)) return "Hoy";
  if (sameDay(d, yesterday)) return "Ayer";
  return d.toLocaleDateString(undefined, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function GalleryPanel({ token }) {
  const [data, setData] = useState(null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [lightbox, setLightbox] = useState(null); // índice en items
  const [showPicker, setShowPicker] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const refreshNextRef = useRef(false);
  const sentinelRef = useRef(null);

  const authFetch = useCallback(
    (url, opts = {}) =>
      fetch(url, {
        ...opts,
        headers: { Authorization: `Bearer ${token}`, ...(opts.headers || {}) },
      }),
    [token],
  );

  useEffect(() => {
    let alive = true;
    const refresh = refreshNextRef.current;
    refreshNextRef.current = false;
    setLoading(true);
    setError("");
    const qs = new URLSearchParams({ limit: String(PAGE_SIZE), offset: "0" });
    if (refresh) qs.set("refresh", "1");
    authFetch(`/api/files/gallery?${qs}`)
      .then(async (res) => {
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || `Error ${res.status}`);
        }
        return res.json();
      })
      .then((json) => {
        if (!alive) return;
        setData(json);
        setItems(json.items || []);
      })
      .catch((err) => {
        if (alive) setError(err.message || "No se pudieron cargar las fotos");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [authFetch, reloadKey]);

  const hasMore = Boolean(data?.hasMore && items.length < (data?.total || 0));

  const loadMore = useCallback(async () => {
    if (loadingMore || loading || !hasMore) return;
    setLoadingMore(true);
    try {
      const qs = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String(items.length),
      });
      const res = await authFetch(`/api/files/gallery?${qs}`);
      if (!res.ok) throw new Error(`Error ${res.status}`);
      const json = await res.json();
      setData(json);
      setItems((prev) => [...prev, ...(json.items || [])]);
    } catch (err) {
      setError(err.message || "No se pudieron cargar más fotos");
    } finally {
      setLoadingMore(false);
    }
  }, [authFetch, hasMore, items.length, loading, loadingMore]);

  // Carga incremental automática al acercarse al final de la galería.
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore || typeof IntersectionObserver === "undefined") {
      return undefined;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) loadMore();
      },
      { rootMargin: "300px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasMore, loadMore]);

  function thumbHref(item) {
    return `/api/files/thumb?path=${encodeURIComponent(item.path)}&w=320&v=${Math.round(item.mtime)}&token=${encodeURIComponent(token)}`;
  }
  function rawHref(item) {
    return `/api/files/raw?path=${encodeURIComponent(item.path)}&token=${encodeURIComponent(token)}`;
  }
  function downloadHref(item) {
    return `/api/files/download?path=${encodeURIComponent(item.path)}&token=${encodeURIComponent(token)}`;
  }

  // Agrupa por día conservando el orden (los items ya vienen recientes primero).
  const groups = useMemo(() => {
    const map = new Map();
    items.forEach((item, index) => {
      const key = dayLabel(item.mtime);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push({ item, index });
    });
    return Array.from(map, ([label, cells]) => ({ label, cells }));
  }, [items]);

  const folders = data?.folders || [];

  return (
    <div className="card gallery">
      <div className="gallery__toolbar">
        <p className="gallery__meta">
          {data && !error ? (
            <>
              <span className="gallery__count">{data.total} fotos</span>
              {items.length < data.total && ` · mostrando ${items.length}`}
            </>
          ) : (
            <span className="gallery__count">Fotos</span>
          )}
          {folders.length > 0 && (
            <span className="gallery__folders">
              {" · "}
              {folders.map((f) => (
                <span className="chip chip--sm" key={f || "root"}>
                  {f || "raíz"}
                </span>
              ))}
            </span>
          )}
        </p>
        <div className="files__actions">
          <button
            className="btn btn--ghost btn--sm"
            onClick={() => {
              refreshNextRef.current = true;
              setReloadKey((k) => k + 1);
            }}
            disabled={loading}
            type="button"
          >
            Actualizar
          </button>
          <button
            className="btn btn--ghost btn--sm"
            onClick={() => setShowPicker(true)}
            type="button"
          >
            <span className="inline-ico">
              <IconFolder size={15} /> Carpetas
            </span>
          </button>
        </div>
      </div>

      {error && <p className="dl__error">{error}</p>}

      {loading ? (
        <GallerySkeleton />
      ) : !error && items.length === 0 ? (
        <EmptyState
          icon={<IconGallery size={26} />}
          title="No hay fotos"
          hint="No se encontraron imágenes en las carpetas seleccionadas. Pulsa Carpetas para elegir dónde buscar."
        />
      ) : (
        groups.map((group) => (
          <div className="gallery__group" key={group.label}>
            <h3 className="gallery__day">{group.label}</h3>
            <div className="gallery__grid">
              {group.cells.map(({ item, index }) => (
                <button
                  className="gallery__cell"
                  key={item.path}
                  onClick={() => setLightbox(index)}
                  title={item.name}
                  type="button"
                >
                  <img
                    className="gallery__thumb"
                    src={thumbHref(item)}
                    alt={item.name}
                    loading="lazy"
                    decoding="async"
                  />
                </button>
              ))}
            </div>
          </div>
        ))
      )}

      {!loading && hasMore && (
        <div ref={sentinelRef} style={{ textAlign: "center", padding: "12px 0" }}>
          <button
            className="btn btn--ghost btn--sm"
            onClick={loadMore}
            disabled={loadingMore}
            type="button"
          >
            {loadingMore
              ? "Cargando más…"
              : `Cargar más (${data.total - items.length} restantes)`}
          </button>
        </div>
      )}

      {lightbox != null && items[lightbox] && (
        <Lightbox
          items={items}
          index={lightbox}
          onClose={() => setLightbox(null)}
          onIndex={setLightbox}
          rawHref={rawHref}
          downloadHref={downloadHref}
        />
      )}

      {showPicker && (
        <FolderPicker
          token={token}
          folders={data?.folders || []}
          exclude={data?.exclude || []}
          onClose={() => setShowPicker(false)}
          onSaved={() => {
            setShowPicker(false);
            setReloadKey((k) => k + 1);
          }}
        />
      )}
    </div>
  );
}

/**
 * Selector de carpetas de la galería. Navega el árbol del NAS y permite marcar
 * qué carpetas se analizan (recursivas) y cuáles se excluyen. Guarda la elección
 * en los ajustes del agente (PUT /api/settings).
 */
function FolderPicker({ token, folders, exclude, onClose, onSaved }) {
  const [included, setIncluded] = useState(folders);
  const [excluded, setExcluded] = useState(exclude);
  const [browse, setBrowse] = useState("");
  const [dirs, setDirs] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const authFetch = useCallback(
    (url, opts = {}) =>
      fetch(url, {
        ...opts,
        headers: { Authorization: `Bearer ${token}`, ...(opts.headers || {}) },
      }),
    [token],
  );

  const loadDir = useCallback(
    (target) => {
      setLoading(true);
      setError("");
      authFetch(`/api/files?path=${encodeURIComponent(target)}`)
        .then(async (res) => {
          if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body.error || `Error ${res.status}`);
          }
          return res.json();
        })
        .then((json) => {
          setBrowse(json.path || "");
          setDirs(json.items.filter((it) => it.type === "dir"));
        })
        .catch((err) => setError(err.message || "No se pudo listar"))
        .finally(() => setLoading(false));
    },
    [authFetch],
  );

  useEffect(() => loadDir(""), [loadDir]);

  function fullOf(name) {
    return browse ? `${browse}/${name}` : name;
  }
  function include(p) {
    setIncluded((cur) => (cur.includes(p) ? cur : [...cur, p]));
    setExcluded((cur) => cur.filter((x) => x !== p));
  }
  function exclude_(p) {
    setExcluded((cur) => (cur.includes(p) ? cur : [...cur, p]));
    setIncluded((cur) => cur.filter((x) => x !== p));
  }
  function removeIncluded(p) {
    setIncluded((cur) => cur.filter((x) => x !== p));
  }
  function removeExcluded(p) {
    setExcluded((cur) => cur.filter((x) => x !== p));
  }

  async function save() {
    setSaving(true);
    setError("");
    try {
      const res = await authFetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gallery: { folders: included, exclude: excluded },
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Error ${res.status}`);
      }
      onSaved();
    } catch (err) {
      setError(err.message || "No se pudo guardar");
      setSaving(false);
    }
  }

  const crumbs = browse ? browse.split("/").filter(Boolean) : [];

  return (
    <div className="modal" onClick={onClose}>
      <div
        className="modal__body picker"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal__head">
          <span className="modal__title">Carpetas de la galería</span>
          <button
            className="icon-btn"
            onClick={onClose}
            title="Cerrar"
            aria-label="Cerrar"
          >
            <IconClose size={15} />
          </button>
        </div>

        <div className="picker__chips">
          {included.length === 0 && excluded.length === 0 && (
            <span className="hint">
              Marca carpetas para analizar. Sin selección se usa <code>DCIM</code>
              .
            </span>
          )}
          {included.map((p) => (
            <span className="chip chip--ok" key={`in-${p}`}>
              {p || "raíz"}
              <button
                className="chip__x"
                onClick={() => removeIncluded(p)}
                aria-label={`Quitar ${p}`}
              >
                ×
              </button>
            </span>
          ))}
          {excluded.map((p) => (
            <span className="chip chip--danger" key={`ex-${p}`}>
              ⊘ {p}
              <button
                className="chip__x"
                onClick={() => removeExcluded(p)}
                aria-label={`No excluir ${p}`}
              >
                ×
              </button>
            </span>
          ))}
        </div>

        <div className="files__bar">
          <div className="files__crumbs">
            <button
              className="crumb crumb--home"
              onClick={() => loadDir("")}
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
                  <button className="crumb" onClick={() => loadDir(target)}>
                    {c}
                  </button>
                </span>
              );
            })}
          </div>
        </div>

        <div className="picker__list">
          {error && <p className="dl__error">{error}</p>}
          {loading ? (
            <p className="hint">Cargando…</p>
          ) : dirs && dirs.length === 0 ? (
            <p className="hint">No hay subcarpetas aquí.</p>
          ) : (
            dirs?.map((d) => {
              const p = fullOf(d.name);
              const isIn = included.includes(p);
              const isEx = excluded.includes(p);
              return (
                <div className="picker__row" key={d.name}>
                  <button
                    className="picker__name"
                    onClick={() => loadDir(p)}
                    title="Abrir"
                  >
                    <IconFolder size={16} />
                    <span>{d.name}</span>
                  </button>
                  <span className="picker__ops">
                    <button
                      className={`btn btn--sm ${isIn ? "" : "btn--ghost"}`}
                      onClick={() => (isIn ? removeIncluded(p) : include(p))}
                    >
                      {isIn ? (
                        <span className="inline-ico">
                          <IconCheck size={13} /> Incluida
                        </span>
                      ) : (
                        "Incluir"
                      )}
                    </button>
                    <button
                      className={`btn btn--sm ${isEx ? "btn--danger" : "btn--ghost"}`}
                      onClick={() => (isEx ? removeExcluded(p) : exclude_(p))}
                      title="Excluir esta subcarpeta del análisis"
                    >
                      {isEx ? "Excluida" : "Excluir"}
                    </button>
                  </span>
                </div>
              );
            })
          )}
        </div>

        <div className="picker__foot">
          <button className="btn btn--ghost" onClick={onClose} disabled={saving}>
            Cancelar
          </button>
          <button className="btn" onClick={save} disabled={saving}>
            {saving ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </div>
    </div>
  );
}

function Lightbox({ items, index, onClose, onIndex, rawHref, downloadHref }) {
  const item = items[index];

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft" && index > 0) onIndex(index - 1);
      else if (e.key === "ArrowRight" && index < items.length - 1)
        onIndex(index + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, items.length, onClose, onIndex]);

  return (
    <div className="modal" onClick={onClose}>
      <div
        className="modal__body lightbox"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal__head">
          <span className="modal__title" title={item.name}>
            {item.name}
            <span className="lightbox__pos">
              {index + 1} / {items.length}
            </span>
          </span>
          <span className="lightbox__tools">
            <a
              className="icon-btn"
              href={downloadHref(item)}
              title="Descargar"
              aria-label="Descargar"
            >
              <IconArrowDown size={15} />
            </a>
            <button
              className="icon-btn"
              onClick={onClose}
              title="Cerrar"
              aria-label="Cerrar"
            >
              <IconClose size={15} />
            </button>
          </span>
        </div>
        <div className="lightbox__stage">
          {index > 0 && (
            <button
              className="lightbox__nav lightbox__nav--prev"
              onClick={() => onIndex(index - 1)}
              aria-label="Anterior"
              type="button"
            >
              ‹
            </button>
          )}
          <img className="lightbox__img" src={rawHref(item)} alt={item.name} />
          {index < items.length - 1 && (
            <button
              className="lightbox__nav lightbox__nav--next"
              onClick={() => onIndex(index + 1)}
              aria-label="Siguiente"
              type="button"
            >
              ›
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
