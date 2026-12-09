/**
 * Protección contra CSRF / DNS rebinding para peticiones mutables sobre /api/*.
 *
 * Los navegadores siempre envían la cabecera `Origin` en peticiones cross-origin
 * (POST/PUT/PATCH/DELETE). Si está presente y no coincide con el `Host` de la
 * petición, la rechazamos con 403. Así una web externa abierta en el navegador
 * del usuario no puede disparar acciones sobre el agente en la LAN o loopback.
 */
const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function isSameOrigin(originHeader, hostHeader) {
  if (!originHeader) return true;
  if (!hostHeader) return false;
  try {
    const parsed = new URL(originHeader);
    return parsed.host.toLowerCase() === String(hostHeader).trim().toLowerCase();
  } catch {
    return false;
  }
}

export function originGuard() {
  return function originGuardMiddleware(req, res, next) {
    if (!MUTATING.has(req.method)) return next();
    const origin = req.headers.origin;
    if (!origin) return next();
    if (!isSameOrigin(origin, req.headers.host)) {
      return res.status(403).json({ error: "forbidden_origin" });
    }
    next();
  };
}
