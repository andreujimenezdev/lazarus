import { useCallback, useEffect, useState } from "react";
import { useLazarus } from "./api/useLazarus.js";
import { formatBytes, formatUptime } from "./api/format.js";
import { StatCard } from "./components/StatCard.jsx";
import { BatteryCard } from "./components/BatteryCard.jsx";
import { ServiceCard } from "./components/ServiceCard.jsx";
import { Sparkline } from "./components/Sparkline.jsx";
import { DownloadsPanel } from "./components/DownloadsPanel.jsx";
import { FilesPanel } from "./components/FilesPanel.jsx";
import { GalleryPanel } from "./components/GalleryPanel.jsx";
import { MediaPanel } from "./components/MediaPanel.jsx";
import { LauncherPanel } from "./components/LauncherPanel.jsx";
import {
  Logo,
  IconLogout,
  IconShield,
  IconHome,
  IconDownload,
  IconFolder,
  IconMedia,
  IconSettings,
} from "./components/icons.jsx";
import { SuitePanel } from "./components/SuitePanel.jsx";
import { RemotePanel } from "./components/RemotePanel.jsx";
import { OnboardingPanel } from "./components/OnboardingPanel.jsx";
import { computeReadiness } from "./api/readiness.js";
import { SettingsPanel } from "./components/SettingsPanel.jsx";
import { AlertsPanel, Toasts } from "./components/Alerts.jsx";
import { Login } from "./components/Login.jsx";
import { DownloadsSkeleton, CardGridSkeleton } from "./components/States.jsx";

const TOKEN_KEY = "lazarus_token";

/** Toma el token del enlace de acceso directo (?token=) si viene en la URL. */
function readInitialToken() {
  const fromUrl = new URLSearchParams(window.location.search).get("token");
  if (fromUrl) {
    localStorage.setItem(TOKEN_KEY, fromUrl);
    // Limpia el token de la barra de direcciones para no dejarlo a la vista.
    window.history.replaceState({}, "", window.location.pathname);
    return fromUrl;
  }
  return localStorage.getItem(TOKEN_KEY) || "";
}

export default function App() {
  const [token, setToken] = useState(readInitialToken);
  // null = aún comprobando; true = hace falta token (login); false = modo abierto
  // (red local de confianza, el agente no pide token).
  const [authRequired, setAuthRequired] = useState(null);
  // true = no se ha podido hablar con el agente (caído/inaccesible). Es distinto
  // de "hace falta token": NO pedimos token, mostramos reconexión.
  const [disconnected, setDisconnected] = useState(false);
  const [retry, setRetry] = useState(0);

  // Sin token guardado, preguntamos al agente si esta red necesita autenticarse.
  // Desde loopback/LAN privada responde authRequired:false y entramos directos.
  // Si la propia petición falla (agente caído), marcamos desconexión en lugar de
  // pedir token: el login de token SOLO aparece si el agente responde que sí hace
  // falta autenticarse (acceso remoto).
  useEffect(() => {
    if (token) return undefined;
    let alive = true;
    setDisconnected(false);
    fetch("/api/health", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((h) => {
        if (!alive) return;
        if (!h) {
          setDisconnected(true);
          return;
        }
        setAuthRequired(h.authRequired !== false);
      })
      .catch(() => {
        if (alive) setDisconnected(true);
      });
    return () => {
      alive = false;
    };
  }, [token, retry]);

  // Reintentos automáticos cada 4s mientras no haya conexión, para que el panel
  // entre solo en cuanto el agente vuelva a estar disponible.
  useEffect(() => {
    if (token || !disconnected) return undefined;
    const id = setInterval(() => setRetry((n) => n + 1), 4000);
    return () => clearInterval(id);
  }, [token, disconnected]);

  function handleAuth(t) {
    localStorage.setItem(TOKEN_KEY, t);
    setToken(t);
  }

  function handleLogout() {
    localStorage.removeItem(TOKEN_KEY);
    setAuthRequired(null);
    setDisconnected(false);
    setToken("");
  }

  if (!token && disconnected) {
    return (
      <Disconnected
        onRetry={() => setRetry((n) => n + 1)}
        hasToken={Boolean(localStorage.getItem(TOKEN_KEY))}
      />
    );
  }
  if (!token && authRequired === null) {
    return (
      <div className="loading">
        <span className="spinner" aria-hidden="true" />
        Conectando con el agente…
      </div>
    );
  }
  if (!token && authRequired) return <Login onAuth={handleAuth} />;
  // token presente, o modo abierto (token "" que el agente acepta en local).
  return (
    <Dashboard token={token} onLogout={handleLogout} openMode={!token} />
  );
}

/**
 * Pantalla de "sin conexión con el agente". Se muestra cuando /api/health no
 * responde (agente caído o no arrancado). NO pide token: ofrece reintentar y,
 * si existe un token guardado de una sesión remota previa, entrar con él.
 */
function Disconnected({ onRetry, hasToken }) {
  return (
    <div className="reconnect">
      <div className="reconnect__icon" aria-hidden="true">⏁</div>
      <h2 className="reconnect__title">Sin conexión con el agente</h2>
      <p className="reconnect__hint">
        El servidor Lazarus no responde en este dispositivo. Suele significar que
        Termux (y por tanto el agente) se ha cerrado. Abre Termux para reanudarlo y
        este panel entrará solo.
      </p>
      <button className="btn btn--block" onClick={onRetry}>
        Reintentar ahora
      </button>
      {hasToken && (
        <a className="reconnect__link" href="#login" onClick={onRetry}>
          Tengo un token de acceso remoto
        </a>
      )}
    </div>
  );
}

/** Traduce la carga media (loadavg) a una etiqueta legible relativa a núcleos. */
function describeCpu(system) {
  const cores = system.cores || 1;
  const load = system.loadavg?.[0] ?? 0;
  if (!load) return `${cores} ${cores === 1 ? "núcleo" : "núcleos"}`;
  const ratio = load / cores;
  const label =
    ratio > 1 ? "carga alta" : ratio > 0.7 ? "carga media" : "carga baja";
  return `${cores} ${cores === 1 ? "núcleo" : "núcleos"} · ${label}`;
}

// Vistas principales (una por pestaña de la barra inferior) + alias legados
// que se mapean a las nuevas para que los enlaces profundos antiguos sigan
// funcionando.
const VIEWS = ["inicio", "descargas", "archivos", "multimedia", "ajustes"];
const LEGACY_VIEW = {
  launcher: "inicio",
  dashboard: "inicio",
  gallery: "multimedia",
  onboarding: "ajustes",
  settings: "ajustes",
};
function viewFromHash() {
  const h = (window.location.hash || "").replace(/^#\/?/, "");
  const mapped = LEGACY_VIEW[h] || h;
  return VIEWS.includes(mapped) ? mapped : "inicio";
}

function Dashboard({ token, onLogout, openMode = false }) {
  const [view, setViewState] = useState(viewFromHash);
  const [filesTarget, setFilesTarget] = useState(null);

  // Navegación con historial: cada cambio de vista añade una entrada en el
  // navegador, de modo que sus flechas atrás/adelante (y el botón atrás del
  // móvil) se mueven entre vistas de Lazarus en lugar de salir de la app.
  const setView = useCallback((next) => {
    if (next === viewFromHash()) {
      setViewState(next);
      return;
    }
    window.history.pushState({ view: next }, "", `#/${next}`);
    setViewState(next);
  }, []);

  // Refleja en la UI los saltos del historial (flechas del navegador).
  useEffect(() => {
    const onPop = () => setViewState(viewFromHash());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Deja una entrada inicial coherente si se entra sin hash.
  useEffect(() => {
    if (!window.location.hash) {
      window.history.replaceState({ view }, "", `#/${view}`);
    }
    // Solo al montar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sub-pestaña activa dentro de Multimedia (Fotos / Jellyfin) y de Ajustes
  // (Ajustes / Servicios / Puesta a punto). Cada pestaña de la barra inferior
  // aísla su contenido para no obligar a scroll sobre todo el panel a la vez.
  const [mediaTab, setMediaTab] = useState("fotos");
  const [settingsTab, setSettingsTab] = useState("ajustes");
  // Despliegue del detalle completo de Sistema dentro de Inicio (oculto por
  // defecto para que el arranque del panel sea ligero y sin scroll).
  const [showSystemDetail, setShowSystemDetail] = useState(false);

  // Lleva el explorador a la carpeta que contiene el elemento descargado y lo
  // resalta. `filesPath` es la ruta del contenido relativa a la raíz del NAS.
  function revealInFiles(filesPath) {
    const parts = (filesPath || "").split("/").filter(Boolean);
    const highlight = parts.pop() || "";
    setFilesTarget({ path: parts.join("/"), highlight, nonce: Date.now() });
    setView("archivos");
  }

  // Atajo usado desde los tiles de Inicio y desde los avisos: abre una pestaña
  // concreta de Ajustes (p. ej. Servicios) de golpe.
  function openSettingsTab(tab) {
    setSettingsTab(tab);
    setView("ajustes");
  }

  const {
    snapshot,
    jobs,
    toasts,
    suite,
    connected,
    installService,
    controlService,
    installSuite,
    connectTailscale,
    scanJellyfin,
    acquireWakeLock,
    addDownload,
    addTorrentFile,
    controlDownload,
    dismissToast,
    clearAlerts,
  } = useLazarus(token);
  const system = snapshot?.system;
  const battery = snapshot?.battery;
  const history = snapshot?.history;
  const downloads = snapshot?.downloads;
  const media = snapshot?.media;
  const remote = snapshot?.remote;
  const persistence = snapshot?.persistence;
  const guardian = snapshot?.guardian;
  const isAdb = snapshot?.mode === "adb";

  // Semáforo de puesta a punto: si hay requisitos sin resolver, avisamos en la
  // barra superior para empujar al usuario hacia el asistente de onboarding.
  const readiness = computeReadiness(persistence);

  // La temperatura del SoC requiere root en Android 12+. Si no está, mostramos
  // la de la batería como aproximación, con su etiqueta y umbral adecuados.
  const hasSocTemp = typeof system?.cpuTemp === "number";
  const tempValue = hasSocTemp ? system.cpuTemp : (battery?.temperature ?? null);
  const tempSource = hasSocTemp ? "SoC / CPU" : "Batería";
  const tempLimit = hasSocTemp ? 60 : 45;
  const services = (snapshot?.services ?? []).map((s) =>
    jobs[s.id] ? { ...s, ...jobs[s.id] } : s,
  );

  // La media de carga (loadavg) es jerga; la traducimos a una etiqueta legible
  // relativa al número de núcleos. Si no hay dato (p.ej. Windows), no se muestra.
  const cpuSub = system ? describeCpu(system) : "";

  // Resumen compacto de Sistema para Inicio: cuatro métricas clave de un golpe.
  const sysCells = system
    ? [
        {
          label: "CPU",
          value: `${system.cpu.percent}%`,
          pct: system.cpu.percent,
          tone: system.cpu.percent > 85 ? "danger" : "",
        },
        {
          label: "Memoria",
          value: `${system.memory.percent}%`,
          pct: system.memory.percent,
          tone: system.memory.percent > 90 ? "danger" : "",
        },
        {
          label: "Temp.",
          value: typeof tempValue === "number" ? `${tempValue}°` : "—",
          pct:
            typeof tempValue === "number"
              ? Math.min(100, Math.round((tempValue / (tempLimit + 20)) * 100))
              : null,
          tone:
            typeof tempValue === "number" && tempValue >= tempLimit
              ? "danger"
              : "",
        },
        {
          label: "Batería",
          value:
            typeof battery?.percent === "number" ? `${battery.percent}%` : "—",
          pct: battery?.percent ?? null,
          tone:
            typeof battery?.percent === "number" && battery.percent <= 15
              ? "danger"
              : "",
        },
      ]
    : [];

  const tabs = [
    { id: "inicio", label: "Inicio", icon: <IconHome size={22} /> },
    { id: "descargas", label: "Descargas", icon: <IconDownload size={22} /> },
    { id: "archivos", label: "Archivos", icon: <IconFolder size={22} /> },
    { id: "multimedia", label: "Multimedia", icon: <IconMedia size={22} /> },
    { id: "ajustes", label: "Ajustes", icon: <IconSettings size={22} /> },
  ];

  return (
    <div className="app">
      <header className="topbar">
        <Logo markSize={34} />
        <span
          className={`topbar__status topbar__status--${connected ? "ok" : "danger"}`}
          title={connected ? "Conectado al agente" : "Sin conexión con el agente"}
        >
          <span className="topbar__dot" aria-hidden="true" />
          {connected ? "Conectado" : "Sin conexión"}
        </span>
        {!openMode && (
          <button
            className="topbar__btn topbar__btn--icon"
            onClick={onLogout}
            title="Salir"
            aria-label="Salir"
          >
            <IconLogout size={16} />
          </button>
        )}
      </header>

      {view === "inicio" && (
        <main className="content">
          {isAdb && (
            <div className="banner">
              <strong>Modo demo ADB</strong> — métricas reales de{" "}
              {system?.hostname} leídas por ADB desde tu PC. La instalación de
              servicios requiere el agente instalado en el dispositivo (Termux).
            </div>
          )}

          {snapshot?.alerts?.length > 0 && (
            <section className="home-alerts">
              <h2 className="section-title">Alertas</h2>
              <AlertsPanel alerts={snapshot.alerts} onClear={clearAlerts} />
            </section>
          )}

          {system && (
            <section className="sysstrip-wrap">
              <div className="sysstrip">
                {sysCells.map((c) => (
                  <div
                    className={`sysstrip__cell ${c.tone ? `sysstrip__cell--${c.tone}` : ""}`}
                    key={c.label}
                  >
                    <span className="sysstrip__label">{c.label}</span>
                    <span className="sysstrip__value">{c.value}</span>
                    {typeof c.pct === "number" && (
                      <span className="sysstrip__bar" aria-hidden="true">
                        <span
                          className="sysstrip__fill"
                          style={{ width: `${Math.max(2, Math.min(100, c.pct))}%` }}
                        />
                      </span>
                    )}
                  </div>
                ))}
              </div>
              <button
                className="btn btn--ghost btn--sm sysstrip__detail"
                onClick={() => setShowSystemDetail((v) => !v)}
                aria-expanded={showSystemDetail}
                type="button"
              >
                {showSystemDetail ? "Ocultar detalle" : "Ver detalle del sistema"}
              </button>
            </section>
          )}

          {showSystemDetail && system && (
            <section className="sys-detail">
              <div className="grid">
                <StatCard
                  label="CPU"
                  value={`${system.cpu.percent}%`}
                  percent={system.cpu.percent}
                  sub={cpuSub}
                  tone={system.cpu.percent > 85 ? "danger" : "default"}
                />
                <StatCard
                  label="Memoria"
                  value={`${system.memory.percent}%`}
                  percent={system.memory.percent}
                  sub={`${formatBytes(system.memory.used)} / ${formatBytes(system.memory.total)}`}
                  tone={system.memory.percent > 90 ? "danger" : "default"}
                />
                <StatCard
                  label="Almacenamiento"
                  value={system.storage ? `${system.storage.percent}%` : "—"}
                  percent={system.storage?.percent}
                  sub={
                    system.storage
                      ? `${formatBytes(system.storage.used)} / ${formatBytes(system.storage.total)}`
                      : "No disponible"
                  }
                />
                <StatCard
                  label="Temperatura"
                  value={
                    typeof tempValue === "number" ? `${tempValue}°C` : "—"
                  }
                  tone={
                    typeof tempValue === "number" && tempValue >= tempLimit
                      ? "danger"
                      : "default"
                  }
                  sub={tempSource}
                />
              </div>
              <p className="muted-line">
                {system.hostname} · {system.platform} · activo desde hace{" "}
                {formatUptime(system.uptime)}
              </p>

              {history && (
                <>
                  <h3 className="section-title section-title--sm">Histórico</h3>
                  <div className="grid">
                    <Sparkline
                      label="CPU"
                      data={history.cpu}
                      max={100}
                      unit="%"
                      color="#34d399"
                    />
                    <Sparkline
                      label="Memoria"
                      data={history.memory}
                      max={100}
                      unit="%"
                      color="#22d3ee"
                    />
                    <Sparkline
                      label="Temperatura"
                      data={history.temp}
                      unit="°C"
                      color="#fbbf24"
                    />
                    <Sparkline
                      label="Batería"
                      data={history.battery}
                      max={100}
                      unit="%"
                      color="#a78bfa"
                    />
                  </div>
                </>
              )}

              <h3 className="section-title section-title--sm">Batería</h3>
              <BatteryCard battery={battery} />
            </section>
          )}

          <section>
            <h2 className="section-title">Inicio</h2>
            <LauncherPanel
              services={services}
              media={media}
              onOpenDownloads={() => setView("descargas")}
              onOpenNas={() => setView("archivos")}
              onOpenServices={() => openSettingsTab("servicios")}
              onOpenGallery={() => {
                setMediaTab("fotos");
                setView("multimedia");
              }}
            />
          </section>
        </main>
      )}

      {view === "descargas" && (
        <main className="content">
          {!snapshot ? (
            <DownloadsSkeleton />
          ) : (
            <>
              {guardian?.holding && (
                <div className="banner banner--warn">
                  <strong className="inline-ico">
                    <IconShield size={15} /> Guardián activo
                  </strong>{" "}
                  — descargas en pausa automática ({guardian.reason}). Se
                  reanudarán al volver a condiciones seguras.
                </div>
              )}
              <section>
                <h2 className="section-title">
                  Descargas
                  {guardian?.enabled && (
                    <span
                      className={`pill pill--${guardian.holding ? "warn" : "ok"} pill--inline inline-ico`}
                    >
                      <IconShield size={13} />{" "}
                      {guardian.holding ? "Protegiendo" : "Vigilando"}
                    </span>
                  )}
                </h2>
                <DownloadsPanel
                  downloads={downloads}
                  onAdd={addDownload}
                  onAddFile={addTorrentFile}
                  onControl={controlDownload}
                  onReveal={revealInFiles}
                />
              </section>
            </>
          )}
        </main>
      )}

      {view === "archivos" && (
        <main className="content">
          <section>
            <h2 className="section-title">Archivos</h2>
            <FilesPanel token={token} target={filesTarget} />
          </section>
        </main>
      )}

      {view === "multimedia" && (
        <main className="content">
          <nav className="subtabs" aria-label="Secciones de multimedia">
            {[
              ["fotos", "Fotos"],
              ["jellyfin", "Jellyfin"],
            ].map(([tab, label]) => (
              <button
                key={tab}
                className={`btn btn--ghost btn--sm subtab ${mediaTab === tab ? "subtab--active" : ""}`}
                onClick={() => setMediaTab(tab)}
                aria-pressed={mediaTab === tab}
                type="button"
              >
                {label}
              </button>
            ))}
          </nav>

          {mediaTab === "fotos" && (
            <section>
              <h2 className="section-title">Fotos</h2>
              <GalleryPanel token={token} />
            </section>
          )}

          {mediaTab === "jellyfin" &&
            (!snapshot ? (
              <div className="loading">
                <span className="spinner" aria-hidden="true" />
                {connected
                  ? "Cargando multimedia…"
                  : "Conectando con el agente…"}
              </div>
            ) : media ? (
              <section>
                <h2 className="section-title">Multimedia</h2>
                <MediaPanel media={media} onScan={scanJellyfin} />
              </section>
            ) : (
              <p className="hint">Multimedia no disponible.</p>
            ))}
        </main>
      )}

      {view === "ajustes" && (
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
                  onClick={() => setSettingsTab(tab)}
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
                    readOnly={isAdb}
                    onInstall={installSuite}
                  />
                </section>

                <section>
                  <h2 className="section-title">Servicios</h2>
                  <div className="grid grid--services">
                    {services.map((s) => (
                      <ServiceCard
                        key={s.id}
                        service={s}
                        onInstall={installService}
                        onStart={(id) => controlService(id, "start")}
                        onStop={(id) => controlService(id, "stop")}
                        readOnly={isAdb}
                      />
                    ))}
                  </div>
                </section>

                {remote && (
                  <section>
                    <h2 className="section-title">Acceso remoto</h2>
                    <RemotePanel remote={remote} onConnect={connectTailscale} />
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
                      onClick={() => setSettingsTab("puesta")}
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
                  onWakeLock={acquireWakeLock}
                  services={services}
                  onManageServices={() => setSettingsTab("servicios")}
                  onInstallService={(id) => {
                    installService(id);
                    setSettingsTab("servicios");
                  }}
                  onStartService={(id) => controlService(id, "start")}
                  readOnly={isAdb}
                />
              </section>
            ))}
        </main>
      )}

      <footer className="footer">
        Lazarus · software libre para tu servidor doméstico
      </footer>

      <nav className="tabbar" aria-label="Navegación principal">
        {tabs.map((t) => {
          const isOn = view === t.id;
          return (
            <button
              key={t.id}
              className={`tabbar__btn ${isOn ? "tabbar__btn--active" : ""}`}
              onClick={() => setView(t.id)}
              aria-pressed={isOn}
              aria-current={isOn ? "page" : undefined}
              type="button"
            >
              <span className="tabbar__icon" aria-hidden="true">
                {t.icon}
              </span>
              <span className="tabbar__label">{t.label}</span>
            </button>
          );
        })}
      </nav>

      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
