import { useState } from "react";
import {
  IconCheck,
  IconInfo,
  IconWarning,
  IconBan,
  IconClose,
} from "./icons.jsx";

// Etiquetas legibles por nivel, en el orden de severidad que mostramos.
const LEVELS = [
  { key: "danger", label: "Críticas" },
  { key: "warn", label: "Avisos" },
  { key: "info", label: "Info" },
  { key: "ok", label: "OK" },
];

function fullDate(ts) {
  if (!ts) return "";
  try {
    return new Date(ts).toLocaleString("es-ES");
  } catch {
    return "";
  }
}

function timeAgo(ts) {
  if (!ts) return "";
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return "hace un momento";
  const m = Math.floor(s / 60);
  if (m < 60) return `hace ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `hace ${h} h`;
  return `hace ${Math.floor(h / 24)} d`;
}

function LevelIcon({ level }) {
  const Cmp =
    level === "ok"
      ? IconCheck
      : level === "warn"
        ? IconWarning
        : level === "danger"
          ? IconBan
          : IconInfo;
  return <Cmp size={17} />;
}

export function AlertsPanel({ alerts, onClear }) {
  const items = alerts ?? [];
  const [filter, setFilter] = useState("");

  const counts = items.reduce((acc, a) => {
    acc[a.level] = (acc[a.level] || 0) + 1;
    return acc;
  }, {});
  const present = LEVELS.filter((l) => counts[l.key]);
  const visible = filter ? items.filter((a) => a.level === filter) : items;

  return (
    <div className="card alerts">
      <div className="alerts__head">
        <span className="muted">
          {items.length === 0
            ? "Sin alertas recientes"
            : `${items.length} alerta${items.length === 1 ? "" : "s"} en el histórico`}
        </span>
        {items.length > 0 && (
          <button
            className="btn btn--ghost btn--sm"
            onClick={() => onClear(filter || undefined)}
            title={filter ? "Vaciar solo este tipo" : "Vaciar todo el histórico"}
          >
            {filter ? "Vaciar tipo" : "Vaciar todo"}
          </button>
        )}
      </div>

      {present.length > 0 && (
        <div className="alerts__filters">
          <button
            className={`chip ${filter === "" ? "chip--on" : ""}`}
            onClick={() => setFilter("")}
          >
            Todas <span className="chip__n">{items.length}</span>
          </button>
          {present.map((l) => (
            <button
              key={l.key}
              className={`chip chip--${l.key} ${filter === l.key ? "chip--on" : ""}`}
              onClick={() => setFilter(filter === l.key ? "" : l.key)}
            >
              {l.label} <span className="chip__n">{counts[l.key]}</span>
            </button>
          ))}
        </div>
      )}

      {visible.length > 0 ? (
        <ul className="alerts__list">
          {visible.map((a) => (
            <li key={a.id} className={`alert alert--${a.level}`}>
              <span className="alert__icon">
                <LevelIcon level={a.level} />
              </span>
              <span className="alert__body">
                <span className="alert__msg">{a.message}</span>
                {a.source && <span className="alert__source">{a.source}</span>}
              </span>
              <span className="alert__time" title={fullDate(a.at)}>
                {timeAgo(a.at)}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        items.length > 0 && (
          <p className="hint">Sin alertas de este tipo.</p>
        )
      )}
    </div>
  );
}

export function Toasts({ toasts, onDismiss }) {
  if (!toasts?.length) return null;
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast--${t.level}`}>
          <span className="alert__icon">
            <LevelIcon level={t.level} />
          </span>
          <span className="toast__msg">{t.message}</span>
          <button
            className="toast__close"
            onClick={() => onDismiss(t.id)}
            aria-label="Cerrar"
          >
            <IconClose size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}
