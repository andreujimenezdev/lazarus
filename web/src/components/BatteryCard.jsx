export function BatteryCard({ battery }) {
  if (!battery) return null;

  const level = battery.level;
  const hasLevel = typeof level === "number";
  const tone =
    hasLevel && level <= 20 ? "danger" : hasLevel && level >= 90 ? "warn" : "ok";

  return (
    <div className="card battery">
      <div className="battery__head">
        <div className="stat__label">Batería</div>
        <span className={`pill pill--${battery.plugged ? "ok" : "muted"}`}>
          {battery.plugged ? "Enchufado" : "Con batería"}
        </span>
      </div>

      <div className="battery__main">
        <div className={`battery__glyph battery__glyph--${tone}`}>
          <div
            className="battery__glyph-fill"
            style={{ height: `${hasLevel ? level : 0}%` }}
          />
          <span className="battery__glyph-text">
            {hasLevel ? `${level}%` : "—"}
          </span>
        </div>
        <ul className="battery__meta">
          <li>
            <span>Estado</span>
            <strong>{battery.status ?? "—"}</strong>
          </li>
          <li>
            <span>Temperatura</span>
            <strong>
              {typeof battery.temperature === "number"
                ? `${battery.temperature}°C`
                : "—"}
            </strong>
          </li>
          <li>
            <span>Salud</span>
            <strong>{battery.health ?? "—"}</strong>
          </li>
        </ul>
      </div>

      {battery.warnings?.length > 0 && (
        <ul className="warnings">
          {battery.warnings.map((w) => (
            <li key={w.code} className={`warning warning--${w.level}`}>
              {w.message}
            </li>
          ))}
        </ul>
      )}

      {battery.source === "unavailable" && (
        <p className="hint">
          No hay datos de batería. En el móvil, instala el paquete{" "}
          <code>termux-api</code> y la app Termux:API para activarlos.
        </p>
      )}
    </div>
  );
}
