import express, { Router } from "express";
import {
  listDownloads,
  addMagnet,
  addTorrentFile,
  controlDownload,
} from "../downloads/transmission.js";

export function createDownloadsRouter({ onMutate = null } = {}) {
  const router = Router();

  router.get("/", async (_req, res) => {
    res.json(await listDownloads());
  });

  router.post("/", async (req, res) => {
    try {
      const metainfo = req.body?.metainfo;
      const result = metainfo
        ? await addTorrentFile(metainfo)
        : await addMagnet(req.body?.magnet);
      onMutate?.();
      res.json(result);
    } catch (error) {
      const status = error.code === "BAD_REQUEST" ? 400 : 502;
      res.status(status).json({ error: error.message });
    }
  });

  // Subida de un archivo .torrent (binario crudo).
  router.post(
    "/file",
    express.raw({
      type: ["application/x-bittorrent", "application/octet-stream"],
      limit: "10mb",
    }),
    async (req, res) => {
      try {
        const result = await addTorrentFile(req.body);
        onMutate?.();
        res.json(result);
      } catch (error) {
        const status = error.code === "BAD_REQUEST" ? 400 : 502;
        res.status(status).json({ error: error.message });
      }
    },
  );

  router.post("/:id/:action", async (req, res) => {
    try {
      await controlDownload(req.params.id, req.params.action);
      onMutate?.();
      res.json({ ok: true });
    } catch (error) {
      const status = error.code === "BAD_REQUEST" ? 400 : 502;
      res.status(status).json({ error: error.message });
    }
  });

  return router;
}
