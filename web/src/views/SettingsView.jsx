import { SettingsPanel } from "../components/SettingsPanel.jsx";
import { SuitePanel } from "../components/SuitePanel.jsx";
import { ServiceCard } from "../components/ServiceCard.jsx";
import { RemotePanel } from "../components/RemotePanel.jsx";
import { OnboardingPanel } from "../components/OnboardingPanel.jsx";
import { CardGridSkeleton } from "../components/States.jsx";

export function SettingsView({
  token,
  snapshot,
  connected,
  settingsTab,
  onSelectTab,
  readiness,
  suite,
  services,
  isReadOnly,
  onInstallSuite,
  onInstallService,
  onControlService,
  onConnectTailscale,
  onAcquireWakeLock,
}) {
  const remote = snapshot?.remote;
  const persistence = snapshot?.persistence;

  return (
    <main className="content">
      <nav className="subtabs" aria-label="Secciones de ajustes">
        {[
          ["ajustes", "Ajustes"],
          ["servicios", "Servicios"],
          ["puesta", "Puesta a punto"],
        ].map(([tab, label]) => {
          const isOn = settingsTab === tab;
          return (
            <button
              key={tab}
              className={`btn btn--ghost btn--sm subtab ${isOn ? "subtab--active" : ""}`}
              onClick={() => onSelectTab(tab)}
              aria-pressed={isOn}
              type="button"
            >
              {label}
              {tab === "puesta" &&
                readiness.applicable &&
                readiness.level !== "ok" && (
                  <span
                    className={`subtab__count subtab__count--${readiness.level === "bad" ? "warn" : "muted"}`}
                  >
                    !
                  </span>
                )}
            </button>
          );
        })}
      </nav>

      {settingsTab === "ajustes" && (
        <section>
          <h2 className="section-title">Ajustes</h2>
          <SettingsPanel token={token} />
        </section>
      )}

      {settingsTab === "servicios" &&
        (!snapshot ? (
          <CardGridSkeleton />
        ) : (
          <>
            <section>
              <SuitePanel
                suite={suite}
                services={services}
                readOnly={isReadOnly}
                onInstall={onInstallSuite}
              />
            </section>

            <section>
              <h2 className="section-title">Servicios</h2>
              <div className="grid grid--services">
                {services.map((s) => (
                  <ServiceCard
                    key={s.id}
                    service={s}
                    onInstall={onInstallService}
                    onStart={(id) => onControlService(id, "start")}
                    onStop={(id) => onControlService(id, "stop")}
                    readOnly={isReadOnly}
                  />
                ))}
              </div>
            </section>

            {remote && (
              <section>
                <h2 className="section-title">Acceso remoto</h2>
                <RemotePanel remote={remote} onConnect={onConnectTailscale} />
              </section>
            )}

            {persistence?.isTermux && readiness.level !== "ok" && (
              <div className="card setup-nudge">
                <p className="hint">
                  {readiness.level === "bad"
                    ? "Hay un requisito crítico sin resolver: Android puede cerrar Lazarus en segundo plano."
                    : "Quedan ajustes recomendados para que Android no cierre Lazarus con la pantalla apagada."}
                </p>
                <button
                  className="btn btn--primary btn--sm"
                  onClick={() => onSelectTab("puesta")}
                >
                  Abrir asistente de puesta a punto
                </button>
              </div>
            )}
          </>
        ))}

      {settingsTab === "puesta" &&
        (!snapshot ? (
          <div className="loading">
            <span className="spinner" aria-hidden="true" />
            {connected
              ? "Comprobando requisitos…"
              : "Conectando con el agente…"}
          </div>
        ) : (
          <section>
            <h2 className="section-title">Puesta a punto</h2>
            <OnboardingPanel
              persistence={persistence}
              onWakeLock={onAcquireWakeLock}
              services={services}
              onManageServices={() => onSelectTab("servicios")}
              onInstallService={(id) => {
                onInstallService(id);
                onSelectTab("servicios");
              }}
              onStartService={(id) => onControlService(id, "start")}
              readOnly={isReadOnly}
            />
          </section>
        ))}
    </main>
  );
}
