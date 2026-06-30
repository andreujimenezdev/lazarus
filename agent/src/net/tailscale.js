import { spawn } from "node:child_process";
import { run, commandExists } from "../util/exec.js";

/**
 * Integración con Tailscale (acceso remoto). Lee el estado vía `tailscale status
 * --json` y ofrece una conexión "guiada": al pedir conectar, se lanza
 * `tailscale up` y se captura la URL de login para que el usuario la abra y
 * autorice el dispositivo con un clic.
 *
 * En Termux (sin root) el daemon corre en modo userspace networking.
 */

// En Termux (sin root) no existe /var: forzamos socket y estado en $HOME para
// que tanto el daemon como el CLI hablen por el mismo sitio.
const TS_DIR = "$HOME/.tailscale";
const SOCK = `${TS_DIR}/tailscaled.sock`;
const TAILSCALED = `mkdir -p ${TS_DIR} && tailscaled --tun=userspace-networking --socks5-server=localhost:1055 --state=${TS_DIR}/tailscaled.state --socket=${SOCK}`;
const TS = `tailscale --socket=${SOCK}`;

// Caché breve: el estado se consulta en cada tick de métricas y cada lectura
// lanza un par de procesos; 8s es más que suficiente para el panel.
let cache = null;
let cacheAt = 0;
const CACHE_TTL = 8000;

export async function getTailscaleStatus() {
  const now = Date.now();
  if (cache && now - cacheAt < CACHE_TTL) return cache;
  const result = await computeTailscaleStatus();
  cache = result;
  cacheAt = now;
  return result;
}

async function computeTailscaleStatus() {
  const installed = await commandExists("tailscale");
  if (!installed) {
    return { installed: false, running: false, connected: false };
  }

  const raw = await run(`${TS} status --json`, { timeout: 4000 });
  if (!raw) {
    // Binario presente pero el daemon no responde (parado o sin arrancar).
    return { installed: true, running: false, connected: false };
  }

  try {
    const status = JSON.parse(raw);
    const self = status.Self || {};
    const connected = status.BackendState === "Running";
    return {
      installed: true,
      running: true,
      connected,
      backendState: status.BackendState || null,
      ip: Array.isArray(self.TailscaleIPs) ? self.TailscaleIPs[0] : null,
      host: self.HostName || null,
      dnsName: self.DNSName ? self.DNSName.replace(/\.$/, "") : null,
    };
  } catch {
    return { installed: true, running: true, connected: false };
  }
}

/** Arranca el daemon si no está corriendo (modo userspace, en segundo plano). */
async function ensureDaemon() {
  const running = await run("pgrep -f '[t]ailscaled'");
  if (running) return;
  const child = spawn(TAILSCALED, { shell: true, detached: true, stdio: "ignore" });
  child.unref();
  // Pequeña espera a que abra el socket.
  await new Promise((r) => setTimeout(r, 1500));
}

/**
 * Inicia la conexión. Devuelve { connected:true } si ya lo está, o
 * { loginUrl } con la URL de autenticación para abrir en el navegador.
 */
export async function connectTailscale() {
  const installed = await commandExists("tailscale");
  if (!installed) {
    const err = new Error("Tailscale no está instalado");
    err.code = "NOT_FOUND";
    throw err;
  }

  const current = await getTailscaleStatus();
  if (current.connected) {
    return { connected: true, ip: current.ip, dnsName: current.dnsName };
  }

  cache = null; // el estado va a cambiar; fuerza relectura tras conectar
  await ensureDaemon();

  // `tailscale up` imprime la URL de login y se queda esperando a la
  // autenticación; capturamos la URL y devolvemos sin bloquear.
  return new Promise((resolve, reject) => {
    const child = spawn(`${TS} up --reset`, { shell: true });
    let settled = false;
    const urlRe = /https:\/\/login\.tailscale\.com\/\S+/;

    const onData = (buf) => {
      const text = buf.toString();
      const match = text.match(urlRe);
      if (match && !settled) {
        settled = true;
        resolve({ connected: false, loginUrl: match[0] });
      }
    };

    child.stdout.on("data", onData);
    child.stderr.on("data", onData);

    child.on("error", (e) => {
      if (!settled) {
        settled = true;
        reject(e);
      }
    });

    // Si ya estaba autenticado, `up` termina sin imprimir URL.
    child.on("close", () => {
      if (!settled) {
        settled = true;
        resolve({ connected: true });
      }
    });

    // Salvaguarda: no esperar indefinidamente por la URL.
    setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve({ connected: false, loginUrl: null, pending: true });
      }
    }, 8000);
  });
}
