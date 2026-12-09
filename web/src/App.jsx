import { useCallback, useEffect, useState } from "react";
import { useLazarus } from "./api/useLazarus.js";
import { computeReadiness } from "./api/readiness.js";
import { FilesPanel } from "./components/FilesPanel.jsx";
import { Toasts } from "./components/Alerts.jsx";
import { Login } from "./components/Login.jsx";
import {
  Logo,
  IconLogout,
  IconHome,
  IconDownload,
  IconFolder,
  IconMedia,
  IconSettings,
} from "./components/icons.jsx";
import { HomeView } from "./views/HomeView.jsx";
import { DownloadsView } from "./views/DownloadsView.jsx";
import { MediaView } from "./views/MediaView.jsx";
import { SettingsView } from "./views/SettingsView.jsx";

const TOKEN_KEY = "lazarus_token";

/** Toma el token del enlace de acceso directo (?token=) si viene en la URL. */
function readInitialToken() {
  const fromUrl = new URLSearchParams(window.location.search).get("token");
  if (fromUrl) {
    localStorage.setItem(TOKEN_KEY, fromUrl);
    window.history.replaceState({}, "", window.location.pathname);
    return fromUrl;
  }
  return localStorage.getItem(TOKEN_KEY) || "";
}

export default function App() {
  const [token, setToken] = useState(readInitialToken);
  const [authRequired, setAuthRequired] = useState(null);
  const [disconnected, setDisconnected] = useState(false);
  const [retry, setRetry] = useState(0);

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
  return (
    <Dashboard token={token} onLogout={handleLogout} openMode={!token} />
  );
}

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
  const [mediaTab, setMediaTab] = useState("fotos");
  const [settingsTab, setSettingsTab] = useState("ajustes");

  const setView = useCallback((next) => {
    if (next === viewFromHash()) {
      setViewState(next);
      return;
    }
    window.history.pushState({ view: next }, "", `#/${next}`);
    setViewState(next);
  }, []);

  useEffect(() => {
    const onPop = () => setViewState(viewFromHash());
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (!window.location.hash) {
      window.history.replaceState({ view }, "", `#/${view}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function revealInFiles(filesPath) {
    const parts = (filesPath || "").split("/").filter(Boolean);
    const highlight = parts.pop() || "";
    setFilesTarget({ path: parts.join("/"), highlight, nonce: Date.now() });
    setView("archivos");
  }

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
    organizeLibrary,
    acquireWakeLock,
    addDownload,
    addTorrentFile,
    controlDownload,
    dismissToast,
    clearAlerts,
  } = useLazarus(token);

  const isAdb = snapshot?.mode === "adb";
  const isMock = snapshot?.mode === "mock";
  const isReadOnly = isAdb || isMock;
  const readiness = computeReadiness(snapshot?.persistence);
  const services = (snapshot?.services ?? []).map((s) =>
    jobs[s.id] ? { ...s, ...jobs[s.id] } : s,
  );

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
        <HomeView
          snapshot={snapshot}
          services={services}
          isAdb={isAdb}
          isMock={isMock}
          onClearAlerts={clearAlerts}
          onOpenDownloads={() => setView("descargas")}
          onOpenNas={() => setView("archivos")}
          onOpenServices={() => openSettingsTab("servicios")}
          onOpenGallery={() => {
            setMediaTab("fotos");
            setView("multimedia");
          }}
        />
      )}

      {view === "descargas" && (
        <DownloadsView
          snapshot={snapshot}
          onAdd={addDownload}
          onAddFile={addTorrentFile}
          onControl={controlDownload}
          onReveal={revealInFiles}
        />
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
        <MediaView
          token={token}
          snapshot={snapshot}
          connected={connected}
          mediaTab={mediaTab}
          onSelectTab={setMediaTab}
          onScan={scanJellyfin}
          onOrganize={organizeLibrary}
        />
      )}

      {view === "ajustes" && (
        <SettingsView
          token={token}
          snapshot={snapshot}
          connected={connected}
          settingsTab={settingsTab}
          onSelectTab={setSettingsTab}
          readiness={readiness}
          suite={suite}
          services={services}
          isReadOnly={isReadOnly}
          onInstallSuite={installSuite}
          onInstallService={installService}
          onControlService={controlService}
          onConnectTailscale={connectTailscale}
          onAcquireWakeLock={acquireWakeLock}
        />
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
