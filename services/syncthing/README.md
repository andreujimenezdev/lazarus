# Syncthing en Lazarus

Syncthing es una herramienta de **sincronización continua de carpetas** entre
dispositivos, **cifrada de extremo a extremo, peer-to-peer y sin nube**. En
Lazarus cumple el papel de **copia de seguridad automática** (el "Google Photos
del pobre"): la galería de tu móvil del día a día se respalda sola en el
Android-servidor y, como cae en el almacenamiento del dispositivo, queda visible
en el **NAS** del panel.

## Por qué encaja en un Android viejo (y por qué no Immich)

- **Ligero de verdad**: está escrito en **Go**, es un único binario, multi-arch
  (funciona en `arm` de 32 bits y en `arm64`), sin root y con poco consumo.
- **Sin pila pesada**: Immich necesita Docker + PostgreSQL/pgvector + Redis + un
  microservicio de ML en Python, y **no soporta 32 bits**. En hardware reciclado
  es inviable. Syncthing resuelve la parte importante (que tus fotos se guarden
  solas en tu servidor) sin nada de eso.
- **Privado**: el tráfico va cifrado y directo entre tus equipos; no pasa por
  servidores de terceros.

> ¿Quieres además galería web con búsqueda/IA? Mira `services/photoprism`
> (opcional y solo recomendable en dispositivos de 64 bits con RAM).

## Qué hace Lazarus al instalarlo

1. Instala Syncthing (`pkg install -y syncthing`).
2. Genera la configuración y **abre la GUI a la red local**. Por defecto Syncthing
   solo escucha en `127.0.0.1:8384` (inaccesible desde otros equipos); Lazarus la
   pone en `0.0.0.0:8384` para que puedas administrarla desde el navegador.
3. Arranca el daemon (`syncthing serve --no-browser`). El auto-arranque del agente
   lo vuelve a levantar tras un reinicio (junto con Termux:Boot).

## Primer uso

1. Abre la GUI de Syncthing en `http://<ip-del-movil>:8384`.
2. **Pon una contraseña a la GUI** (Actions → Settings → GUI): al exponerla a la
   red conviene protegerla. Marca también "Use HTTPS for GUI" si quieres.
3. En tu **móvil del día a día**, instala la app **Syncthing** (Android: F-Droid
   o Play; iOS: "Möbius Sync").
4. **Empareja** ambos: en cada lado, añade el *Device ID* del otro (Actions →
   Show ID muestra un QR fácil de escanear).
5. **Comparte la carpeta de fotos** del móvil (p. ej. `DCIM/Camera`) y acéptala
   en el servidor Lazarus. Recomendado: en el servidor pon el tipo de carpeta en
   **"Solo recibir" (Receive Only)** para que actúe como copia de seguridad y no
   reescriba tu móvil.

A partir de ahí, cada foto nueva se copia sola al servidor. La verás en el panel,
sección **Archivos**, dentro de la carpeta de destino que elijas.

## Detalles técnicos

- **GUI / API**: puerto `8384` (HTTP).
- **Sincronización entre dispositivos**: puerto `22000` (TCP/QUIC) y
  descubrimiento local por `21027/UDP`.
- **Config**: `~/.config/syncthing/config.xml` (en Termux,
  `~` = `/data/data/com.termux/files/home`).
- **Estado en el panel**: se detecta con `pgrep -f '[s]yncthing'` (el truco de los
  corchetes evita que la comprobación se detecte a sí misma).

## Mando desde el panel

En **Servicios** puedes **arrancar/parar** Syncthing y ver si está corriendo.

## Limitaciones y consejos

- **Espacio**: las fotos ocupan. Si el móvil-servidor tiene ranura microSD, apunta
  la carpeta de Archivos del NAS (Ajustes → carpeta de archivos) a la SD y guarda
  ahí los respaldos.
- **Seguridad**: al abrir la GUI a la red, **pon contraseña** (paso 2). El tráfico
  de sincronización ya va cifrado de por sí.
- **Acceso remoto**: combínalo con Tailscale para sincronizar también cuando el
  móvil del día a día está fuera de casa.
