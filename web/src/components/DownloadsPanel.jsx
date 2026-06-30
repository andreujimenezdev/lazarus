import { useRef, useState } from "react";
import { formatBytes, formatSpeed, formatEta } from "../api/format.js";
import { IconFolderOpen, IconPlay, IconPause, IconClose } from "./icons.jsx";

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

function DownloadRow({ item, onControl, onReveal }) {
  const status = STATUS_LABEL[item.status] ?? STATUS_LABEL.unknown;
  const done = item.percent >= 100;
  const paused = item.status === "stopped";
  const canReveal = done && item.filesPath != null && onReveal;

  return (
    <div className="dl">
      <div className="dl__top">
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
  const fileRef = useRef(null);

  const available = downloads?.available;
  const items = downloads?.items ?? [];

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
        <p className="hint">
          No hay conexión con Transmission. Asegúrate de que el daemon está
          corriendo (en el MVP, en tu PC en el puerto 9091) o instálalo como
          servicio en el dispositivo.
        </p>
      ) : items.length === 0 ? (
        <p className="hint">
          Sin descargas todavía. Pega un enlace magnet para empezar.
        </p>
      ) : (
        <div className="downloads__list">
          {items.map((item) => (
            <DownloadRow
              key={item.id}
              item={item}
              onControl={onControl}
              onReveal={onReveal}
            />
          ))}
        </div>
      )}
    </div>
  );
}
