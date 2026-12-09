import { Router } from "express";
import { listServices, installService } from "../services/manager.js";
import { installSuite, getSuiteStatus } from "../services/suite.js";
import { startService, stopService } from "../services/runtime.js";
import { connectTailscale } from "../net/tailscale.js";
import { acquireWakeLock } from "../system/persistence.js";

export function createServicesRouter({ onMutate = null } = {}) {
  const router = Router();

  router.get("/services", async (_req, res) => {
    res.json(await listServices());
  });

  router.post("/services/:id/install", async (req, res) => {
    try {
      res.json(installService(req.params.id));
    } catch (error) {
      const status = error.code === "NOT_FOUND" ? 404 : 500;
      res.status(status).json({ error: error.message });
    }
  });

  router.post("/services/:id/start", async (req, res) => {
    try {
      const result = await startService(req.params.id);
      onMutate?.();
      res.json(result);
    } catch (error) {
      const status = error.code === "NOT_FOUND" ? 404 : 500;
      res.status(status).json({ error: error.message });
    }
  });

  router.post("/services/:id/stop", async (req, res) => {
    try {
      const result = await stopService(req.params.id);
      onMutate?.();
      res.json(result);
    } catch (error) {
      const status = error.code === "NOT_FOUND" ? 404 : 500;
      res.status(status).json({ error: error.message });
    }
  });

  router.get("/suite", (_req, res) => {
    res.json(getSuiteStatus());
  });

  router.post("/suite/install", (_req, res) => {
    res.json(installSuite());
  });

  router.post("/tailscale/connect", async (_req, res) => {
    try {
      res.json(await connectTailscale());
    } catch (error) {
      const status = error.code === "NOT_FOUND" ? 404 : 502;
      res.status(status).json({ error: error.message });
    }
  });

  router.post("/persistence/wakelock", async (_req, res) => {
    try {
      res.json(await acquireWakeLock());
    } catch (error) {
      const status = error.code === "NOT_FOUND" ? 404 : 500;
      res.status(status).json({ error: error.message });
    }
  });

  return router;
}
