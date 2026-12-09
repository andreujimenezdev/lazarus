import { useState } from "react";
import { formatBytes, formatUptime } from "../api/format.js";
import { StatCard } from "../components/StatCard.jsx";
import { BatteryCard } from "../components/BatteryCard.jsx";
import { Sparkline } from "../components/Sparkline.jsx";
import { LauncherPanel } from "../components/LauncherPanel.jsx";
import { AlertsPanel } from "../components/Alerts.jsx";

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

export function HomeView({
  snapshot,
  services,
  isAdb,
  isMock,
  onClearAlerts,
  onOpenDownloads,
  onOpenNas,
  onOpenServices,
  onOpenGallery,
}) {
  const [showSystemDetail, setShowSystemDetail] = useState(false);

  const system = snapshot?.system;
  const battery = snapshot?.battery;
  const history = snapshot?.history;
  const media = snapshot?.media;

  const hasSocTemp = typeof system?.cpuTemp === "number";
  const tempValue = hasSocTemp ? system.cpuTemp : (battery?.temperature ?? null);
  const tempSource = hasSocTemp ? "SoC / CPU" : "Batería";
  const tempLimit = hasSocTemp ? 60 : 45;
  const cpuSub = system ? describeCpu(system) : "";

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
            typeof battery?.level === "number" ? `${battery.level}%` : "—",
          pct: battery?.level ?? null,
          tone:
            typeof battery?.level === "number" && battery.level <= 15
              ? "danger"
              : "",
        },
      ]
    : [];

  return (
    <main className="content">
      {isAdb && (
        <div className="banner">
          <strong>Modo demo ADB</strong> — métricas reales de{" "}
          {system?.hostname} leídas por ADB desde tu PC. La instalación de
          servicios requiere el agente instalado en el dispositivo (Termux).
        </div>
      )}

      {isMock && (
        <div className="banner">
          <strong>Modo demo</strong> — datos simulados de un Android
          resucitado (métricas, batería, descargas y servicios) para probar
          el panel sin hardware conectado.
        </div>
      )}

      {snapshot?.alerts?.length > 0 && (
        <section className="home-alerts">
          <h2 className="section-title">Alertas</h2>
          <AlertsPanel alerts={snapshot.alerts} onClear={onClearAlerts} />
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
              value={typeof tempValue === "number" ? `${tempValue}°C` : "—"}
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
          onOpenDownloads={onOpenDownloads}
          onOpenNas={onOpenNas}
          onOpenServices={onOpenServices}
          onOpenGallery={onOpenGallery}
        />
      </section>
    </main>
  );
}
