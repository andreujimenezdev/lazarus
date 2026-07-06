/**
 * Estados transversales: `EmptyState` coherente para listas vacías y skeletons
 * para las cargas, en sustitución de los "Cargando…" en texto plano. Mismos
 * contenedores (`.downloads__list`, `.files__list`, `.grid--services`) que las
 * listas reales, para que el cambio de skeleton→contenido no repinte布局.
 */

function Skeleton({ width, height, radius = 6, className = "" }) {
  return (
    <span
      className={`skeleton ${className}`}
      style={{ width, height, borderRadius: radius }}
      aria-hidden="true"
    />
  );
}

export function EmptyState({ icon, title, hint, action, onAction, tone = "muted" }) {
  return (
    <div className={`emptystate emptystate--${tone}`}>
      {icon && (
        <span className="emptystate__icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <p className="emptystate__title">{title}</p>
      {hint && <p className="emptystate__hint">{hint}</p>}
      {action && (
        <button className="btn btn--ghost btn--sm" onClick={onAction} type="button">
          {action}
        </button>
      )}
    </div>
  );
}

export function DownloadsSkeleton({ rows = 3 }) {
  return (
    <div className="downloads__list" aria-hidden="true">
      {Array.from({ length: rows }).map((_, i) => (
        <div className="dl dl--skeleton" key={i}>
          <div className="dl__top">
            <Skeleton width={16} height={16} radius={4} />
            <span className="dl__name">
              <Skeleton width={`${55 + ((i * 13) % 35)}%`} height={14} />
            </span>
            <Skeleton width={64} height={20} radius={999} />
          </div>
          <Skeleton width="100%" height={8} radius={999} className="skeleton--block" />
        </div>
      ))}
    </div>
  );
}

export function FilesSkeleton({ rows = 6 }) {
  return (
    <div className="files__list" aria-hidden="true">
      {Array.from({ length: rows }).map((_, i) => (
        <div className="filerow filerow--skeleton" key={i}>
          <Skeleton width={16} height={16} radius={4} />
          <Skeleton width={18} height={18} />
          <span className="filerow__name">
            <Skeleton width={`${45 + ((i * 17) % 45)}%`} height={14} />
          </span>
          <Skeleton width={52} height={12} />
          <Skeleton width={120} height={12} />
        </div>
      ))}
    </div>
  );
}

export function CardGridSkeleton({ cards = 3 }) {
  return (
    <div className="grid grid--services" aria-hidden="true">
      {Array.from({ length: cards }).map((_, i) => (
        <div className="card card--skeleton" key={i}>
          <Skeleton width="55%" height={16} />
          <Skeleton width="100%" height={10} />
          <Skeleton width="40%" height={12} />
        </div>
      ))}
    </div>
  );
}

export function GallerySkeleton({ cells = 12 }) {
  return (
    <div className="gallery__grid gallery__grid--skeleton" aria-hidden="true">
      {Array.from({ length: cells }).map((_, i) => (
        <Skeleton
          key={i}
          width="100%"
          height="100%"
          radius={10}
          className="skeleton--block gallery__skel"
        />
      ))}
    </div>
  );
}
