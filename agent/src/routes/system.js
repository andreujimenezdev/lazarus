import { Router } from "express";
import { config } from "../config.js";
import { AGENT_VERSION } from "../version.js";
import { isTrustedRequest } from "../security/trust.js";
import { getHistory } from "../system/history.js";
import { getSettings, updateSettings } from "../settings/store.js";
import { sanitizeSettingsPatch } from "../settings/sanitize.js";
import { getAlerts, clearAlerts } from "../alerts/alerts.js";

export function createSystemRouter({
  collectSystemMetrics,
  collectBattery,
  trustLan = config.trustLan,
  isTrustedFn = isTrustedRequest,
}) {
  const router = Router();

  router.get("/health", (req, res) => {
    const trusted = isTrustedFn(req, { trustLan });
    res.json({
      ok: true,
      name: "lazarus-agent",
      version: AGENT_VERSION,
      auth: true,
      authRequired: !trusted,
      mode: config.source,
    });
  });

  router.get("/system", async (_req, res) => {
    res.json(await collectSystemMetrics());
  });

  router.get("/battery", async (_req, res) => {
    res.json(await collectBattery());
  });

  router.get("/history", (_req, res) => {
    res.json(getHistory());
  });

  router.get("/settings", (_req, res) => {
    res.json(getSettings());
  });

  router.put("/settings", (req, res) => {
    const patch = sanitizeSettingsPatch(req.body, getSettings());
    const updated = updateSettings(patch);
    res.json(updated);
  });

  router.get("/alerts", (_req, res) => {
    res.json({ items: getAlerts() });
  });

  router.delete("/alerts", (req, res) => {
    const level = typeof req.query.level === "string" ? req.query.level : "";
    clearAlerts(level || undefined);
    res.json({ ok: true });
  });

  return router;
}
