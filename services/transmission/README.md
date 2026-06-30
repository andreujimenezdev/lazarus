# Transmission en Lazarus

Transmission es un **cliente de torrents ligero** con control remoto por RPC
(JSON sobre HTTP). Es el motor que alimenta el panel de **Descargas** de Lazarus:
añades un enlace magnet desde la web y Transmission lo baja en segundo plano.

Forma parte de la **suite Lazarus** (se instala de una vez junto a Tailscale y
AdGuard Home).

## Sin proot: nativo en Termux

Transmission está empaquetado nativo en Termux (`transmission`), así que **no
necesita proot-distro**. Es muy liviano en RAM, CPU y batería: ideal para un
dispositivo reciclado.

## Instalación manual (referencia)

El botón "Instalar la suite" del panel automatiza estos pasos. A mano:

```bash
# 1. Instala Transmission
pkg install -y transmission

# 2. Arranca el daemon (deja el RPC en http://0.0.0.0:9091)
transmission-daemon
```

Para detenerlo:

```bash
pkill -f transmission-daemon
```

## Integración con el flujo de medios

Lazarus une **descargas y biblioteca** automáticamente:

- Cada torrent que añades desde el panel se descarga en la **carpeta de medios**
  del NAS (ajuste `mediaDir`, por defecto `Media`). Lazarus la crea sola.
- Como la descarga cae dentro del NAS, el botón **"Abrir en Archivos"** te lleva
  directo a ella en el explorador.
- Apunta la biblioteca de **Jellyfin** a esa misma carpeta y, con un clic en
  "Escanear biblioteca", lo descargado aparece listo para reproducir.

## Configuración (RPC)

El agente habla con Transmission por su RPC. Si proteges el RPC con usuario y
contraseña, configúralos en **Ajustes → Descargas (Transmission)**:

- URL del RPC: `http://127.0.0.1:9091/transmission/rpc`
- Usuario / contraseña: opcionales (solo si los activaste en Transmission).

## Notas y limitaciones en Android

- **Persistencia**: Lazarus reanuda el daemon al arrancar el agente
  (`autostartInstalled`), y el agente lo arranca **Termux:Boot** tras reiniciar.
- **Batería y calor**: el **Battery Guardian** puede pausar descargas si la
  temperatura sube o la batería baja sin estar enchufado.
- **Almacenamiento**: ejecuta `termux-setup-storage` una vez para que Termux
  acceda al almacenamiento compartido del dispositivo.

## Roadmap de la integración

- [x] Arranque/parada desde el panel.
- [x] Descarga directa a la carpeta de medios del NAS.
- [x] Reanudación automática (persistencia).
- [ ] Selección de archivos dentro de un torrent desde el panel.
- [ ] Límites de velocidad y programación horaria desde Ajustes.
