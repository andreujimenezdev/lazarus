import { Router } from "express";
import { config } from "../config.js";
import {
  list as listFiles,
  statFile,
  makeDir,
  remove as removeFile,
  saveUploadStream,
  rename as renameFile,
  move as moveFile,
} from "../files/files.js";
import { listGallery, getThumbnail } from "../files/gallery.js";

function fileErrorStatus(code) {
  if (code === "FORBIDDEN") return 403;
  if (code === "BAD_REQUEST") return 400;
  if (code === "ENOENT") return 404;
  if (code === "PAYLOAD_TOO_LARGE") return 413;
  if (code === "ENOSPC") return 507;
  return 500;
}

export function createFilesRouter() {
  const router = Router();

  router.get("/", async (req, res) => {
    try {
      res.json(await listFiles(req.query.path || ""));
    } catch (error) {
      res.status(fileErrorStatus(error.code)).json({ error: error.message });
    }
  });

  router.get("/download", async (req, res) => {
    try {
      const { abs, st } = await statFile(req.query.path || "");
      if (st.isDirectory()) {
        return res.status(400).json({ error: "es un directorio" });
      }
      res.download(abs);
    } catch (error) {
      res.status(fileErrorStatus(error.code)).json({ error: error.message });
    }
  });

  // Servir inline (previsualización/streaming con soporte de Range para vídeo).
  router.get("/raw", async (req, res) => {
    try {
      const { abs, st } = await statFile(req.query.path || "");
      if (st.isDirectory()) {
        return res.status(400).json({ error: "es un directorio" });
      }
      res.sendFile(abs);
    } catch (error) {
      res.status(fileErrorStatus(error.code)).json({ error: error.message });
    }
  });

  router.post("/rename", async (req, res) => {
    try {
      res.json(await renameFile(req.body?.path || "", req.body?.name));
    } catch (error) {
      res.status(fileErrorStatus(error.code)).json({ error: error.message });
    }
  });

  router.post("/move", async (req, res) => {
    try {
      res.json(await moveFile(req.body?.from || "", req.body?.to || ""));
    } catch (error) {
      res.status(fileErrorStatus(error.code)).json({ error: error.message });
    }
  });

  router.post("/mkdir", async (req, res) => {
    try {
      res.json(await makeDir(req.body?.path || "", req.body?.name));
    } catch (error) {
      res.status(fileErrorStatus(error.code)).json({ error: error.message });
    }
  });

  router.delete("/", async (req, res) => {
    try {
      res.json(await removeFile(req.query.path || ""));
    } catch (error) {
      res.status(fileErrorStatus(error.code)).json({ error: error.message });
    }
  });

  // Lista recursiva de imágenes bajo una carpeta, ordenadas por fecha (paginada).
  router.get("/gallery", async (req, res) => {
    try {
      const opts = {
        limit: req.query.limit,
        offset: req.query.offset,
        refresh: req.query.refresh === "1" || req.query.refresh === "true",
      };
      if (req.query.path) opts.folders = [req.query.path];
      res.json(await listGallery(opts));
    } catch (error) {
      res.status(fileErrorStatus(error.code)).json({ error: error.message });
    }
  });

  // Miniatura JPEG cacheada de una imagen (?path=&w=).
  router.get("/thumb", async (req, res) => {
    try {
      const file = await getThumbnail({
        path: req.query.path || "",
        width: req.query.w,
      });
      res.type("image/jpeg");
      res.setHeader("Cache-Control", "private, max-age=604800");
      res.sendFile(file);
    } catch (error) {
      res.status(fileErrorStatus(error.code)).json({ error: error.message });
    }
  });

  // Subida en streaming directo a disco (sin cargar el cuerpo en RAM).
  router.post("/upload", async (req, res) => {
    try {
      const contentLength = Number(req.headers["content-length"]);
      if (
        Number.isFinite(contentLength) &&
        contentLength > config.uploadMaxBytes
      ) {
        return res.status(413).json({ error: "archivo demasiado grande" });
      }
      const result = await saveUploadStream(
        req.query.path || "",
        req.query.name,
        req,
        { maxBytes: config.uploadMaxBytes },
      );
      if (!res.headersSent) res.json(result);
    } catch (error) {
      if (error.code === "ABORTED" || res.headersSent) return;
      res.status(fileErrorStatus(error.code)).json({ error: error.message });
    }
  });

  return router;
}
