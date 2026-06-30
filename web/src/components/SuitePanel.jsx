import { useState } from "react";

const RESULT = {
  installed: { text: "Instalado", tone: "ok" },
  skipped: { text: "Ya estaba", tone: "ok" },
  error: { text: "Error", tone: "danger" },
};

function memberState(m, suite) {
  const results = suite?.results ?? {};
  if (results[m.id]) return RESULT[results[m.id]] ?? { text: "—", tone: "muted" };
  if (suite?.status === "installing") {
    if (suite.current === m.id) return { text: "Instalando…", tone: "warn" };
    return m.installed
      ? { text: "Instalado", tone: "ok" }
      : { text: "En cola", tone: "muted" };
  }
  if (m.running) return { text: "Corriendo", tone: "ok" };
  if (m.installed) return { text: "Instalado", tone: "ok" };
  return { text: "Pendiente", tone: "muted" };
}

export function SuitePanel({ suite, services, readOnly = false, onInstall }) {
  const [busy, setBusy] = useState(false);
  const members = (services ?? []).filter((s) => s.suite);
  if (members.length === 0) return null;

  const status = suite?.status ?? "idle";
  const installing = status === "installing";
  const installedCount = members.filter(
    (m) => m.installed || ["installed", "skipped"].includes(suite?.results?.[m.id]),
  ).length;
  const allReady = installedCount === members.length;
  const firstRun = status === "idle" && installedCount === 0;

  async function handleInstall() {
    setBusy(true);
    try {
      await onInstall();
    } finally {
      setBusy(false);
    }
  }

  const overall = installing
    ? { text: "Instalando…", tone: "warn" }
    : status === "error"
      ? { text: "Con errores", tone: "danger" }
      : allReady
        ? { text: "Lista", tone: "ok" }
        : { text: `${installedCount}/${members.length}`, tone: "muted" };

  const buttonLabel = busy || installing
    ? "Instalando…"
    : firstRun
      ? "Instalar la suite"
      : allReady
        ? "Reinstalar"
        : "Completar instalación";

  return (
    <div className={`card suite ${firstRun ? "suite--hero" : ""}`}>
      <div className="suite__head">
        <div>
          <div className="suite__title">
            {firstRun ? "Dale un nuevo propósito a este dispositivo" : "Suite Lazarus"}
          </div>
          <div className="suite__sub">
            {firstRun
              ? "Instala todo lo necesario de una sola vez: bloqueo de anuncios, descargas y acceso remoto seguro."
              : "El paquete de servicios que revive tu dispositivo."}
          </div>
        </div>
        <span className={`pill pill--${overall.tone}`}>{overall.text}</span>
      </div>

      <ul className="suite__list">
        {members.map((m) => {
          const st = memberState(m, suite);
          return (
            <li className="suite__item" key={m.id}>
              <div className="suite__item-info">
                <span className="suite__item-name">{m.name}</span>
                <span className="suite__item-desc">{m.description}</span>
              </div>
              <span className={`pill pill--${st.tone}`}>{st.text}</span>
            </li>
          );
        })}
      </ul>

      {readOnly ? (
        <p className="hint">
          La instalación requiere el agente corriendo en el dispositivo (Termux).
        </p>
      ) : (
        <div className="suite__actions">
          {!allReady || firstRun ? (
            <button
              className="btn"
              onClick={handleInstall}
              disabled={busy || installing}
            >
              {buttonLabel}
            </button>
          ) : (
            <span className="hint">
              Todo listo. Gestiona cada servicio en la sección Servicios.
            </span>
          )}
        </div>
      )}
    </div>
  );
}
