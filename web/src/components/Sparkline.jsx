/**
 * Mini-gráfica SVG para una serie temporal. Ignora los huecos (null) uniendo
 * solo los puntos con datos. Escala automáticamente salvo que se indique `max`.
 */
export function Sparkline({
  data = [],
  max,
  unit = "",
  label,
  color = "#34d399",
}) {
  const width = 240;
  const height = 56;
  const points = data.filter((v) => v != null);
  const latest = points.length ? points[points.length - 1] : null;

  const top = max ?? (points.length ? Math.max(...points) || 1 : 1);

  const coords = data
    .map((value, i) => {
      if (value == null) return null;
      const x = data.length > 1 ? (i / (data.length - 1)) * width : 0;
      const y = height - (value / top) * (height - 6) - 3;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .filter(Boolean)
    .join(" ");

  const gradId = `grad-${label?.replace(/\s+/g, "") ?? "s"}`;

  return (
    <div className="card spark">
      <div className="spark__head">
        <span className="spark__label">{label}</span>
        <span className="spark__value" style={{ color }}>
          {latest != null ? `${Math.round(latest)}${unit}` : "—"}
        </span>
      </div>
      <svg
        className="spark__svg"
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.35" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {coords && (
          <>
            <polyline
              points={coords}
              fill="none"
              stroke={color}
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
            <polygon
              points={`0,${height} ${coords} ${width},${height}`}
              fill={`url(#${gradId})`}
            />
          </>
        )}
        {!coords && (
          <text x="8" y="32" className="spark__empty">
            sin datos aún
          </text>
        )}
      </svg>
    </div>
  );
}
