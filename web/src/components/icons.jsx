/**
 * Sistema de iconografía de Lazarus.
 *
 * Familia de iconos de línea (24×24, trazo, `currentColor`) coherente, más el
 * logotipo original: un "nodo-dispositivo" con un latido/pulso vital — la idea
 * de un aparato muerto que vuelve a la vida (Lazarus). Todo es SVG inline: cero
 * peticiones de red (importante para servirse offline desde Termux con CSP
 * estricta) y color/tamaño controlados por CSS.
 */

function Svg({ size = 22, strokeWidth = 1.7, children, ...rest }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  );
}

/* ----------------------------- Marca / logo ----------------------------- */

/**
 * Símbolo de Lazarus: un chip (el dispositivo) con un pulso de ECG que parte de
 * la línea plana ("muerto") y late. El degradado y el trazo viven dentro del
 * propio SVG para que el logo sea idéntico en cualquier fondo.
 */
export function LogoMark({ size = 44, animated = true }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={`logomark${animated ? " logomark--beat" : ""}`}
    >
      <defs>
        <linearGradient id="lz-grad" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="var(--accent)" />
          <stop offset="1" stopColor="var(--accent-2)" />
        </linearGradient>
      </defs>
      <rect x="2.5" y="2.5" width="35" height="35" rx="11" fill="url(#lz-grad)" />
      {/* sombra del pulso, para dar profundidad sobre el verde */}
      <path
        d="M6 22 H14 L16 22 L18.4 13 L21.6 28 L23.8 19.5 L25.4 22 H34"
        stroke="#04231a"
        strokeOpacity="0.35"
        strokeWidth="3.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        transform="translate(0,1)"
      />
      <path
        className="logomark__pulse"
        d="M6 22 H14 L16 22 L18.4 13 L21.6 28 L23.8 19.5 L25.4 22 H34"
        stroke="#052b20"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Logotipo completo: símbolo + palabra "lazarus" con punto-latido en la i/raya. */
export function Logo({ markSize = 44, tagline, center = false }) {
  return (
    <div className={`logo${center ? " logo--center" : ""}`}>
      <LogoMark size={markSize} />
      <div className="logo__text">
        <span className="logo__word">
          lazarus<span className="logo__dot" aria-hidden="true" />
        </span>
        {tagline && <span className="logo__tag">{tagline}</span>}
      </div>
    </div>
  );
}

/* ------------------------------- Iconos -------------------------------- */

export function IconDownload(p) {
  return (
    <Svg {...p}>
      <path d="M12 3v11" />
      <path d="M8 10.5l4 4 4-4" />
      <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    </Svg>
  );
}

export function IconMedia(p) {
  return (
    <Svg {...p}>
      <rect x="3" y="5" width="18" height="14" rx="3" />
      <path d="M10.5 9.3l4.2 2.7-4.2 2.7z" fill="currentColor" stroke="none" />
    </Svg>
  );
}

export function IconShield(p) {
  return (
    <Svg {...p}>
      <path d="M12 3l7 3v5c0 4.2-3 7.4-7 9-4-1.6-7-4.8-7-9V6z" />
      <path d="M9 12l2.2 2.2L15.5 10" />
    </Svg>
  );
}

export function IconNas(p) {
  return (
    <Svg {...p}>
      <rect x="3.5" y="5" width="17" height="6" rx="2" />
      <rect x="3.5" y="13" width="17" height="6" rx="2" />
      <path d="M7 8h.01" />
      <path d="M7 16h.01" />
    </Svg>
  );
}

export function IconSync(p) {
  return (
    <Svg {...p}>
      <path d="M4 12a8 8 0 0 1 13.3-5.9L20 8.5" />
      <path d="M20 4v4.5h-4.5" />
      <path d="M20 12a8 8 0 0 1-13.3 5.9L4 15.5" />
      <path d="M4 20v-4.5h4.5" />
    </Svg>
  );
}

export function IconGallery(p) {
  return (
    <Svg {...p}>
      <rect x="3" y="4.5" width="18" height="15" rx="3" />
      <circle cx="8.5" cy="9.5" r="1.6" />
      <path d="M4 17.5l4.5-5 3.5 3.5 3-2.5 5 4.5" />
    </Svg>
  );
}

export function IconGlobe(p) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="M3.2 12h17.6" />
      <path d="M12 3c2.6 2.4 4 5.6 4 9s-1.4 6.6-4 9c-2.6-2.4-4-5.6-4-9s1.4-6.6 4-9z" />
    </Svg>
  );
}

export function IconFolder(p) {
  return (
    <Svg {...p}>
      <path d="M3 7a2 2 0 0 1 2-2h3.6a2 2 0 0 1 1.4.6L11.4 7H19a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </Svg>
  );
}

export function IconFolderOpen(p) {
  return (
    <Svg {...p}>
      <path d="M3 8V6a2 2 0 0 1 2-2h3.6a2 2 0 0 1 1.4.6L11.4 6H19a2 2 0 0 1 2 2v1" />
      <path d="M2.6 11h18.8l-1.8 7a1.5 1.5 0 0 1-1.45 1.1H5.85A1.5 1.5 0 0 1 4.4 18z" />
    </Svg>
  );
}

export function IconFile(p) {
  return (
    <Svg {...p}>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
    </Svg>
  );
}

export function IconFileImage(p) {
  return (
    <Svg {...p}>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
      <circle cx="9.5" cy="12.5" r="1.1" />
      <path d="M7 18l2.8-3 2.2 2 1.6-1.4L17 18" />
    </Svg>
  );
}

export function IconUp(p) {
  return (
    <Svg {...p}>
      <path d="M9 14l-4-4 4-4" />
      <path d="M5 10h9a4 4 0 0 1 4 4v3" />
    </Svg>
  );
}

export function IconPencil(p) {
  return (
    <Svg {...p}>
      <path d="M12 20h8" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z" />
    </Svg>
  );
}

export function IconMoveTo(p) {
  return (
    <Svg {...p}>
      <path d="M4 7a2 2 0 0 1 2-2h3l2 2h5a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
      <path d="M9 13h6" />
      <path d="M12.5 10.5l3 2.5-3 2.5" />
    </Svg>
  );
}

export function IconArrowDown(p) {
  return (
    <Svg {...p}>
      <path d="M12 4v10" />
      <path d="M8 11l4 4 4-4" />
      <path d="M5 20h14" />
    </Svg>
  );
}

export function IconTrash(p) {
  return (
    <Svg {...p}>
      <path d="M4 7h16" />
      <path d="M9 7V5.2A1.2 1.2 0 0 1 10.2 4h3.6A1.2 1.2 0 0 1 15 5.2V7" />
      <path d="M6 7l1 12.2A1.8 1.8 0 0 0 8.8 21h6.4a1.8 1.8 0 0 0 1.8-1.8L18 7" />
      <path d="M10 11v6M14 11v6" />
    </Svg>
  );
}

export function IconClose(p) {
  return (
    <Svg {...p}>
      <path d="M6 6l12 12M18 6L6 18" />
    </Svg>
  );
}

export function IconPlay(p) {
  return (
    <Svg {...p}>
      <path d="M7 5l12 7-12 7z" fill="currentColor" stroke="none" />
    </Svg>
  );
}

export function IconPause(p) {
  return (
    <Svg {...p}>
      <path d="M8.5 5v14M15.5 5v14" strokeWidth="2.2" />
    </Svg>
  );
}

export function IconCheck(p) {
  return (
    <Svg {...p}>
      <path d="M5 12.5l4.2 4.2L19 7" strokeWidth="2" />
    </Svg>
  );
}

export function IconInfo(p) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5" />
      <path d="M12 7.8h.01" />
    </Svg>
  );
}

export function IconWarning(p) {
  return (
    <Svg {...p}>
      <path d="M12 3.6l9 15.6a1.2 1.2 0 0 1-1.04 1.8H4.04A1.2 1.2 0 0 1 3 19.2z" />
      <path d="M12 9.5v4.5" />
      <path d="M12 17.3h.01" />
    </Svg>
  );
}

export function IconBan(p) {
  return (
    <Svg {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="M5.6 5.6l12.8 12.8" />
    </Svg>
  );
}

export function IconDash(p) {
  return (
    <Svg {...p}>
      <path d="M6 12h12" />
    </Svg>
  );
}

export function IconHome(p) {
  return (
    <Svg {...p}>
      <path d="M4 11.5L12 4l8 7.5" />
      <path d="M6 10v9a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-9" />
      <path d="M10 20v-5h4v5" />
    </Svg>
  );
}

export function IconSettings(p) {
  return (
    <Svg {...p}>
      <path d="M4 7h10" />
      <path d="M18 7h2" />
      <path d="M4 17h2" />
      <path d="M10 17h10" />
      <circle cx="16" cy="7" r="2.2" />
      <circle cx="8" cy="17" r="2.2" />
    </Svg>
  );
}

export function IconLogout(p) {
  return (
    <Svg {...p}>
      <path d="M14 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" />
      <path d="M9 16l-4-4 4-4" />
      <path d="M5 12h11" />
    </Svg>
  );
}
