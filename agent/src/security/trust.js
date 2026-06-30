/**
 * Decide si una conexión entrante es "de confianza" y puede saltarse el token.
 *
 * Filosofía: Lazarus es un servidor doméstico que vive dentro de la red local.
 * El propio dispositivo (loopback) y los equipos de la LAN privada no deberían
 * tener que pegar un token de 48 caracteres para abrir el panel. En cambio, una
 * IP pública o de Tailscale (acceso "desde fuera") sí debe autenticarse.
 *
 *   - Loopback (127.0.0.0/8, ::1)      -> siempre de confianza.
 *   - LAN privada (RFC1918 + IPv6 ULA) -> de confianza si trustLan está activo.
 *   - Tailscale CGNAT (100.64.0.0/10)  -> NO (es acceso remoto, pide token).
 *   - Cualquier otra (pública)         -> NO.
 */

/** Quita el prefijo IPv4-mapped (::ffff:) y zona (%eth0) de una dirección. */
function normalize(addr) {
  if (!addr) return "";
  let a = String(addr).trim();
  const pct = a.indexOf("%");
  if (pct !== -1) a = a.slice(0, pct);
  if (a.toLowerCase().startsWith("::ffff:")) a = a.slice(7);
  return a;
}

/** ¿La dirección es de loopback? (siempre de confianza) */
export function isLoopback(addr) {
  const a = normalize(addr);
  if (a === "::1") return true;
  return /^127\./.test(a);
}

/** ¿La dirección pertenece a un rango LAN privado (RFC1918 / link-local / ULA)? */
export function isPrivateLan(addr) {
  const a = normalize(addr);
  if (!a) return false;
  // IPv4 privadas
  if (/^10\./.test(a)) return true;
  if (/^192\.168\./.test(a)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(a)) return true;
  if (/^169\.254\./.test(a)) return true; // link-local
  // IPv6: ULA (fc00::/7) y link-local (fe80::/10)
  const low = a.toLowerCase();
  if (/^f[cd][0-9a-f]{2}:/.test(low)) return true;
  if (/^fe[89ab][0-9a-f]:/.test(low)) return true;
  return false;
}

/**
 * ¿Esta request puede entrar sin token?
 * @param {import('http').IncomingMessage} req
 * @param {{ trustLan?: boolean }} opts
 */
export function isTrustedRequest(req, { trustLan = true } = {}) {
  const addr = req?.socket?.remoteAddress || req?.connection?.remoteAddress;
  if (isLoopback(addr)) return true;
  if (trustLan && isPrivateLan(addr)) return true;
  return false;
}
