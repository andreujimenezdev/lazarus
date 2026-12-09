/**
 * Service worker mínimo de Lazarus.
 *
 * Objetivo: hacer la app instalable (PWA) y dar una caché de respaldo del
 * "shell" (HTML/JS/CSS) para que abra rápido aunque la red parpadee. Los datos
 * en vivo siempre vienen del agente, así que no cacheamos /api ni el WebSocket.
 */
const CACHE = "lazarus-shell-v2";

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(["/", "/index.html", "/icon.svg"])),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  // Nunca interceptamos datos en vivo del agente.
  if (url.pathname.startsWith("/api") || url.pathname.startsWith("/ws")) return;

  // Red primero; si falla, tiramos de caché. Solo devolvemos el shell ("/")
  // en navegaciones de página para no servir HTML como fallback de imágenes/assets.
  event.respondWith(
    fetch(request)
      .then((res) => {
        if (res.ok && url.origin === self.location.origin) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(request, copy));
        }
        return res;
      })
      .catch(() =>
        caches.match(request).then((r) => {
          if (r) return r;
          if (request.mode === "navigate") return caches.match("/");
          return new Response("", { status: 503, statusText: "Offline" });
        }),
      ),
  );
});
