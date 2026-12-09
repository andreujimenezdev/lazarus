# Lazarus

[![Licencia: MIT](https://img.shields.io/badge/Licencia-MIT-34d399.svg)](LICENSE)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-34d399.svg)](CONTRIBUTING.md)
[![CI](https://github.com/andreujimenezdev/lazarus/actions/workflows/ci.yml/badge.svg)](https://github.com/andreujimenezdev/lazarus/actions/workflows/ci.yml)

**Lazarus** es un agente en Node.js y un panel de control web que se ejecutan sobre [Termux](https://termux.dev) para utilizar dispositivos Android como servidores domésticos.

El proyecto incluye monitorización del sistema y de la batería, gestión e instalación de servicios (Transmission, Tailscale, AdGuard Home, MiniDLNA, Jellyfin, Syncthing, PhotoPrism y Pi-hole), explorador de archivos, galería de fotos, organización de biblioteca multimedia y herramientas para mantener el servicio activo en segundo plano.

Documentación adicional: **[guía de instalación](docs/instalacion.md)** · **[persistencia](docs/persistencia.md)** · **[seguridad](docs/seguridad.md)** · **[compatibilidad](docs/compatibility.md)**.

## Casos de uso y limitaciones

Un dispositivo Android funciona bien en tareas ligeras de red o almacenamiento local moderado, pero tiene limitaciones en E/S masiva y cargas de CPU sostenidas.

| Caso de uso | Viabilidad |
|---|---|
| Bloqueo DNS (Pi-hole / AdGuard Home) | Alta |
| Nodo de sensores / cámara IP | Alta |
| Panel local / galería de fotos | Alta |
| VPN / acceso remoto (WireGuard / Tailscale) | Alta |
| Sincronización de archivos (Syncthing) | Media-alta |
| Servicios web ligeros / bots / tareas programadas | Media-alta |
| NAS / almacenamiento en red | Media (limitado por almacenamiento y red) |
| Streaming multimedia en reproducción directa (MiniDLNA / Jellyfin) | Media |
| Transcodificación de vídeo en tiempo real | Baja (consumo térmico y de CPU elevado) |

Más detalles en [`docs/compatibility.md`](docs/compatibility.md).

## Gestión de batería

Al mantener un teléfono conectado a la corriente de forma continua, el calor y la carga constante al 100% aceleran la degradación de la batería. Lazarus incorpora varias medidas para controlarlo:

- Lectura de nivel, estado de carga y temperatura.
- Alertas por temperatura elevada o nivel crítico.
- **Battery Guardian**: pausa automáticamente las descargas activas en Transmission cuando se supera el umbral de temperatura o la batería baja del mínimo configurado sin alimentación externa, y las reanuda al volver a valores normales.
- Recomendación y configuración de límite de carga (~80% en dispositivos con root).

## Arquitectura

```
┌─────────────────────────────┐        ┌──────────────────────────┐
│  Dispositivo Android        │        │  Navegador (PC / móvil)  │
│  (Termux)                   │        │   Panel web (React)      │
│  ┌───────────────────────┐  │        │                          │
│  │ Agente (Node.js)      │◀─┼─ HTTP/WS ─▶                       │
│  │  - métricas sistema   │  │        └──────────────────────────┘
│  │  - estado de batería  │  │
│  │  - gestor de servicios│  │
│  │  - archivos y medios  │  │
│  └───────────────────────┘  │
│   Termux:Boot (arranque)    │
│   Tailscale (red remota)    │
└─────────────────────────────┘
```

## Estructura del repositorio

```
.
├── agent/      # Servidor Node.js (API REST + WebSocket) que corre en Termux
├── web/        # Panel de control en React (Vite) + PWA
├── android/    # APK launcher (WebView) con captura de enlaces magnet y .torrent
├── install/    # Scripts de instalación y actualización por ADB o desde Termux
├── services/   # Definiciones y documentación de los servicios soportados
└── docs/       # Guías de instalación, persistencia, seguridad y compatibilidad
```

## Instalación y uso

### Modo demo (sin dispositivo Android)

Permite ejecutar el agente en el ordenador con datos simulados para probar la interfaz:

```bash
# 1. Compilar el panel web
cd web && npm ci && npm run build

# 2. Arrancar el agente con métricas simuladas
cd ../agent && npm ci && npm run demo
```

El panel queda disponible en `http://localhost:8420`.

### Opción A — Instalación desde PC por ADB

Con el dispositivo conectado por USB y la **Depuración USB** activada, el script instala Termux y sus complementos, copia los archivos del proyecto y configura el servicio:

```powershell
# Windows (PowerShell), desde la raíz del repositorio:
powershell -ExecutionPolicy Bypass -File install\deploy-from-pc.ps1
```

```bash
# macOS / Linux, desde la raíz del repositorio:
bash install/deploy-from-pc.sh
```

### Opción B — Instalación manual desde Termux

```bash
# 1. Instalar Termux desde F-Droid (la versión de Play Store está desactualizada)
# 2. Ejecutar el script de instalación:
curl -fsSL https://raw.githubusercontent.com/andreujimenezdev/lazarus/main/install/install.sh | bash
```

El script instala Node.js, descarga el repositorio, configura el arranque mediante Termux:Boot e inicia el agente.

La guía detallada se encuentra en **[docs/instalacion.md](docs/instalacion.md)**.

### Actualizar una instalación existente

Para aplicar cambios sobre un dispositivo ya configurado mediante USB:

```powershell
# Windows (PowerShell):
powershell -ExecutionPolicy Bypass -File install\update-from-pc.ps1
#   -SkipBuild  reutiliza web/dist ya compilado
#   -WebOnly    actualiza únicamente el panel web
```

### Entorno de desarrollo

```bash
# Terminal 1 — agente
cd agent && npm install && npm run dev

# Terminal 2 — panel web
cd web && npm install && npm run dev
```

En desarrollo, Vite sirve el panel en `http://localhost:5173`. En producción, el agente sirve el contenido estático compilado (`web/dist`) en `http://<ip-del-dispositivo>:8420`.

## Persistencia en Android

Android finaliza procesos en segundo plano de forma agresiva. Para mantener el agente y los servicios activos, Lazarus combina:

- Supervisión de procesos con `termux-services` (`runit`).
- Arranque automático tras reinicio con `Termux:Boot`.
- Adquisición de `termux-wake-lock`.
- Comprobación en el panel del estado de persistencia (`phantom process killer`, optimización de batería y servicios de Termux).

En **[docs/persistencia.md](docs/persistencia.md)** se documentan los ajustes específicos por versión de Android y fabricante, junto con los scripts `install/setup-adb.*`.

## Seguridad

- Autenticación mediante token en la API REST y WebSocket (comparación en tiempo constante con `crypto.timingSafeEqual`), excepto desde `loopback`. El acceso sin token desde red local puede activarse opcionalmente con `LAZARUS_TRUST_LAN=1`.
- Limitación de intentos de autenticación por IP con bloqueo temporal.
- Validación de `Origin` frente a CSRF en peticiones que modifican estado.
- Cabeceras HTTP de seguridad (`Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`).
- Subida de archivos en streaming con escritura atómica sobre ficheros `.part` y límite de tamaño.
- Acceso al sistema de archivos confinado al directorio raíz configurado, validando rutas reales (`realpath`/`lstat`) para impedir escapes mediante enlaces simbólicos.
- Soporte opcional para HTTPS (certificado propio o autofirmado) y acceso remoto cifrado a través de Tailscale.

Más información en **[docs/seguridad.md](docs/seguridad.md)**.

## Estado actual y hoja de ruta

### Implementado
- Agente HTTP/WebSocket con recolección de métricas (CPU, memoria, almacenamiento, temperatura y batería) e historial.
- **Battery Guardian** con histéresis y persistencia de torrents pausados.
- Explorador de archivos web (subida en streaming, descarga, renombrado, movimiento, borrado y operaciones en lote).
- Galería de fotos con generación de miniaturas cacheadas y paginación.
- Integración con Transmission, captura de enlaces `magnet:` y archivos `.torrent` desde el APK Android, y clasificación en `Películas` / `Series`.
- Organizador de biblioteca multimedia compatible con la estructura de Jellyfin (con previsualización dry-run).
- Gestión de servicios en Termux (Transmission, Tailscale, MiniDLNA, Jellyfin, Syncthing, PhotoPrism, AdGuard Home y Pi-hole).
- Diagnóstico de persistencia y asistente de configuración inicial en el panel.
- Modo demo simulado (`LAZARUS_SOURCE=mock`) y modo de lectura remota por ADB (`LAZARUS_SOURCE=adb`).
- Batería de pruebas automatizadas (`node --test`) e integración continua (web, agente y APK).

### Próximos pasos
- Ajuste de AdGuard Home sobre `proot` sin requerir root.
- Integración con `tailscale serve` y rotación de token desde el panel.
- Firma de APK para publicación de versiones.

## Contribuir

Consulta [`CONTRIBUTING.md`](CONTRIBUTING.md) para ver el flujo de desarrollo y estilo de código, [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) para las normas de participación y [`SECURITY.md`](SECURITY.md) para el reporte de vulnerabilidades.

## Licencia

[MIT](LICENSE) © Andreu Jiménez y contribuyentes.
