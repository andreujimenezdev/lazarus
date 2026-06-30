import { useState } from "react";
import { IconMedia } from "./icons.jsx";

/**
 * Panel de multimedia (Jellyfin). Muestra el estado real del servidor (sondeado
 * por el agente) y un acceso directo para abrirlo. Degrada con elegancia cuando
 * no está instalado o no responde.
 */
export function MediaPanel({ media, onScan }) {
  const [scan, setScan] = useState({ busy: false, msg: null, error: false });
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
          </div>
          {scan.msg && (
            <p className={scan.error ? "media__err" : "media__ok"}>{scan.msg}</p>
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
    </div>
  );
}
