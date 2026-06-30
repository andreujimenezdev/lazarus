/**
 * Pantalla de inicio tipo "launcher": cuatro accesos grandes a lo esencial.
 * Pensada para usarse desde el móvil del día a día como mando del servidor.
 *
 * Dos tiles abren secciones del propio panel (Descargas y NAS) y dos abren la
 * UI web del servicio correspondiente (Jellyfin y AdGuard/Pi-hole) en el host
 * actual (la IP o nombre por el que estás accediendo al panel).
 */
import {
  IconDownload,
  IconMedia,
  IconShield,
  IconNas,
  IconSync,
  IconGallery,
} from "./icons.jsx";

function Tile({ icon, title, status, tone = "muted", href, onClick }) {
  const inner = (
    <>
      <span className="tile__icon" aria-hidden="true">
        {icon}
      </span>
      <span className="tile__title">{title}</span>
      <span className={`tile__status tile__status--${tone}`}>{status}</span>
    </>
  );
  if (href) {
    return (
      <a className="tile" href={href} target="_blank" rel="noreferrer">
        {inner}
      </a>
    );
  }
  return (
    <button className="tile" onClick={onClick} type="button">
      {inner}
    </button>
  );
}

export function LauncherPanel({
  services,
  media,
  onOpenDownloads,
  onOpenNas,
  onOpenServices,
  onOpenGallery,
}) {
  const host = window.location.hostname;

  // --- Jellyfin (equivalente libre a Plex) ---
  const jf = media?.jellyfin;
  const jellyfinReachable = jf?.reachable === true;
  const jellyfinInstalled = Boolean(jf?.installed);
  const jellyfinPort = jf?.port ?? 8096;

  // --- Bloqueo de anuncios: AdGuard Home (3000) o Pi-hole (80) ---
  const adguard = services?.find((s) => s.id === "adguardhome");
  const pihole = services?.find((s) => s.id === "pihole");
  const adblock = adguard?.installed
    ? adguard
    : pihole?.installed
      ? pihole
      : adguard || pihole || null;
  const adblockInstalled = Boolean(adblock?.installed);
  const adblockName = adblock?.id === "pihole" ? "Pi-hole" : "AdGuard";
  const adblockPort = adblock?.port ?? (adblock?.id === "pihole" ? 80 : 3000);

  // --- Copia de fotos: Syncthing (8384) ---
  const syncthing = services?.find((s) => s.id === "syncthing");
  const syncthingInstalled = Boolean(syncthing?.installed);
  const syncthingRunning = Boolean(syncthing?.running);
  const syncthingPort = syncthing?.port ?? 8384;

  // --- Galería de fotos: PhotoPrism (2342) ---
  const photoprism = services?.find((s) => s.id === "photoprism");
  const photoprismInstalled = Boolean(photoprism?.installed);
  const photoprismRunning = Boolean(photoprism?.running);
  const photoprismPort = photoprism?.port ?? 2342;

  return (
    <div className="launcher">
      <Tile
        icon={<IconDownload size={26} />}
        title="Descargar torrents"
        status="Añadir y gestionar descargas"
        tone="accent"
        onClick={onOpenDownloads}
      />

      <Tile
        icon={<IconMedia size={26} />}
        title="Abrir Jellyfin"
        status={
          jellyfinReachable
            ? "En línea · pelis y series"
            : jellyfinInstalled
              ? "No responde"
              : "No instalado — toca para añadir"
        }
        tone={jellyfinReachable ? "ok" : jellyfinInstalled ? "warn" : "muted"}
        href={
          jellyfinInstalled ? `http://${host}:${jellyfinPort}` : undefined
        }
        onClick={jellyfinInstalled ? undefined : onOpenServices}
      />

      <Tile
        icon={<IconShield size={26} />}
        title="Abrir Pi-hole"
        status={
          adblockInstalled
            ? `${adblockName} · instalado`
            : "Sin instalar — toca para añadir"
        }
        tone={adblockInstalled ? "ok" : "muted"}
        href={adblockInstalled ? `http://${host}:${adblockPort}` : undefined}
        onClick={adblockInstalled ? undefined : onOpenServices}
      />

      <Tile
        icon={<IconNas size={26} />}
        title="Abrir el NAS"
        status="Explorar y subir archivos"
        tone="accent"
        onClick={onOpenNas}
      />

      <Tile
        icon={<IconGallery size={26} />}
        title="Ver mis fotos"
        status="Galería del móvil por día"
        tone="accent"
        onClick={onOpenGallery}
      />

      <Tile
        icon={<IconSync size={26} />}
        title="Copia de fotos (Syncthing)"
        status={
          syncthingInstalled
            ? syncthingRunning
              ? "En línea · respaldo de fotos"
              : "Instalado · parado"
            : "Sin instalar — toca para añadir"
        }
        tone={
          syncthingRunning ? "ok" : syncthingInstalled ? "warn" : "muted"
        }
        href={
          syncthingInstalled ? `http://${host}:${syncthingPort}` : undefined
        }
        onClick={syncthingInstalled ? undefined : onOpenServices}
      />

      <Tile
        icon={<IconGallery size={26} />}
        title="Galería (PhotoPrism)"
        status={
          photoprismInstalled
            ? photoprismRunning
              ? "En línea · tus fotos"
              : "Instalado · parado"
            : "Opcional (64 bits) — toca para añadir"
        }
        tone={
          photoprismRunning ? "ok" : photoprismInstalled ? "warn" : "muted"
        }
        href={
          photoprismInstalled ? `http://${host}:${photoprismPort}` : undefined
        }
        onClick={photoprismInstalled ? undefined : onOpenServices}
      />
    </div>
  );
}
