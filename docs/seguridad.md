# Seguridad de Lazarus

Lazarus expone un panel de control con acceso a archivos, descargas y servicios
del dispositivo. Esta página explica **qué protege**, **cómo** y **qué decisiones
tomar** según cómo accedas a él.

## Modelo de amenazas (resumido)

| Quién | Riesgo | Mitigación en Lazarus |
|---|---|---|
| Otro dispositivo de tu LAN | Leer el token en claro / acceder al panel | Token obligatorio + (opcional) HTTPS |
| Fuerza bruta del token | Adivinar el token probando | Rate limiting + bloqueo temporal + alerta |
| Internet abierto | Exposición pública del panel | **No abras puertos**; usa Tailscale |
| Path traversal en archivos | Salir de la carpeta del NAS | Rutas confinadas (`resolveSafe`) |
| XSS / clickjacking en el panel | Inyección o embebido malicioso | CSP estricta + cabeceras de seguridad |

## Lo que ya hace el agente

### Autenticación
- Token aleatorio de 24 bytes, persistido en `.lazarus-token` (permisos `0600`).
- Comparación en **tiempo constante** (`crypto.timingSafeEqual`) para evitar
  ataques de temporización.
- Requerido en **toda** la API (`/api/*`, salvo `/api/health`) y en el WebSocket.

### Anti-fuerza bruta
- Limitador en memoria por IP: tras **8 intentos fallidos** en 5 minutos, esa IP
  queda **bloqueada 5 minutos** (HTTP `429` con `Retry-After`).
- Aplica tanto a la API REST como al WebSocket.
- Al activarse el bloqueo se levanta una **alerta de seguridad** en el panel.

### Cabeceras de seguridad (todas las respuestas)
- `Content-Security-Policy` estricta (`default-src 'self'`).
- `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy: no-referrer` (evita filtrar el token por `Referer`),
  `Permissions-Policy` mínima, `Cross-Origin-Opener-Policy: same-origin`.
- `Strict-Transport-Security` solo cuando se sirve por HTTPS.
- Cabecera `X-Powered-By` desactivada.

### Otros
- Límite de cuerpo de petición de **1 MB**.
- Acceso a archivos confinado a la carpeta raíz del NAS (sin path traversal).

## HTTPS (cifrado del transporte)

Por defecto el agente sirve por **HTTP**. Tienes tres escenarios:

### 1. Acceso remoto con Tailscale (recomendado)
El tráfico entre dispositivos de tu **tailnet** ya va **cifrado de extremo a
extremo** (WireGuard). No necesitas HTTPS para acceder de forma segura desde
fuera de casa: entra por la IP/nombre de Tailscale del dispositivo.

> Bonus: con `tailscale cert` puedes obtener un certificado real y pasárselo a
> Lazarus (ver opción 2) para tener HTTPS válido sin avisos del navegador.

### 2. Certificado propio
Si tienes un certificado y su clave (p. ej. de `tailscale cert` o una CA propia):

```bash
LAZARUS_TLS_CERT=/ruta/cert.pem LAZARUS_TLS_KEY=/ruta/key.pem node src/index.js
```

El panel pasará a servirse por `https://` sin avisos del navegador.

### 3. HTTPS autofirmado (cifra la LAN)
Para cifrar el tráfico dentro de tu red sin gestionar certificados:

```bash
LAZARUS_TLS=1 node src/index.js
```

Lazarus genera un certificado autofirmado (lo persiste en `.lazarus-tls.crt/.key`).
Cifra el tránsito, pero **el navegador mostrará un aviso la primera vez** porque
no hay una CA que valide la identidad. Acéptalo una vez y listo.

## Recomendaciones prácticas

- **En casa, por la LAN**: el token es suficiente para la mayoría. Si compartes
  red con gente en quien no confías del todo, activa HTTPS autofirmado
  (`LAZARUS_TLS=1`).
- **Fuera de casa**: usa **Tailscale**. Nunca abras el puerto 8420 en el router.
- **No compartas el token** ni lo pegues en URLs que queden en historiales
  públicos. El panel limpia el token de la URL automáticamente tras entrar.
- Mantén el dispositivo con el bloqueo de pantalla activo.

## Pendiente / roadmap de seguridad

- [ ] `tailscale serve` integrado (HTTPS válido en un clic dentro de la tailnet).
- [ ] Botón de **rotar token** desde el panel.
- [ ] Registro de accesos (auditoría) opcional.
