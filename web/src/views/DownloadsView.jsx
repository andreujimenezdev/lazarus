import { DownloadsPanel } from "../components/DownloadsPanel.jsx";
import { DownloadsSkeleton } from "../components/States.jsx";
import { IconShield } from "../components/icons.jsx";

export function DownloadsView({
  snapshot,
  onAdd,
  onAddFile,
  onControl,
  onReveal,
}) {
  const guardian = snapshot?.guardian;
  const downloads = snapshot?.downloads;

  return (
    <main className="content">
      {!snapshot ? (
        <DownloadsSkeleton />
      ) : (
        <>
          {guardian?.holding && (
            <div className="banner banner--warn">
              <strong className="inline-ico">
                <IconShield size={15} /> Guardián activo
              </strong>{" "}
              — descargas en pausa automática ({guardian.reason}). Se reanudarán
              al volver a condiciones seguras.
            </div>
          )}
          <section>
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
              onAdd={onAdd}
              onAddFile={onAddFile}
              onControl={onControl}
              onReveal={onReveal}
            />
          </section>
        </>
      )}
    </main>
  );
}
