/**
 * Limitador de intentos en memoria para frenar fuerza bruta contra el token.
 * No necesita dependencias ni estado en disco: para un agente self-hosted con
 * pocos clientes es más que suficiente y se reinicia con el proceso.
 */
export function createRateLimiter({
  maxFails = 8,
  windowMs = 5 * 60 * 1000,
  lockMs = 5 * 60 * 1000,
} = {}) {
  const entries = new Map(); // key -> { fails, firstAt, lockedUntil }

  function gc(now) {
    for (const [key, e] of entries) {
      if ((e.lockedUntil || 0) < now && now - e.firstAt > windowMs) {
        entries.delete(key);
      }
    }
  }

  return {
    /** ¿Está bloqueada esta clave ahora mismo? */
    status(key) {
      const e = entries.get(key);
      const now = Date.now();
      if (e && e.lockedUntil && e.lockedUntil > now) {
        return { locked: true, retryAfterMs: e.lockedUntil - now };
      }
      return { locked: false, retryAfterMs: 0 };
    },

    /** Registra un fallo. Devuelve { locked, justLocked, retryAfterMs }. */
    fail(key) {
      const now = Date.now();
      gc(now);
      let e = entries.get(key);
      if (!e || now - e.firstAt > windowMs) {
        e = { fails: 0, firstAt: now, lockedUntil: 0 };
        entries.set(key, e);
      }
      e.fails += 1;
      let justLocked = false;
      if (e.fails >= maxFails) {
        const wasLocked = e.lockedUntil > now;
        e.lockedUntil = now + lockMs;
        justLocked = !wasLocked;
      }
      return {
        locked: e.lockedUntil > now,
        justLocked,
        retryAfterMs: Math.max(0, e.lockedUntil - now),
        fails: e.fails,
      };
    },

    /** Acceso correcto: limpia el historial de la clave. */
    success(key) {
      entries.delete(key);
    },
  };
}

/** Extrae una clave de cliente estable (IP) de una request HTTP. */
export function clientKey(req) {
  return (
    req.socket?.remoteAddress ||
    req.connection?.remoteAddress ||
    "unknown"
  );
}
