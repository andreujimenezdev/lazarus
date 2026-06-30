import { useCallback, useEffect, useRef, useState } from "react";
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
import { Logo, IconLogout, IconShield } from "./components/icons.jsx";
import { SuitePanel } from "./components/SuitePanel.jsx";
import { RemotePanel } from "./components/RemotePanel.jsx";
import { OnboardingPanel } from "./components/OnboardingPanel.jsx";
import { computeReadiness } from "./api/readiness.js";
import { SettingsPanel } from "./components/SettingsPanel.jsx";
import { AlertsPanel, Toasts } from "./components/Alerts.jsx";
import { Login } from "./components/Login.jsx";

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

  // Sin token guardado, preguntamos al agente si esta red necesita autenticarse.
  // Desde loopback/LAN privada responde authRequired:false y entramos directos.
  useEffect(() => {
    if (token) return undefined;
    let alive = true;
    fetch("/api/health")
      .then((r) => r.json())
      .then((h) => {
        if (alive) setAuthRequired(h?.authRequired !== false);
      })
      .catch(() => {
        if (alive) setAuthRequired(true);
      });
    return () => {
      alive = false;
    };
  }, [token]);

  function handleAuth(t) {
    localStorage.setItem(TOKEN_KEY, t);
    setToken(t);
  }

  function handleLogout() {
    localStorage.removeItem(TOKEN_KEY);
    setAuthRequired(null);
    setToken("");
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

// Vistas navegables y su correspondencia con el hash de la URL.
const NAV_VIEWS = ["launcher", "gallery", "dashboard", "onboarding", "settings"];
function viewFromHash() {
  const h = (window.location.hash || "").replace(/^#\/?/, "");
  return NAV_VIEWS.includes(h) ? h : "launcher";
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
  const filesRef = useRef(null);
  const downloadsRef = useRef(null);
  const servicesRef = useRef(null);

  // Cambia a la vista de panel y desplaza hasta una sección concreta. Damos un
  // pequeño margen para que el panel monte antes de hacer scroll.
  function gotoSection(ref) {
    setView("dashboard");
    setTimeout(
      () => ref.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
      60,
    );
  }

  // Lleva el explorador a la carpeta que contiene el elemento descargado y lo
  // resalta. `filesPath` es la ruta del contenido relativa a la raíz del NAS.
  function revealInFiles(filesPath) {
    const parts = (filesPath || "").split("/").filter(Boolean);
    const highlight = parts.pop() || "";
    setFilesTarget({ path: parts.join("/"), highlight, nonce: Date.now() });
    setView("dashboard");
    requestAnimationFrame(() =>
      filesRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }),
    );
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

  return (
    <div className="app">
      <header className="topbar">
        <Logo markSize={46} />
        <div className="topbar__right">
          <span className={`pill pill--${connected ? "ok" : "danger"}`}>
            {connected ? "Conectado" : "Sin conexión"}
          </span>
          <button
            className={`btn btn--ghost btn--sm ${view === "launcher" ? "btn--active" : ""}`}
            onClick={() => setView("launcher")}
          >
            Inicio
          </button>
          <button
            className={`btn btn--ghost btn--sm ${view === "gallery" ? "btn--active" : ""}`}
            onClick={() => setView("gallery")}
          >
            Fotos
          </button>
          <button
            className={`btn btn--ghost btn--sm ${view === "dashboard" ? "btn--active" : ""}`}
            onClick={() => setView("dashboard")}
          >
            Panel
          </button>
          <button
            className={`btn btn--ghost btn--sm nav-setup ${view === "onboarding" ? "btn--active" : ""}`}
            onClick={() => setView("onboarding")}
          >
            Puesta a punto
            {readiness.applicable && readiness.level !== "ok" && (
              <span
                className={`nav-dot nav-dot--${readiness.level}`}
                aria-label={
                  readiness.level === "bad"
                    ? "Requiere atención"
                    : "Ajustes pendientes"
                }
              />
            )}
          </button>
          <button
            className={`btn btn--ghost btn--sm ${view === "settings" ? "btn--active" : ""}`}
            onClick={() => setView("settings")}
          >
            Ajustes
          </button>
          {!openMode && (
            <button
              className="btn btn--ghost btn--sm btn--icon"
              onClick={onLogout}
              title="Salir"
              aria-label="Salir"
            >
              <IconLogout size={16} />
            </button>
          )}
        </div>
      </header>

      {view === "launcher" && (
        <main className="content">
          <section>
            <h2 className="section-title">Inicio</h2>
            <LauncherPanel
              services={services}
              media={media}
              onOpenDownloads={() => gotoSection(downloadsRef)}
              onOpenNas={() => gotoSection(filesRef)}
              onOpenServices={() => gotoSection(servicesRef)}
              onOpenGallery={() => setView("gallery")}
            />
          </section>
        </main>
      )}

      {view === "gallery" && (
        <main className="content">
          <section>
            <h2 className="section-title">Fotos</h2>
            <GalleryPanel token={token} />
          </section>
        </main>
      )}

      {view === "onboarding" && (
        <main className="content">
          <section>
            <h2 className="section-title">Puesta a punto</h2>
            {snapshot ? (
              <OnboardingPanel
                persistence={persistence}
                onWakeLock={acquireWakeLock}
                services={services}
                onManageServices={() => gotoSection(servicesRef)}
                onInstallService={(id) => {
                  installService(id);
                  gotoSection(servicesRef);
                }}
                onStartService={(id) => controlService(id, "start")}
                readOnly={isAdb}
              />
            ) : (
              <div className="loading">
                <span className="spinner" aria-hidden="true" />
                {connected ? "Comprobando requisitos…" : "Conectando con el agente…"}
              </div>
            )}
          </section>
        </main>
      )}

      {view === "settings" && (
        <main className="content">
          <section>
            <h2 className="section-title">Ajustes</h2>
            <SettingsPanel token={token} />
          </section>
        </main>
      )}

      {view === "dashboard" && !snapshot ? (
        <div className="loading">
          <span className="spinner" aria-hidden="true" />
          {connected ? "Cargando métricas…" : "Conectando con el agente…"}
        </div>
      ) : view === "dashboard" && snapshot ? (
        <main className="content">
          {isAdb && (
            <div className="banner">
              <strong>Modo demo ADB</strong> — métricas reales de{" "}
              {system?.hostname} leídas por ADB desde tu PC. La instalación de
              servicios requiere el agente instalado en el dispositivo (Termux).
            </div>
          )}

          <section>
            <SuitePanel
              suite={suite}
              services={services}
              readOnly={isAdb}
              onInstall={installSuite}
            />
          </section>

          {snapshot.alerts?.length > 0 && (
            <section>
              <h2 className="section-title">Alertas</h2>
              <AlertsPanel alerts={snapshot.alerts} onClear={clearAlerts} />
            </section>
          )}
          <section>
            <h2 className="section-title">Sistema</h2>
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
          </section>

          {history && (
            <section>
              <h2 className="section-title">Histórico</h2>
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
            </section>
          )}

          {guardian?.holding && (
            <div className="banner banner--warn">
              <strong className="inline-ico">
                <IconShield size={15} /> Guardián activo
              </strong>{" "}
              — descargas en pausa automática ({guardian.reason}). Se reanudarán
              al volver a condiciones seguras.
            </div>
          )}

          <section ref={downloadsRef}>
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

          <section ref={filesRef}>
            <h2 className="section-title">Archivos</h2>
            <FilesPanel token={token} target={filesTarget} />
          </section>

          {media && (
            <section>
              <h2 className="section-title">Multimedia</h2>
              <MediaPanel media={media} onScan={scanJellyfin} />
            </section>
          )}

          {remote && (
            <section>
              <h2 className="section-title">Acceso remoto</h2>
              <RemotePanel remote={remote} onConnect={connectTailscale} />
            </section>
          )}

          {persistence?.isTermux && readiness.level !== "ok" && (
            <section>
              <h2 className="section-title">Puesta a punto</h2>
              <div className="card setup-nudge">
                <p className="hint">
                  {readiness.level === "bad"
                    ? "Hay un requisito crítico sin resolver: Android puede cerrar Lazarus en segundo plano."
                    : "Quedan ajustes recomendados para que Android no cierre Lazarus con la pantalla apagada."}
                </p>
                <button
                  className="btn btn--primary btn--sm"
                  onClick={() => setView("onboarding")}
                >
                  Abrir asistente de puesta a punto
                </button>
              </div>
            </section>
          )}

          <section className="two-col">
            <div>
              <h2 className="section-title">Batería</h2>
              <BatteryCard battery={battery} />
            </div>
            <div ref={servicesRef}>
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
            </div>
          </section>
        </main>
      ) : null}

      <footer className="footer">
        Lazarus · software libre para tu servidor doméstico
      </footer>

      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
