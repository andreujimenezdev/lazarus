import {
  computeReadiness,
  readinessHeadline,
  recommendedSteps,
  summarizeServices,
  serviceStatusChip,
} from "../api/readiness.js";
import { PersistencePanel } from "./PersistencePanel.jsx";
import { IconCheck, IconWarning, IconBan, IconShield } from "./icons.jsx";

const LEVEL_ICON = { ok: IconCheck, warn: IconWarning, bad: IconBan };

/** Tarjeta "qué hacer ahora": pasos priorizados con su acción, o celebración. */
function NextSteps({ steps, onInstall }) {
  if (steps.length === 0) {
    return (
      <div className="card nextsteps nextsteps--done">
        <span className="nextsteps__done-icon" aria-hidden="true">
          <IconCheck size={20} />
        </span>
        <div>
          <h4 className="nextsteps__title">Todo en orden</h4>
          <p className="nextsteps__sub">
            No quedan pasos pendientes. Tu dispositivo está listo para servir 24/7.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="card nextsteps">
      <h4 className="nextsteps__title">Qué hacer ahora</h4>
      <ol className="nextsteps__list">
        {steps.map((s) => (
          <li key={s.id} className={`nextsteps__item nextsteps__item--${s.tone}`}>
            <span
              className={`nextsteps__dot nextsteps__dot--${s.tone}`}
              aria-hidden="true"
            />
            <div className="nextsteps__body">
              <div className="nextsteps__step-title">{s.title}</div>
              <div className="nextsteps__step-detail">{s.detail}</div>
            </div>
            {s.action === "install:transmission" && onInstall && (
              <button
                className="btn btn--sm"
                onClick={() => onInstall("transmission")}
              >
                Instalar
              </button>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Acción rápida para una fila del resumen, según el estado del servicio. */
function ServiceAction({ service, onInstall, onStart, readOnly }) {
  if (readOnly) return null;
  if (service.status === "installing") return null;

  if (!service.installed) {
    return (
      <button
        className="btn btn--sm"
        onClick={() => onInstall?.(service.id)}
        title={`Instalar ${service.name}`}
      >
        {service.status === "error" ? "Reintentar" : "Instalar"}
      </button>
    );
  }
  if (service.running) {
    return service.port ? (
      <a
        className="btn btn--ghost btn--sm"
        href={`http://${window.location.hostname}:${service.port}`}
        target="_blank"
        rel="noreferrer"
      >
        Abrir
      </a>
    ) : null;
  }
  if (service.canStart) {
    return (
      <button className="btn btn--ghost btn--sm" onClick={() => onStart?.(service.id)}>
        Iniciar
      </button>
    );
  }
  return null;
}

/** Resumen del progreso de instalación de la suite, con CTA al Panel. */
function ServicesSummary({
  services,
  onManage,
  onInstall,
  onStart,
  readOnly,
}) {
  const sum = summarizeServices(services);
  if (sum.total === 0) return null;
  const pct = Math.round((sum.installed / sum.total) * 100);

  return (
    <div className="card onboarding__services">
      <div className="onboarding__services-head">
        <div>
          <h4 className="onboarding__services-title">Servicios de Lazarus</h4>
          <span className="onboarding__count">
            {sum.installed} de {sum.total} instalados · {sum.running} activos
          </span>
        </div>
        {onManage && (
          <button className="btn btn--ghost btn--sm" onClick={onManage}>
            Gestionar en el Panel
          </button>
        )}
      </div>

      <div className="onboarding__meter">
        <div
          className={`onboarding__meter-fill onboarding__meter-fill--${sum.level}`}
          style={{ width: `${pct}%` }}
        />
      </div>

      <ul className="svc-summary">
        {sum.items.map((s) => {
          const chip = serviceStatusChip(s);
          return (
            <li key={s.id} className="svc-summary__row">
              <span className="svc-summary__name">{s.name}</span>
              <div className="svc-summary__end">
                <span className={`pill pill--${chip.tone}`}>{chip.text}</span>
                <ServiceAction
                  service={s}
                  onInstall={onInstall}
                  onStart={onStart}
                  readOnly={readOnly}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Asistente de puesta a punto: ejecuta el "doctor" de persistencia, resume el
 * estado en un semáforo verde/ámbar/rojo y, debajo, lleva de la mano con la
 * checklist y los pasos específicos del fabricante (vía PersistencePanel).
 */
export function OnboardingPanel({
  persistence,
  onWakeLock,
  services,
  onManageServices,
  onInstallService,
  onStartService,
  readOnly = false,
}) {
  const readiness = computeReadiness(persistence);

  // En PC (modo desarrollo) no hay nada que poner a punto.
  if (!readiness.applicable) {
    return (
      <div className="card">
        <p className="hint">
          La puesta a punto solo aplica en el dispositivo (Termux). En modo
          desarrollo en el PC no hay defensas de Android que configurar.
        </p>
      </div>
    );
  }

  const Icon = LEVEL_ICON[readiness.level];
  const head = readinessHeadline(readiness.level);
  const steps = recommendedSteps(persistence, services);
  const pct = readiness.total
    ? Math.round((readiness.ready / readiness.total) * 100)
    : 0;

  return (
    <div className="onboarding">
      <div className={`onboarding__hero onboarding__hero--${readiness.level}`}>
        <div className="onboarding__badge" aria-hidden="true">
          <Icon size={28} />
        </div>
        <div className="onboarding__heat">
          <div className="onboarding__eyebrow">
            <IconShield size={14} /> Puesta a punto
          </div>
          <h3 className="onboarding__title">{head.title}</h3>
          <p className="onboarding__sub">{head.sub}</p>
          <div className="onboarding__meter" role="img"
            aria-label={`${readiness.ready} de ${readiness.total} requisitos listos`}>
            <div
              className={`onboarding__meter-fill onboarding__meter-fill--${readiness.level}`}
              style={{ width: `${pct}%` }}
            />
          </div>
          <span className="onboarding__count">
            {readiness.ready} de {readiness.total} requisitos verificables listos
          </span>
        </div>
      </div>

      <NextSteps steps={steps} onInstall={onInstallService} />

      <PersistencePanel persistence={persistence} onWakeLock={onWakeLock} />

      <ServicesSummary
        services={services}
        onManage={onManageServices}
        onInstall={onInstallService}
        onStart={onStartService}
        readOnly={readOnly}
      />
    </div>
  );
}
