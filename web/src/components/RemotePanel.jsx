import { useState } from "react";
import { IconGlobe } from "./icons.jsx";

export function RemotePanel({ remote, onConnect }) {
  const ts = remote?.tailscale;
  const [busy, setBusy] = useState(false);
  const [loginUrl, setLoginUrl] = useState(null);
  const [msg, setMsg] = useState("");

  if (!ts) return null;

  async function handleConnect() {
    setBusy(true);
    setMsg("");
    setLoginUrl(null);
    try {
      const r = await onConnect();
      if (r.connected) setMsg("Conectado.");
      else if (r.loginUrl) setLoginUrl(r.loginUrl);
      else if (r.pending)
        setMsg("Conexión iniciada. Completa la autenticación en Tailscale.");
    } catch (e) {
      setMsg(e.message || "No se pudo conectar");
    } finally {
      setBusy(false);
    }
  }

  let state = { text: "No instalado", tone: "muted" };
  if (ts.connected) state = { text: "Activo", tone: "ok" };
  else if (ts.installed) state = { text: "Sin conectar", tone: "warn" };

  return (
    <div className="card remote">
      <div className="remote__head">
        <div className="remote__title">
          <span className="remote__icon" aria-hidden="true">
            <IconGlobe size={22} />
          </span>
          <div>
            <div className="remote__name">Acceso remoto · Tailscale</div>
            <div className="remote__sub">
              Entra a tu dispositivo desde cualquier lugar, sin abrir puertos.
            </div>
          </div>
        </div>
        <span className={`pill pill--${state.tone}`}>{state.text}</span>
      </div>

      {!ts.installed ? (
        <p className="hint">
          Se instala con la suite. Una vez instalado, podrás conectarlo aquí.
        </p>
      ) : ts.connected ? (
        <div className="remote__info">
          {ts.dnsName && (
            <p className="remote__row">
              Nombre: <code>{ts.dnsName}</code>
            </p>
          )}
          {ts.ip && (
            <p className="remote__row">
              IP Tailscale: <code>{ts.ip}</code>
            </p>
          )}
          <p className="hint">
            Abre el panel desde otra red con{" "}
            <code>
              http://{ts.dnsName || ts.ip || "tu-dispositivo"}:8420
            </code>
          </p>
        </div>
      ) : (
        <div className="remote__connect">
          <button className="btn btn--sm" onClick={handleConnect} disabled={busy}>
            {busy ? "Conectando…" : "Conectar Tailscale"}
          </button>
          {loginUrl && (
            <a
              className="btn btn--ghost btn--sm"
              href={loginUrl}
              target="_blank"
              rel="noreferrer"
            >
              Abrir para autenticar
            </a>
          )}
        </div>
      )}

      {msg && <p className="hint">{msg}</p>}
    </div>
  );
}
