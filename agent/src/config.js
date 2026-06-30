export const config = {
  port: Number(process.env.LAZARUS_PORT) || 8420,
  host: process.env.LAZARUS_HOST || "0.0.0.0",
  // Fuente de métricas: "local" (lee /proc del propio dispositivo, modo normal
  // en Termux) o "adb" (modo agentless: lee un Android conectado por ADB).
  source: process.env.LAZARUS_SOURCE === "adb" ? "adb" : "local",
  // Confianza en la red local: si está activo (por defecto), las conexiones
  // desde el propio dispositivo (loopback) y desde la LAN privada entran sin
  // token. El acceso remoto (IP pública o Tailscale) siempre exige token.
  // Desactívalo con LAZARUS_TRUST_LAN=0 para exigir token también en la LAN.
  trustLan: process.env.LAZARUS_TRUST_LAN !== "0" &&
    process.env.LAZARUS_TRUST_LAN !== "false",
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
