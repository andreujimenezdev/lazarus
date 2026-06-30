import { exec } from "node:child_process";

/**
 * Ejecuta un comando y devuelve stdout. Nunca lanza: ante error resuelve null,
 * para que el agente siga vivo aunque un binario no exista en el dispositivo.
 */
export function run(command, { timeout = 5000 } = {}) {
  return new Promise((resolve) => {
    exec(command, { timeout, windowsHide: true }, (error, stdout) => {
      if (error) {
        resolve(null);
        return;
      }
      resolve(stdout.toString().trim());
    });
  });
}

/** Indica si un comando existe en el PATH. */
export async function commandExists(name) {
  const probe =
    process.platform === "win32" ? `where ${name}` : `command -v ${name}`;
  const result = await run(probe);
  return Boolean(result);
}
