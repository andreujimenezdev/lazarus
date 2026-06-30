/**
 * Integración con Jellyfin. Sondea su endpoint público (sin autenticación)
 * para saber si está vivo y mostrar su estado en el panel. El sondeo es contra
 * 127.0.0.1 porque el agente corre en el mismo dispositivo que el servidor.
 *
 * Docs: GET /System/Info/Public -> { ServerName, Version, ProductName,
 *        StartupWizardCompleted, ... } (público, no requiere API key).
 */

const PUBLIC_PATH = "/System/Info/Public";

/**
 * Dispara un re-escaneo de todas las bibliotecas. Requiere una API key creada
 * en Jellyfin (Panel → Avanzado → Claves API). Así una peli recién descargada
 * aparece sola sin esperar al escaneo programado.
 */
export async function refreshLibrary(apiKey, port = 8096) {
  if (!apiKey) {
    const err = new Error("Falta la API key de Jellyfin (ponla en Ajustes)");
    err.code = "BAD_REQUEST";
    throw err;
  }
  const res = await fetch(`http://127.0.0.1:${port}/Library/Refresh`, {
    method: "POST",
    headers: { "X-Emby-Token": apiKey },
  });
  if (!res.ok) {
    const err = new Error(
      res.status === 401
        ? "API key de Jellyfin inválida"
        : `Jellyfin respondió ${res.status}`,
    );
    err.code = res.status === 401 ? "UNAUTHORIZED" : "BAD_GATEWAY";
    throw err;
  }
  return { ok: true };
}

export async function getJellyfinPublicInfo(port = 8096) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try {
    const res = await fetch(`http://127.0.0.1:${port}${PUBLIC_PATH}`, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return { reachable: false };
    const info = await res.json();
    return {
      reachable: true,
      serverName: info.ServerName ?? null,
      version: info.Version ?? null,
      productName: info.ProductName ?? null,
      startupWizardCompleted: info.StartupWizardCompleted ?? null,
    };
  } catch {
    // ECONNREFUSED (no está corriendo), timeout, o respuesta no-JSON.
    return { reachable: false };
  } finally {
    clearTimeout(timer);
  }
}
