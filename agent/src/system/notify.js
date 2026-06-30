import os from "node:os";
import { run, commandExists } from "../util/exec.js";

// Notificación persistente de Termux que indica, en el propio móvil, que
// Lazarus está activo y dónde abrir el panel. Sin Termux:API no hace nada.
const NOTIF_ID = "lazarus";

let active = false;

/** IP LAN preferida (IPv4 no interna), o null si no se puede determinar. */
function lanIp() {
  const ifaces = os.networkInterfaces();
  for (const list of Object.values(ifaces)) {
    for (const net of list || []) {
      if (net.family === "IPv4" && !net.internal) return net.address;
    }
  }
  return null;
}

/**
 * Publica una notificación persistente: "Lazarus · Servidor activo · http://IP".
 * Al tocarla abre el panel en el navegador del dispositivo. Idempotente: vuelve
 * a publicar con el mismo id, así que se puede llamar para refrescar la IP.
 */
export async function showRunningNotification({ port, token } = {}) {
  if (!(await commandExists("termux-notification"))) return false;

  const ip = lanIp();
  const content = ip ? `Servidor activo · http://${ip}:${port}` : "Servidor activo";
  const openUrl = `http://localhost:${port}/${token ? `?token=${token}` : ""}`;
  // Al tocar la notificación se abre el panel en el navegador por defecto.
  const action = `termux-open-url '${openUrl}'`;

  const cmd = [
    "termux-notification",
    `--id ${NOTIF_ID}`,
    "--title 'Lazarus'",
    `--content '${content}'`,
    "--ongoing",
    "--priority low",
    "--alert-once",
    `--action "${action}"`,
  ].join(" ");

  const out = await run(cmd, { timeout: 8000 });
  active = out !== null;
  return active;
}

/** Retira la notificación persistente (al apagar el agente). */
export async function clearRunningNotification() {
  if (!active) return;
  if (!(await commandExists("termux-notification-remove"))) return;
  await run(`termux-notification-remove ${NOTIF_ID}`, { timeout: 5000 });
  active = false;
}
