export function StatCard({ label, value, sub, percent, tone = "default" }) {
  return (
    <div className={`card stat stat--${tone}`}>
      <div className="stat__label">{label}</div>
      <div className="stat__value">{value}</div>
      {percent != null && (
        <div
          className="bar"
          role="progressbar"
          aria-valuenow={Math.round(Math.min(100, Math.max(0, percent)))}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={label}
        >
          <div
            className="bar__fill"
            style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
          />
        </div>
      )}
      {sub && <div className="stat__sub">{sub}</div>}
    </div>
  );
}
