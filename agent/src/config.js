export const config = {
  port: Number(process.env.LAZARUS_PORT) || 8420,
  host: process.env.LAZARUS_HOST || "0.0.0.0",
  // Fuente de métricas:
  //  - "local": lee /proc del propio dispositivo (modo normal en Termux)
  //  - "adb":   modo agentless (lee un Android conectado por USB/ADB)
  //  - "mock":  modo demo sin dispositivo físico (ideal para pruebas/portfolio)
  source: ["adb", "mock"].includes(process.env.LAZARUS_SOURCE)
    ? process.env.LAZARUS_SOURCE
    : "local",
  // Confianza en la red local: desactivada por defecto por seguridad. Loopback
  // (el propio dispositivo y el APK launcher) siempre entra sin token; cualquier
  // otro equipo (LAN o remoto) debe presentar token salvo que el usuario active
  // explícitamente LAZARUS_TRUST_LAN=1 en una red doméstica de confianza.
  trustLan:
    process.env.LAZARUS_TRUST_LAN === "1" ||
    process.env.LAZARUS_TRUST_LAN === "true",
  // Tamaño máximo por subida de archivo al NAS (bytes; por defecto 4 GiB).
  uploadMaxBytes:
    Number(process.env.LAZARUS_UPLOAD_MAX_BYTES) || 4 * 1024 * 1024 * 1024,
  // Cada cuanto se difunden metricas a los clientes conectados (ms).
  metricsIntervalMs: Number(process.env.LAZARUS_METRICS_INTERVAL) || 2000,
  // Umbral de temperatura de bateria (°C) a partir del cual se avisa.
  batteryTempWarning: Number(process.env.LAZARUS_BATTERY_TEMP_WARN) || 40,
  // Nivel de carga recomendado maximo para preservar la bateria.
  batteryChargeCeiling: Number(process.env.LAZARUS_BATTERY_CEILING) || 80,
  // Conexion al daemon de Transmission (motor de descargas).
  transmission: {
    url:
      process.env.LAZARUS_TRANSMISSION_URL ||
      "http://127.0.0.1:9091/transmission/rpc",
    user: process.env.LAZARUS_TRANSMISSION_USER || null,
    pass: process.env.LAZARUS_TRANSMISSION_PASS || null,
  },
  // Carpeta raiz del NAS / explorador de archivos. Todo el acceso queda
  // confinado a este directorio (sin salir por path traversal).
  filesRoot: process.env.LAZARUS_FILES_ROOT || null,
  // TLS para servir el panel por HTTPS.
  //  - LAZARUS_TLS=1            -> HTTPS autofirmado (cifra el tráfico LAN).
  //  - LAZARUS_TLS_CERT/_KEY    -> rutas a un certificado real (p. ej. tailscale).
  tls: {
    enabled: process.env.LAZARUS_TLS === "1" || process.env.LAZARUS_TLS === "true",
    certPath: process.env.LAZARUS_TLS_CERT || null,
    keyPath: process.env.LAZARUS_TLS_KEY || null,
  },
};
