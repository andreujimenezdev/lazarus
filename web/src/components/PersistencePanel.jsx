import { useState } from "react";
import { formatUptime } from "../api/format.js";
import { IconCheck, IconBan, IconWarning, IconDash } from "./icons.jsx";

/**
 * Pasos exactos anti-mata-procesos por capa de fabricante. `tag` controla el
 * color del distintivo (lo agresiva que es la marca). `key` coincide con el
 * slug de dontkillmyapp.com salvo "general".
 */
const COLOROS_STEPS = [
  "Ajustes → Batería → (consumo) → Termux → permite la actividad en segundo plano (no optimizar).",
  "Ajustes → Apps → Inicio automático (Auto-launch): activa Termux.",
  "En Recientes, mantén Termux y fíjala con el candado.",
];
const EMUI_STEPS = [
  "Ajustes → Batería → Inicio de apps → Termux → Gestionar manualmente.",
  "Activa las tres: inicio automático, inicio secundario y ejecución en segundo plano.",
  "Ajustes → Batería → quita Termux de la optimización.",
];
const STOCK_STEPS = [
  "Ajustes → Apps → Termux → Batería → Sin restricciones.",
  "En Recientes, fija Termux para que no la cierre el sistema.",
];

const VENDOR_GUIDE = {
  xiaomi: {
    name: "Xiaomi · HyperOS / MIUI",
    tag: "limitada",
    note: "muy agresivo",
    steps: [
      "Ajustes → Apps → Termux → Ahorro de batería → Sin restricciones.",
      "Ajustes → Apps → Termux → Inicio automático (Autostart): activado.",
      "En Recientes, desliza Termux hacia abajo y pulsa el candado.",
    ],
  },
  samsung: {
    name: "Samsung · One UI",
    tag: "buena",
    note: "manejable",
    steps: [
      "Ajustes → Apps → Termux → Batería → Sin restricciones.",
      "Ajustes → Batería → desactiva 'Poner en suspensión apps no usadas' (o añade Termux a 'Apps que nunca se suspenden').",
    ],
  },
  oppo: { name: "Oppo · ColorOS", tag: "limitada", note: "muy agresivo", steps: COLOROS_STEPS },
  oneplus: { name: "OnePlus · OxygenOS/ColorOS", tag: "limitada", note: "muy agresivo", steps: COLOROS_STEPS },
  realme: { name: "Realme · realme UI", tag: "limitada", note: "muy agresivo", steps: COLOROS_STEPS },
  vivo: {
    name: "vivo · Funtouch / OriginOS",
    tag: "limitada",
    note: "muy agresivo",
    steps: [
      "Ajustes → Batería → Consumo en segundo plano alto → permite Termux.",
      "Ajustes → más ajustes → Permisos → Inicio automático: activa Termux.",
      "En Recientes, fija Termux con el candado.",
    ],
  },
  honor: { name: "Honor · MagicOS", tag: "limitada", note: "muy agresivo", steps: EMUI_STEPS },
  huawei: { name: "Huawei · EMUI", tag: "limitada", note: "muy agresivo", steps: EMUI_STEPS },
  motorola: { name: "Motorola · casi stock", tag: "buena", note: "amable", steps: STOCK_STEPS },
  google: { name: "Google Pixel · Android puro", tag: "excelente", note: "ideal", steps: STOCK_STEPS },
  nokia: { name: "Nokia · Android puro", tag: "buena", note: "amable", steps: STOCK_STEPS },
  sony: { name: "Sony · Xperia", tag: "buena", note: "amable", steps: STOCK_STEPS },
  asus: {
    name: "Asus · ZenUI",
    tag: "buena",
    note: "manejable",
    steps: [
      "Ajustes → Apps → Termux → Batería → Sin restricciones.",
      "Abre el 'Mobile Manager' / 'Auto-start manager' y permite Termux.",
    ],
  },
  general: {
    name: "Tu dispositivo",
    tag: "buena",
    note: "genérico",
    steps: [
      "Ajustes → Apps → Termux → Batería → Sin restricciones (o equivalente).",
      "Busca 'Inicio automático' / 'Autostart' y activa Termux si existe.",
      "En Recientes, fija Termux para que el sistema no la cierre.",
    ],
  },
};

function VendorGuide({ vendor }) {
  const guide = VENDOR_GUIDE[vendor.key] || VENDOR_GUIDE.general;
  const device = [vendor.manufacturer, vendor.model].filter(Boolean).join(" · ");
  const dkma =
    vendor.key === "general"
      ? "https://dontkillmyapp.com"
      : `https://dontkillmyapp.com/${vendor.key}`;
  return (
    <div className="vendor">
      <div className="vendor__head">
        <span className="vendor__title">{guide.name}</span>
        <span className={`tag tag--${guide.tag}`}>{guide.note}</span>
      </div>
      {device && <div className="vendor__device">{device}</div>}
      <p className="vendor__intro">
        Pasos para que Android no mate Lazarus en tu marca:
      </p>
      <ol className="vendor__steps">
        {guide.steps.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ol>
      <a
        className="btn btn--ghost btn--sm"
        href={dkma}
        target="_blank"
        rel="noreferrer"
      >
        Guía detallada para tu marca ↗
      </a>
    </div>
  );
}

/**
 * "Doctor" de persistencia: muestra qué defensas contra el matado de procesos de
 * Android están activas y guía para completar las que no se pueden verificar
 * desde dentro de Termux (optimización de batería, Phantom Process Killer).
 */
function Row({ state, title, children }) {
  const Cmp =
    state === "ok"
      ? IconCheck
      : state === "bad"
        ? IconBan
        : state === "warn"
          ? IconWarning
          : IconDash;
  return (
    <li className={`pcheck pcheck--${state}`}>
      <span className={`pcheck__icon pcheck__icon--${state}`} aria-hidden="true">
        <Cmp size={18} />
      </span>
      <div className="pcheck__body">
        <div className="pcheck__title">{title}</div>
        <div className="pcheck__detail">{children}</div>
      </div>
    </li>
  );
}

export function PersistencePanel({ persistence, onWakeLock }) {
  const [wake, setWake] = useState({ busy: false, msg: null, error: false });
  if (!persistence) return null;

  if (!persistence.isTermux) {
    return (
      <div className="card persistence">
        <p className="hint">
          La persistencia solo aplica en el dispositivo (Termux). En modo
          desarrollo en PC no hay nada que vigilar. El agente lleva activo{" "}
          {formatUptime(persistence.agentUptime)}.
        </p>
      </div>
    );
  }

  const phantom = persistence.phantomMonitor?.state;
  const phantomState =
    phantom === "disabled" || phantom === "na"
      ? "ok"
      : phantom === "enabled"
        ? "bad"
        : "warn";

  async function handleWake() {
    setWake({ busy: true, msg: null, error: false });
    try {
      await onWakeLock();
      setWake({ busy: false, msg: "Wake lock activado", error: false });
    } catch (err) {
      setWake({ busy: false, msg: err.message, error: true });
    }
  }

  return (
    <div className="card persistence">
      {persistence.vendor && <VendorGuide vendor={persistence.vendor} />}
      <ul className="pcheck-list">
        <Row
          state={persistence.serviceConfigured ? "ok" : "bad"}
          title="Auto-reinicio (termux-services)"
        >
          {persistence.serviceConfigured
            ? "El agente está supervisado: se reinicia solo si se cae."
            : "No configurado. Reinstala con install.sh para activarlo."}
        </Row>

        <Row
          state={persistence.bootConfigured ? "ok" : "warn"}
          title="Arranque al encender (Termux:Boot)"
        >
          {persistence.bootConfigured
            ? "Hay scripts de arranque. Recuerda abrir la app Termux:Boot una vez."
            : "Instala la app Termux:Boot desde F-Droid y ábrela una vez."}
        </Row>

        <Row state={phantomState} title="Phantom Process Killer (Android 12+)">
          {phantom === "na" &&
            "No aplica: tu Android es anterior al 12, no existe este asesino de procesos."}
          {phantom === "disabled" &&
            "Desactivado. Android no matará los servicios."}
          {phantomState === "bad" && (
            <>
              Activado: Android matará los servicios. Desactívalo con{" "}
              <code>install/setup-adb.ps1</code> (PC) o Shizuku.
            </>
          )}
          {phantomState === "warn" && (
            <>
              No verificable. Por seguridad, desactívalo con{" "}
              <code>install/setup-adb.ps1</code> (PC) o Shizuku. Ver{" "}
              <code>docs/persistencia.md</code>.
            </>
          )}
        </Row>

        <Row
          state={persistence.termuxApi ? "ok" : "warn"}
          title="Wake lock de CPU"
        >
          {persistence.termuxApi ? (
            <>
              Evita el sueño profundo de la CPU.{" "}
              <button
                className="btn btn--ghost btn--sm"
                onClick={handleWake}
                disabled={wake.busy}
              >
                {wake.busy ? "Activando…" : "Activar wake lock"}
              </button>
              {wake.msg && (
                <span className={wake.error ? "pcheck__err" : "pcheck__ok"}>
                  {" "}
                  {wake.msg}
                </span>
              )}
            </>
          ) : (
            "Instala el paquete termux-api para poder fijar el wake lock."
          )}
        </Row>

        <Row state="warn" title="Optimización de batería">
          No verificable desde aquí. Sigue los{" "}
          <strong>pasos de tu fabricante</strong> de arriba para dejar Termux{" "}
          <strong>Sin restricciones</strong> y con inicio automático.
        </Row>
      </ul>

      <p className="persistence__foot">
        {persistence.arch === "arm"
          ? "32 bits (arm)"
          : persistence.arch === "arm64"
            ? "64 bits (arm64)"
            : persistence.arch}
        {persistence.androidSdk ? ` · Android SDK ${persistence.androidSdk}` : ""} ·
        agente activo {formatUptime(persistence.agentUptime)} · dispositivo
        encendido {formatUptime(persistence.deviceUptime)}
      </p>
    </div>
  );
}
