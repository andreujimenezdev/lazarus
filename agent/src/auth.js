import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const tokenFile = path.resolve(__dirname, "../.lazarus-token");

/**
 * Devuelve el token de acceso del agente. Prioridad:
 *  1. Variable de entorno LAZARUS_TOKEN.
 *  2. Fichero .lazarus-token (persistido junto al agente).
 *  3. Genera uno nuevo, lo persiste y lo devuelve.
 */
export function getToken() {
  if (process.env.LAZARUS_TOKEN) return process.env.LAZARUS_TOKEN.trim();

  try {
    if (fs.existsSync(tokenFile)) {
      const existing = fs.readFileSync(tokenFile, "utf8").trim();
      if (existing) return existing;
    }
  } catch {
    /* ignore */
  }

  const token = crypto.randomBytes(24).toString("hex");
  try {
    fs.writeFileSync(tokenFile, token, { mode: 0o600 });
  } catch {
    /* si no se puede persistir, el token vivira solo en memoria de este arranque */
  }
  return token;
}

/** Comparacion en tiempo constante para evitar ataques de temporizacion. */
export function checkToken(provided, expected) {
  if (!provided || !expected) return false;
  const a = Buffer.from(String(provided));
  const b = Buffer.from(String(expected));
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
