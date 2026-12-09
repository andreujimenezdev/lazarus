import { GalleryPanel } from "../components/GalleryPanel.jsx";
import { MediaPanel } from "../components/MediaPanel.jsx";

export function MediaView({
  token,
  snapshot,
  connected,
  mediaTab,
  onSelectTab,
  onScan,
  onOrganize,
}) {
  const media = snapshot?.media;

  return (
    <main className="content">
      <nav className="subtabs" aria-label="Secciones de multimedia">
        {[
          ["fotos", "Fotos"],
          ["jellyfin", "Jellyfin"],
        ].map(([tab, label]) => (
          <button
            key={tab}
            className={`btn btn--ghost btn--sm subtab ${mediaTab === tab ? "subtab--active" : ""}`}
            onClick={() => onSelectTab(tab)}
            aria-pressed={mediaTab === tab}
            type="button"
          >
            {label}
          </button>
        ))}
      </nav>

      {mediaTab === "fotos" && (
        <section>
          <h2 className="section-title">Fotos</h2>
          <GalleryPanel token={token} />
        </section>
      )}

      {mediaTab === "jellyfin" &&
        (!snapshot ? (
          <div className="loading">
            <span className="spinner" aria-hidden="true" />
            {connected ? "Cargando multimedia…" : "Conectando con el agente…"}
          </div>
        ) : media ? (
          <section>
            <h2 className="section-title">Multimedia</h2>
            <MediaPanel
              media={media}
              onScan={onScan}
              onOrganize={onOrganize}
            />
          </section>
        ) : (
          <p className="hint">Multimedia no disponible.</p>
        ))}
    </main>
  );
}
