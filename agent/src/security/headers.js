/**
 * Cabeceras de seguridad para todas las respuestas (API y panel estático).
 *
 * Filosofía: Lazarus es una herramienta self-hosted servida a sí misma, así que
 * la CSP es estricta ('self') salvo lo imprescindible para que el panel de Vite
 * funcione (estilos en línea y conexión WebSocket al propio origen).
 */
export function securityHeaders({ https = false } = {}) {
  // El build de Vite no inyecta scripts en línea, pero sí estilos. Permitimos
  // 'unsafe-inline' SOLO para style-src. El WebSocket va al mismo host.
  const csp = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self' data:",
    "connect-src 'self' ws: wss:",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join("; ");

  return function securityHeadersMiddleware(_req, res, next) {
    res.setHeader("Content-Security-Policy", csp);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader(
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=(), interest-cohort=()",
    );
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
    // Solo tiene sentido forzar HTTPS si realmente estamos sirviendo por TLS.
    if (https) {
      res.setHeader(
        "Strict-Transport-Security",
        "max-age=31536000; includeSubDomains",
      );
    }
    next();
  };
}
