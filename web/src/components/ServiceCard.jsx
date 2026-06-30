import { useState, useEffect, useRef } from "react";

// Los logs de instalación (apt, pkg) traen secuencias de escape ANSI de color y
// control de cursor que en un <pre> se ven como basura. Las quitamos y aplicamos
// los retornos de carro (\r) como hace una terminal: reescriben la línea actual.
/* eslint-disable no-control-regex */
// CSI (\x1b[…), OSC (\x1b]…BEL) y escapes cortos (\x1b(B, \x1b>, …).
const ANSI_RE =
  /\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b[()][@-~]|\x1b[@-Z\\-_=>]/g;
// Bytes de control sueltos (sin \t ni \n) y el carácter de reemplazo Unicode.
const CTRL_RE = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ufffd]/g;
/* eslint-enable no-control-regex */
function cleanLog(raw) {
  if (!raw) return raw;
  return raw
    .replace(ANSI_RE, "")
    .split("\n")
    .map((line) => {
      const parts = line.split("\r"); // \r reescribe: nos quedamos con lo último
      return parts[parts.length - 1].replace(CTRL_RE, "");
    })
    .join("\n");
}

export function ServiceCard({
  service,
  onInstall,
  onStart,
  onStop,
  readOnly = false,
}) {
  const [busy, setBusy] = useState(false);
  const [acting, setActing] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const logRef = useRef(null);

  const installing = service.status === "installing";
  const errored = service.status === "error";

  const statusPill = service.running
    ? { tone: "ok", text: "Corriendo" }
    : service.installed
      ? { tone: "warn", text: "Instalado" }
      : installing
        ? { tone: "muted", text: "Instalando…" }
        : errored
          ? { tone: "danger", text: "Error" }
          : { tone: "muted", text: "Disponible" };

  // Despliega el log automáticamente mientras se instala o si hay error.
  useEffect(() => {
    if (installing || errored) setShowLog(true);
  }, [installing, errored]);

  // Auto-scroll del log al final cuando llega salida nueva.
  useEffect(() => {
    if (showLog && logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [service.log, showLog]);

  async function handleInstall() {
    setBusy(true);
    try {
      await onInstall(service.id);
    } finally {
      setBusy(false);
    }
  }

  async function handleStart() {
    setActing(true);
    try {
      await onStart?.(service.id);
    } finally {
      setActing(false);
    }
  }

  async function handleStop() {
    setActing(true);
    try {
      await onStop?.(service.id);
    } finally {
      setActing(false);
    }
  }

  const progress =
    service.totalSteps > 0 ? (service.step / service.totalSteps) * 100 : 0;

  return (
    <div className="card service">
      <div className="service__head">
        <div>
          <div className="service__name">{service.name}</div>
          <div className="service__category">{service.category}</div>
        </div>
        <span className={`pill pill--${statusPill.tone}`}>
          {statusPill.text}
        </span>
      </div>

      <p className="service__desc">{service.description}</p>

      {installing && (
        <div className="service__progress">
          <div className="service__progress-meta">
            Paso {service.step} de {service.totalSteps}
          </div>
          <div
            className="bar"
            role="progressbar"
            aria-valuenow={Math.round(progress)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`Instalación de ${service.name}`}
          >
            <div className="bar__fill" style={{ width: `${progress}%` }} />
          </div>
        </div>
      )}

      <div className="service__footer">
        <span className={`tag tag--${service.viability}`}>
          {service.viability}
        </span>
        <div className="service__actions">
          {service.log != null && (
            <button
              className="btn btn--ghost btn--sm"
              onClick={() => setShowLog((s) => !s)}
            >
              {showLog ? "Ocultar log" : "Ver log"}
            </button>
          )}
          {readOnly ? (
            <span className="tag">solo dispositivo</span>
          ) : service.installed ? (
            <>
              {service.running && service.port && (
                <a
                  className="btn btn--ghost btn--sm"
                  href={`http://${window.location.hostname}:${service.port}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Abrir
                </a>
              )}
              {service.running
                ? service.canStop && (
                    <button
                      className="btn btn--ghost btn--sm"
                      onClick={handleStop}
                      disabled={acting}
                    >
                      {acting ? "Deteniendo…" : "Detener"}
                    </button>
                  )
                : service.canStart && (
                    <button
                      className="btn btn--sm"
                      onClick={handleStart}
                      disabled={acting}
                    >
                      {acting ? "Iniciando…" : "Iniciar"}
                    </button>
                  )}
            </>
          ) : (
            <button
              className="btn btn--sm"
              onClick={handleInstall}
              disabled={busy || installing}
            >
              {busy || installing
                ? "Instalando…"
                : errored
                  ? "Reintentar"
                  : "Instalar"}
            </button>
          )}
        </div>
      </div>

      {showLog && service.log != null && (
        <pre className="service__log" ref={logRef}>
          {cleanLog(service.log) || "Esperando salida…"}
        </pre>
      )}

      {service.requiresProot && !service.installed && !installing && (
        <p className="hint">Requiere una distro Linux (proot-distro).</p>
      )}
    </div>
  );
}
