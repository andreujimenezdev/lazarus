import fs from "node:fs";
import path from "node:path";
import express from "express";

import { config } from "./config.js";
import { checkToken } from "./auth.js";
import { securityHeaders } from "./security/headers.js";
import { originGuard } from "./security/origin.js";
import { clientKey } from "./security/ratelimit.js";
import { isTrustedRequest } from "./security/trust.js";
import { createSystemRouter } from "./routes/system.js";
import { createServicesRouter } from "./routes/services.js";
import { createMediaRouter } from "./routes/media.js";
import { createDownloadsRouter } from "./routes/downloads.js";
import { createFilesRouter } from "./routes/files.js";

/**
 * Construye la aplicación Express de Lazarus (middlewares de seguridad,
 * autenticación, routers por dominio y SPA estático). Separada del arranque
 * del servidor para facilitar pruebas HTTP de integración.
 */
export function createApp({
  token,
  isHttps = false,
  authLimiter,
  onAuthFailure = (key) => authLimiter.fail(key),
  onMutate = null,
  collectSystemMetrics,
  collectBattery,
  trustLan = config.trustLan,
  isTrustedFn = isTrustedRequest,
  webDist = null,
}) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "1mb" }));
  app.use(securityHeaders({ https: isHttps }));

  // --- Protección CSRF y autenticación en /api/* (excepto /api/health) -----
  app.use("/api", originGuard());

  app.use("/api", (req, res, next) => {
    if (req.path === "/health") return next();
    if (isTrustedFn(req, { trustLan })) return next();

    const key = clientKey(req);
    const blocked = authLimiter.status(key);
    if (blocked.locked) {
      res.setHeader("Retry-After", Math.ceil(blocked.retryAfterMs / 1000));
      return res.status(429).json({ error: "too_many_attempts" });
    }
    const header = req.headers.authorization || "";
    const bearer = header.startsWith("Bearer ") ? header.slice(7) : null;
    const provided = bearer || req.query.token;
    if (!checkToken(provided, token)) {
      onAuthFailure(key);
      return res.status(401).json({ error: "unauthorized" });
    }
    authLimiter.success(key);
    next();
  });

  // --- Routers REST por dominio --------------------------------------------
  app.use(
    "/api",
    createSystemRouter({
      collectSystemMetrics,
      collectBattery,
      trustLan,
      isTrustedFn,
    }),
  );
  app.use("/api", createServicesRouter({ onMutate }));
  app.use("/api/media", createMediaRouter());
  app.use("/api/downloads", createDownloadsRouter({ onMutate }));
  app.use("/api/files", createFilesRouter());

  // --- Panel web estático (build de Vite, si existe) -----------------------
  if (webDist && fs.existsSync(webDist)) {
    app.use(
      express.static(webDist, {
        maxAge: "1y",
        immutable: true,
        setHeaders: (res, filePath) => {
          if (path.basename(filePath) === "index.html") {
            res.setHeader(
              "Cache-Control",
              "no-cache, no-store, must-revalidate",
            );
          }
        },
      }),
    );
    app.get("*", (_req, res) => {
      res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      res.sendFile(path.join(webDist, "index.html"));
    });
  }

  return app;
}
