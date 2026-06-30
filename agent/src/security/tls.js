import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import selfsigned from "selfsigned";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const certFile = path.resolve(__dirname, "../../.lazarus-tls.crt");
const keyFile = path.resolve(__dirname, "../../.lazarus-tls.key");

/**
 * Devuelve las opciones TLS ({ key, cert }) o null si el agente debe servir por
 * HTTP plano.
 *
 * Prioridad:
 *  1. Certificado y clave propios (config.tls.certPath / keyPath). Úsalo para
 *     certificados reales (p. ej. los de `tailscale cert`).
 *  2. TLS autofirmado (config.tls.enabled): se genera una vez y se persiste.
 *     El navegador mostrará un aviso la primera vez (cifra el tráfico LAN, pero
 *     no valida identidad). Para acceso remoto, Tailscale ya cifra el tránsito.
 *  3. Sin TLS.
 */
export async function resolveTlsOptions(config) {
  const tls = config.tls || {};

  if (tls.certPath && tls.keyPath) {
    try {
      return {
        mode: "provided",
        cert: fs.readFileSync(tls.certPath),
        key: fs.readFileSync(tls.keyPath),
      };
    } catch (err) {
      console.warn(`[lazarus] No se pudo leer el certificado TLS: ${err.message}`);
      return null;
    }
  }

  if (tls.enabled) {
    const existing = loadPersisted();
    if (existing) return { mode: "self-signed", ...existing };
    const generated = await generateSelfSigned();
    if (generated) return { mode: "self-signed", ...generated };
  }

  return null;
}

function loadPersisted() {
  try {
    if (fs.existsSync(certFile) && fs.existsSync(keyFile)) {
      return { cert: fs.readFileSync(certFile), key: fs.readFileSync(keyFile) };
    }
  } catch {
    /* ignore: regeneramos */
  }
  return null;
}

async function generateSelfSigned() {
  try {
    const attrs = [{ name: "commonName", value: "lazarus.local" }];
    const pems = await selfsigned.generate(attrs, {
      days: 3650,
      keySize: 2048,
      algorithm: "sha256",
      extensions: [
        {
          name: "subjectAltName",
          altNames: [
            { type: 2, value: "localhost" },
            { type: 2, value: "lazarus.local" },
            { type: 7, ip: "127.0.0.1" },
          ],
        },
      ],
    });
    try {
      fs.writeFileSync(certFile, pems.cert, { mode: 0o600 });
      fs.writeFileSync(keyFile, pems.private, { mode: 0o600 });
    } catch {
      /* sin persistencia: el cert vivirá solo en este arranque */
    }
    return { cert: pems.cert, key: pems.private };
  } catch (err) {
    console.warn(`[lazarus] No se pudo generar TLS autofirmado: ${err.message}`);
    return null;
  }
}
