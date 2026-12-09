# Lazarus

[![Licencia: MIT](https://img.shields.io/badge/Licencia-MIT-34d399.svg)](LICENSE)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-34d399.svg)](CONTRIBUTING.md)
[![CI](https://github.com/andreujimenezdev/lazarus/actions/workflows/ci.yml/badge.svg)](https://github.com/andreujimenezdev/lazarus/actions/workflows/ci.yml)

> Resucita tu cajón de e-waste. Convierte móviles y tablets Android viejos en pequeños servidores self-hosted, sin destruir la batería.

**Lazarus** es un panel y un agente ligero que se instalan sobre [Termux](https://termux.dev) y convierten un dispositivo Android olvidado en un mini-servidor casero: monitorización en tiempo real, una **suite de servicios instalable con un clic** (Transmission, Tailscale y AdGuard Home), explorador de archivos tipo NAS, descargas torrent que se sirven en streaming a la SmartTV con MiniDLNA, persistencia tras reinicios y acceso remoto seguro — todo cuidando la salud de la batería como una característica de primera clase.

> ¿Solo quieres instalarlo? Ve directo a la **[guía de instalación paso a paso](docs/instalacion.md)**.

## Por qué

- Hay entre **5.000 y 10.000 millones de móviles dormidos** en cajones del mundo (≈1 por persona). Casi ninguno se recicla.
- El **self-hosting** vive un renacimiento (privacidad, ahorro de SaaS, soberanía de datos), pero te empuja a *comprar* hardware (Raspberry Pi, mini-PC).
- Lazarus junta las dos cosas: **no compres nada, revive lo que ya tienes muerto.**

## Qué hace bien un Android viejo como servidor

Estos dispositivos brillan en tareas ligeras, de red, con sensores o pantalla. Sufren en almacenamiento masivo y CPU intensiva sostenida.

| Caso de uso | Viabilidad |
|---|---|
| Pi-hole / AdGuard (bloqueo de anuncios) | Excelente |
| Nodo de sensores / cámara IP | Excelente |
| Dashboard de pared / marco de fotos (Immich) | Excelente |
| VPN personal (WireGuard / Tailscale) | Muy bueno |
| Sync / backup (Syncthing) | Bueno |
| Web / API / bots / cron / n8n | Bueno |
| NAS / Samba | Regular (almacenamiento limitado) |
| Jellyfin/Plex *direct play* | Regular |
| Jellyfin/Plex *transcodificando* | Evitar (calor + batería) |

Ver [`docs/compatibility.md`](docs/compatibility.md) para el detalle.

## La batería no es un problema, es una *feature*

Un servidor 24/7 siempre enchufado al 100% + calor = batería hinchada en meses. Lazarus lo trata como ciudadano de primera:

- Monitoriza nivel, temperatura y estado de la batería.
- Recomienda y (con root) puede aplicar límite de carga al ~80%.
- Avisa de temperaturas peligrosas.
- Bonus: la batería actúa como **SAI gratis** ante cortes de luz.

## Arquitectura

```
┌─────────────────────────────┐        ┌──────────────────────────┐
│  Móvil Android (Termux)     │        │  Tu navegador (PC/móvil) │
│  ┌───────────────────────┐  │        │   Panel web (React)      │
│  │ Agente (Node.js)      │◀─┼─ HTTP/WS┼──▶                       │
│  │  - métricas sistema   │  │        └──────────────────────────┘
│  │  - salud de batería   │  │
│  │  - gestor de servicios│  │
│  └───────────────────────┘  │
│   Termux:Boot (persistencia)│
│   Tailscale (acceso remoto) │
└─────────────────────────────┘
```

## Estructura del repo

```
.
├── agent/      # Node.js: corre en el móvil dentro de Termux
├── web/        # Panel de control en React (Vite) + PWA instalable
├── android/    # APK launcher (WebView) para el móvil del día a día
├── install/    # Instaladores: un clic desde PC (deploy-from-pc.*), actualización en caliente (update-from-pc.ps1) y una línea en Termux
├── services/   # Definiciones y docs de los servicios (Transmission, Tailscale, AdGuard Home, MiniDLNA, Pi-hole)
└── docs/       # Compatibilidad y guías (incl. instalacion.md)
```

## Inicio rápido

### Probar sin móvil (Modo Demo en 10 segundos)

Si solo quieres explorar el panel y sus métricas en vivo desde tu ordenador (sin conectar ningún Android):

```bash
# 1. Compila el panel web
cd web && npm ci && npm run build

# 2. Arranca el agente con datos simulados de un Android resucitado
cd ../agent && npm ci && npm run demo
```

Abre `http://localhost:8420` (en `localhost` entra directo sin pedir token).

### Opción A — Un clic desde el PC (recomendada)

Conecta el Android viejo por USB (con **Depuración USB** activada) y ejecuta un
único script: instala Termux + plugins, copia Lazarus, lo instala dentro del
móvil y te abre el panel. No tocas la terminal del móvil.

```powershell
# Windows (PowerShell), desde la carpeta del repo:
powershell -ExecutionPolicy Bypass -File install\deploy-from-pc.ps1
```

```bash
# macOS / Linux, desde la carpeta del repo:
bash install/deploy-from-pc.sh
```

### Opción B — Manual en el móvil (Termux)

```bash
# 1. Instala Termux desde F-Droid (NO desde Play Store)
# 2. Lanza el instalador de Lazarus:
curl -fsSL https://raw.githubusercontent.com/andreujimenezdev/lazarus/main/install/install.sh | bash
```

El instalador prepara Node, descarga Lazarus, configura el arranque automático (Termux:Boot) y levanta el agente.

Guía detallada para no técnicos (ambas opciones): **[docs/instalacion.md](docs/instalacion.md)**.

### Actualizar una instalación existente

Para aplicar cambios (panel y/o agente) sobre un Lazarus ya instalado, sin
reinstalar nada: conecta el dispositivo por USB y ejecuta la actualización en
caliente (compila el panel, copia el código y reinicia el servicio en Termux).

```powershell
# Windows (PowerShell), desde la carpeta del repo:
powershell -ExecutionPolicy Bypass -File install\update-from-pc.ps1
#   -SkipBuild  reutiliza el web/dist ya compilado
#   -WebOnly    aplica solo el panel (no toca el agente)
```

### Desarrollo (en tu PC)

```bash
# Terminal 1 — agente
cd agent && npm install && npm run dev

# Terminal 2 — panel web
cd web && npm install && npm run dev
```

Abre el panel en `http://localhost:5173`. En el móvil, el agente sirve el panel ya compilado en `http://<ip-del-movil>:8420`.

## Persistencia (que Android no lo mate)

El mayor reto en Android es que mata procesos en segundo plano. Lazarus aplica
una defensa por capas: servicio supervisado con `termux-services` (auto-reinicio),
arranque con Termux:Boot, `termux-wake-lock`, y guía para desactivar el Phantom
Process Killer y la optimización de batería. El panel incluye un **"doctor" de
persistencia** que verifica en vivo lo que puede. Guía completa por fabricante en
**[docs/persistencia.md](docs/persistencia.md)** (script ADB en `install/setup-adb.*`).

## Seguridad

El panel exige token en toda la API y el WebSocket (comparación en tiempo
constante), salvo desde loopback (el propio dispositivo y el APK launcher). En
redes domésticas de confianza puede habilitarse el acceso abierto en LAN con
`LAZARUS_TRUST_LAN=1`. Incluye protección anti-fuerza bruta con bloqueo temporal
y alerta, validación de `Origin` contra CSRF en peticiones mutables, cabeceras
de seguridad (CSP estricta, anti-clickjacking, etc.), subidas en streaming sin
cargar archivos en RAM y acceso a archivos confinado al NAS con validación
`realpath`/`lstat` contra enlaces simbólicos. El transporte puede cifrarse por
HTTPS (certificado propio o autofirmado); para acceso remoto, **Tailscale ya
cifra el tránsito**. Detalles y recomendaciones en **[docs/seguridad.md](docs/seguridad.md)**.

## Roadmap

- **Hecho**: agente + panel con métricas en vivo (CPU/RAM/disco/temp/**batería**),
  historial con sparklines, **Battery Guardian** (pausa descargas por temperatura/batería),
  explorador de archivos (NAS), galería de fotos por día, descargas torrent (Transmission)
  con **handler del sistema** para enlaces magnet y `.torrent` y organización automática
  en `Películas`/`Series`, servidor multimedia **MiniDLNA** (ligero, multi-arch) con
  pipeline **descarga → carpeta de medios → SmartTV (DLNA/UPnP)**, **suite instalable de
  un clic** (Transmission + Tailscale + AdGuard Home), acceso remoto guiado (Tailscale),
  arranque/parada de servicios y persistencia (Termux:Boot), **asistente de puesta a punto**
  (onboarding con semáforo verde/ámbar/rojo y guía por fabricante), ajustes persistentes,
  centro de alertas, modo demo agentless por ADB, **pruebas automatizadas** (`node --test`)
  en CI e instaladores desde el PC: **"de un clic"** (`install/deploy-from-pc.*`) y
  **actualización en caliente** (`install/update-from-pc.ps1`).
- **En curso**: AdGuard Home vía proot, bloqueo DNS para toda la red sin root.
- **Siguiente**: endurecer acceso remoto (HTTPS / `tailscale serve`),
  empaquetado como APK firmado, clúster de varios dispositivos.

## Estado

**Validado en dispositivo Android real** (Motorola Moto G5 Plus, Android 8.1, 32 bits):
pipeline torrent → MiniDLNA → SmartTV LG funcionando, e instalación de un clic desde
PC probada de principio a fin. Contribuciones y pruebas con distintos modelos de móvil
muy bienvenidas.

## Contribuir

Lazarus es un proyecto comunitario y toda ayuda es bienvenida: código, docs,
traducciones y, muy especialmente, **probarlo en distintos modelos de móvil**.

- Cómo empezar: [`CONTRIBUTING.md`](CONTRIBUTING.md)
- Normas de convivencia: [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)
- Reportar vulnerabilidades: [`SECURITY.md`](SECURITY.md)

## Licencia

[MIT](LICENSE) © Andreu Jiménez y los contribuyentes de Lazarus.
