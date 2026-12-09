import { useState } from "react";
import { IconMedia } from "./icons.jsx";

/**
 * Panel de multimedia (Jellyfin). Muestra el estado real del servidor (sondeado
 * por el agente) y un acceso directo para abrirlo. Degrada con elegancia cuando
 * no está instalado o no responde.
 */
export function MediaPanel({ media, onScan, onOrganize }) {
  const [scan, setScan] = useState({ busy: false, msg: null, error: false });
  const [org, setOrg] = useState({ phase: "idle", plan: null, error: null });
  const jf = media?.jellyfin;
  if (!jf) return null;

  async function handleScan() {
    setScan({ busy: true, msg: null, error: false });
    try {
      await onScan();
      setScan({ busy: false, msg: "Escaneo lanzado", error: false });
    } catch (err) {
      setScan({ busy: false, msg: err.message, error: true });
    }
  }

  async function handlePreview() {
    setOrg({ phase: "loading", plan: null, error: null });
    try {
      const plan = await onOrganize({ apply: false });
      setOrg({ phase: "preview", plan, error: null });
    } catch (err) {
      setOrg({ phase: "idle", plan: null, error: err.message });
    }
  }

  async function handleApply() {
    setOrg((s) => ({ ...s, phase: "applying" }));
    try {
      const plan = await onOrganize({ apply: true });
      setOrg({ phase: "done", plan, error: null });
    } catch (err) {
      setOrg((s) => ({ ...s, phase: "preview", error: err.message }));
    }
  }

  function closeOrg() {
    setOrg({ phase: "idle", plan: null, error: null });
  }

  const openUrl = `http://${window.location.hostname}:${jf.port}`;
  const reachable = jf.reachable === true;
  const wizardPending = reachable && jf.startupWizardCompleted === false;

  const state = reachable
    ? wizardPending
      ? { tone: "warn", text: "Sin configurar" }
      : { tone: "ok", text: "En línea" }
    : jf.installed
      ? { tone: "warn", text: "No responde" }
      : { tone: "muted", text: "No instalado" };

  return (
    <div className="card media">
      <div className="media__head">
        <div className="media__title">
          <span className="media__icon" aria-hidden="true">
            <IconMedia size={22} />
          </span>
          <div>
            <div className="media__name">
              {reachable && jf.serverName ? jf.serverName : "Jellyfin"}
            </div>
            <div className="media__sub">
              {reachable
                ? `${jf.productName || "Jellyfin"}${jf.version ? ` · v${jf.version}` : ""}`
                : "Servidor multimedia"}
            </div>
          </div>
        </div>
        <span className={`pill pill--${state.tone}`}>{state.text}</span>
      </div>

      {reachable ? (
        <>
          {wizardPending && (
            <p className="hint">
              Jellyfin está arrancado pero falta completar el asistente inicial.
              Ábrelo para crear tu usuario y añadir tu biblioteca.
            </p>
          )}
          <p className="media__tip">
            Consejo: añade una biblioteca apuntando a tu carpeta de medios para
            reproducir en streaming lo que descargues.
            {jf.libraryPath && (
              <>
                {" "}
                Ruta: <code>{jf.libraryPath}</code>
              </>
            )}
          </p>
          <div className="media__actions">
            <a className="btn btn--sm" href={openUrl} target="_blank" rel="noreferrer">
              Abrir Jellyfin
            </a>
            {jf.hasApiKey ? (
              <button
                className="btn btn--ghost btn--sm"
                onClick={handleScan}
                disabled={scan.busy}
              >
                {scan.busy ? "Escaneando…" : "Escanear biblioteca"}
              </button>
            ) : (
              <span className="hint hint--inline">
                Añade la API key de Jellyfin en Ajustes para escanear desde aquí.
              </span>
            )}
            {onOrganize && (
              <button
                className="btn btn--ghost btn--sm"
                onClick={handlePreview}
                disabled={org.phase === "loading"}
              >
                {org.phase === "loading" ? "Analizando…" : "Ordenar biblioteca"}
              </button>
            )}
          </div>
          {scan.msg && (
            <p className={scan.error ? "media__err" : "media__ok"}>{scan.msg}</p>
          )}
          {org.error && org.phase === "idle" && (
            <p className="media__err">{org.error}</p>
          )}
        </>
      ) : jf.installed ? (
        <>
          <p className="hint">
            Jellyfin está instalado pero no responde en el puerto {jf.port}.
            Puede estar arrancando o detenido.
          </p>
          <div className="media__actions">
            <a
              className="btn btn--ghost btn--sm"
              href={openUrl}
              target="_blank"
              rel="noreferrer"
            >
              Intentar abrir
            </a>
          </div>
        </>
      ) : (
        <p className="hint">
          Jellyfin no está instalado. Instálalo desde la sección{" "}
          <strong>Servicios</strong> para servir tus películas y series en
          streaming.
        </p>
      )}

      {(org.phase === "preview" ||
        org.phase === "applying" ||
        org.phase === "done") && (
        <OrganizeModal
          org={org}
          onApply={handleApply}
          onClose={closeOrg}
        />
      )}
    </div>
  );
}

function OrganizeModal({ org, onApply, onClose }) {
  const { phase, plan, error } = org;
  const done = phase === "done";
  const applying = phase === "applying";
  const empty = plan && plan.summary.moves === 0 && plan.summary.deletes === 0;

  return (
    <div className="modal" onClick={onClose}>
      <div
        className="modal__body organize"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="modal__head">
          <span className="modal__title">
            {done ? "Biblioteca ordenada" : "Ordenar biblioteca"}
          </span>
          <button className="icon-btn" onClick={onClose} aria-label="Cerrar">
            ×
          </button>
        </div>

        <div className="dialog__body">
          {done ? (
            <p className="dialog__msg">
              Listo: {plan.summary.moves} archivo(s) reordenado(s) y{" "}
              {plan.summary.deletes} de basura eliminado(s).
              {plan.scan === true &&
                " Se lanzó un re-escaneo de Jellyfin automáticamente."}
              {plan.scan === false &&
                " No pude re-escanear Jellyfin (revisa la API key en Ajustes)."}
              {plan.scan === undefined &&
                " Escanea la biblioteca en Jellyfin para ver los cambios."}
            </p>
          ) : empty ? (
            <p className="dialog__msg">
              Todo está ya en orden. No hay nada que reorganizar.
            </p>
          ) : (
            <>
              <p className="dialog__msg">
                Se reordenarán <strong>{plan.summary.moves}</strong> archivo(s) y
                se eliminará basura (<strong>{plan.summary.deletes}</strong>{" "}
                archivo(s) .url). Las descargas incompletas (.part) no se tocan.
                Revisa el plan:
              </p>
              <div className="organize__list">
                {plan.moves.map((m) => (
                  <div className="organize__row" key={m.from}>
                    <span className="organize__from">{m.from}</span>
                    <span className="organize__arrow" aria-hidden="true">
                      →
                    </span>
                    <span className="organize__to">{m.to}</span>
                  </div>
                ))}
                {plan.deletes.map((d) => (
                  <div className="organize__row organize__row--del" key={d}>
                    <span className="organize__from">{d}</span>
                    <span className="organize__arrow" aria-hidden="true">
                      ×
                    </span>
                    <span className="organize__to">eliminar</span>
                  </div>
                ))}
              </div>
              {plan.warnings.length > 0 && (
                <ul className="organize__warns">
                  {plan.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              )}
            </>
          )}

          {error && <p className="media__err">{error}</p>}

          <div className="dialog__actions">
            {done || empty ? (
              <button className="btn" onClick={onClose} type="button">
                Cerrar
              </button>
            ) : (
              <>
                <button
                  className="btn btn--ghost"
                  onClick={onClose}
                  type="button"
                  disabled={applying}
                >
                  Cancelar
                </button>
                <button
                  className="btn"
                  onClick={onApply}
                  type="button"
                  disabled={applying}
                >
                  {applying ? "Aplicando…" : "Aplicar cambios"}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
