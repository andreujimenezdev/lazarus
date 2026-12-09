import { Router } from "express";
import { getSettings } from "../settings/store.js";
import { refreshLibrary } from "../media/jellyfin.js";
import { organizeLibrary } from "../media/organizer.js";

export function createMediaRouter() {
  const router = Router();

  router.post("/jellyfin/scan", async (_req, res) => {
    try {
      const { url, apiKey } = getSettings().jellyfin || {};
      const port = Number(new URL(url || "http://127.0.0.1:8096").port) || 8096;
      res.json(await refreshLibrary(apiKey, port));
    } catch (error) {
      const status =
        error.code === "BAD_REQUEST"
          ? 400
          : error.code === "UNAUTHORIZED"
            ? 401
            : 502;
      res.status(status).json({ error: error.message });
    }
  });

  // Ordena la biblioteca (Cap.NNN -> SxxEyy, temporadas, limpieza). Sin `apply`
  // devuelve solo el plan (dry-run); con apply:true lo ejecuta y re-escanea Jellyfin.
  router.post("/organize", async (req, res) => {
    try {
      const apply = req.body?.apply === true;
      const result = await organizeLibrary({ apply });
      if (apply && req.body?.scan !== false) {
        const { url, apiKey } = getSettings().jellyfin || {};
        if (apiKey) {
          const port =
            Number(new URL(url || "http://127.0.0.1:8096").port) || 8096;
          result.scan = await refreshLibrary(apiKey, port)
            .then(() => true)
            .catch(() => false);
        }
      }
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  return router;
}
