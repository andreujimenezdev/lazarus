import { useRef, useState } from "react";
import { formatBytes, formatSpeed, formatEta } from "../api/format.js";
import {
  IconFolderOpen,
  IconPlay,
  IconPause,
  IconClose,
  IconDownload,
  IconWarning,
} from "./icons.jsx";
import { useDialogs } from "./Dialog.jsx";
import { EmptyState } from "./States.jsx";

const STATUS_LABEL = {
  stopped: { text: "Pausado", tone: "muted" },
  "check-wait": { text: "En cola", tone: "muted" },
  checking: { text: "Verificando", tone: "warn" },
  "download-wait": { text: "En cola", tone: "muted" },
  downloading: { text: "Descargando", tone: "ok" },
  "seed-wait": { text: "En cola", tone: "muted" },
  seeding: { text: "Compartiendo", tone: "ok" },
  unknown: { text: "—", tone: "muted" },
};

function DownloadRow({ item, onControl, onReveal, selected, onToggleSelect }) {
  const status = STATUS_LABEL[item.status] ?? STATUS_LABEL.unknown;
  const done = item.percent >= 100;
  const paused = item.status === "stopped";
  const canReveal = done && item.filesPath != null && onReveal;

  return (
    <div className={`dl ${selected ? "dl--sel" : ""}`}>
      <div className="dl__top">
        <input
          type="checkbox"
          className="dl__check"
          checked={selected}
          onChange={() => onToggleSelect(item.id)}
          aria-label={`Seleccionar ${item.name || "descarga"}`}
        />
        <span className="dl__name" title={item.name}>
          {item.name || "(obteniendo metadatos…)"}
        </span>
        <span className={`pill pill--${status.tone}`}>{status.text}</span>
      </div>

      <div
        className="bar"
        role="progressbar"
        aria-valuenow={Math.round(item.percent)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Progreso de ${item.name || "descarga"}`}
      >
        <div className="bar__fill" style={{ width: `${item.percent}%` }} />
      </div>

      <div className="dl__meta">
        <span>{item.percent}%</span>
        <span>{formatBytes(item.totalSize)}</span>
        {!done && <span>↓ {formatSpeed(item.rateDownload)}</span>}
        {item.status === "downloading" && <span>ETA {formatEta(item.eta)}</span>}
        <span>{item.peers} peers</span>
        <span className="dl__actions">
          {canReveal && (
            <button
              className="icon-btn"
              title="Abrir en Archivos"
              aria-label="Abrir en Archivos"
              onClick={() => onReveal(item.filesPath)}
            >
              <IconFolderOpen size={16} />
            </button>
          )}
          {paused ? (
            <button
              className="icon-btn"
              title="Reanudar"
              aria-label="Reanudar"
              onClick={() => onControl(item.id, "start")}
            >
              <IconPlay size={15} />
            </button>
          ) : (
            <button
              className="icon-btn"
              title="Pausar"
              aria-label="Pausar"
              onClick={() => onControl(item.id, "stop")}
            >
              <IconPause size={15} />
            </button>
          )}
          <button
            className="icon-btn icon-btn--danger"
            title="Eliminar (conservar archivos)"
            aria-label="Eliminar"
            onClick={() => onControl(item.id, "remove")}
          >
            <IconClose size={15} />
          </button>
        </span>
      </div>

      {item.error && <p className="dl__error">{item.error}</p>}
    </div>
  );
}

export function DownloadsPanel({
  downloads,
  onAdd,
  onAddFile,
  onControl,
  onReveal,
}) {
  const [magnet, setMagnet] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(() => new Set());
  const [showDone, setShowDone] = useState(false);
  const fileRef = useRef(null);
  const { confirm, dialog } = useDialogs();

  const available = downloads?.available;
  const items = downloads?.items ?? [];

  // Separación entre descargas activas y finalizadas (100% o compartiendo).
  // Los finalizados se guardan aparte y colapsados para que no ensucien el
  // listado de lo que está en curso.
  const activeItems = items.filter((i) => i.percent < 100);
  const doneItems = items.filter((i) => i.percent >= 100);

  // Solo mantenemos en la selección ids que sigan existiendo (el listado se
  // refresca por polling y un torrent puede desaparecer).
  const selectedIds = items.filter((i) => selected.has(i.id)).map((i) => i.id);
  const allSelected = items.length > 0 && selectedIds.length === items.length;

  function toggleSelect(id) {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    setSelected(allSelected ? new Set() : new Set(items.map((i) => i.id)));
  }

  function clearSelection() {
    setSelected(new Set());
  }

  // Aplica una acción (start/stop/remove) a todos los seleccionados.
  async function bulkControl(action) {
    if (selectedIds.length === 0) return;
    if (action === "remove") {
      const ok = await confirm({
        title: `Quitar ${selectedIds.length} torrent${selectedIds.length === 1 ? "" : "s"}`,
        message: `Se eliminan ${selectedIds.length} torrent${selectedIds.length === 1 ? "" : "s"} de la lista. Los archivos descargados se conservan.`,
        confirmLabel: "Quitar de la lista",
        danger: true,
      });
      if (!ok) return;
    }
    setBusy(true);
    setError("");
    try {
      for (const id of selectedIds) {
        await onControl(id, action);
      }
      clearSelection();
    } catch (err) {
      setError(err.message || "No se pudo aplicar la acción");
    } finally {
      setBusy(false);
    }
  }

  async function handleAdd(e) {
    e.preventDefault();
    if (!magnet.trim()) return;
    setBusy(true);
    setError("");
    try {
      await onAdd(magnet.trim());
      setMagnet("");
    } catch (err) {
      setError(err.message || "No se pudo añadir");
    } finally {
      setBusy(false);
    }
  }

  async function handleFile(e) {
    const file = e.target.files?.[0];
    e.target.value = ""; // permite re-seleccionar el mismo archivo
    if (!file || !onAddFile) return;
    setBusy(true);
    setError("");
    try {
      await onAddFile(file);
    } catch (err) {
      setError(err.message || "No se pudo añadir el .torrent");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card downloads">
      <form className="downloads__add" onSubmit={handleAdd}>
        <input
          className="input"
          placeholder="Pega un enlace magnet…"
          value={magnet}
          onChange={(e) => setMagnet(e.target.value)}
          disabled={!available}
        />
        <button className="btn" disabled={busy || !available || !magnet.trim()}>
          {busy ? "Añadiendo…" : "Añadir"}
        </button>
        {onAddFile && (
          <>
            <input
              ref={fileRef}
              type="file"
              accept=".torrent,application/x-bittorrent"
              onChange={handleFile}
              hidden
            />
            <button
              type="button"
              className="btn btn--ghost"
              title="Subir un archivo .torrent"
              disabled={busy || !available}
              onClick={() => fileRef.current?.click()}
            >
              Subir .torrent
            </button>
          </>
        )}
      </form>

      {error && <p className="dl__error">{error}</p>}

      {!available ? (
        <EmptyState
          icon={<IconWarning size={26} />}
          tone="warn"
          title="Transmission no disponible"
          hint="Asegúrate de que el daemon está corriendo o instálalo como servicio en el dispositivo desde Ajustes → Servicios."
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<IconDownload size={26} />}
          title="Sin descargas"
          hint="Pega un enlace magnet o sube un archivo .torrent para empezar."
        />
      ) : (
        <>
          {selectedIds.length > 0 && (
            <div className="files__selbar">
              <span className="files__selcount">
                {selectedIds.length} seleccionado{selectedIds.length === 1 ? "" : "s"}
              </span>
              <div className="files__selactions">
                <button
                  className="btn btn--ghost btn--sm"
                  onClick={toggleSelectAll}
                  disabled={busy}
                >
                  {allSelected ? "Quitar todo" : "Seleccionar todo"}
                </button>
                <button
                  className="btn btn--ghost btn--sm"
                  onClick={() => bulkControl("start")}
                  disabled={busy}
                >
                  Reanudar
                </button>
                <button
                  className="btn btn--ghost btn--sm"
                  onClick={() => bulkControl("stop")}
                  disabled={busy}
                >
                  Pausar
                </button>
                <button
                  className="btn btn--ghost btn--sm icon-btn--danger"
                  onClick={() => bulkControl("remove")}
                  disabled={busy}
                >
                  Eliminar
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

          <div className="downloads__list">
            {activeItems.map((item) => (
              <DownloadRow
                key={item.id}
                item={item}
                onControl={onControl}
                onReveal={onReveal}
                selected={selected.has(item.id)}
                onToggleSelect={toggleSelect}
              />
            ))}
            {activeItems.length === 0 && doneItems.length > 0 && (
              <p className="hint">Sin descargas activas.</p>
            )}
          </div>

          {doneItems.length > 0 && (
            <div className="dl__done">
              <button
                type="button"
                className="dl__done-toggle"
                onClick={() => setShowDone((v) => !v)}
                aria-expanded={showDone}
              >
                <span className="dl__done-caret">{showDone ? "▾" : "▸"}</span>
                Finalizados ({doneItems.length})
              </button>
              {showDone && (
                <div className="downloads__list">
                  {doneItems.map((item) => (
                    <DownloadRow
                      key={item.id}
                      item={item}
                      onControl={onControl}
                      onReveal={onReveal}
                      selected={selected.has(item.id)}
                      onToggleSelect={toggleSelect}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {dialog}
    </div>
  );
}
