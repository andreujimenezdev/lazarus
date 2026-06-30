# Jellyfin en Lazarus

Jellyfin es un **servidor multimedia libre**: organiza tus películas, series y
música y las reproduce en streaming a cualquier dispositivo (móvil, tele, web),
sin cuotas ni nube de terceros. Es la pieza que cierra el pipeline de Lazarus:
**descargas (Transmission) → carpeta del NAS → Jellyfin las sirve**.

## Sin proot: nativo en Termux

Desde finales de 2025 Jellyfin está empaquetado nativo en Termux
(`jellyfin-server`), así que **no hace falta proot-distro**. Corre directamente
sobre el runtime de .NET de Termux, más ligero y rápido.

## Instalación manual (referencia)

El botón "Instalar" del panel automatiza estos pasos. A mano:

```bash
# 1. Runtime de .NET (Jellyfin está escrito en C#)
pkg install -y dotnet-runtime-9.0 aspnetcore-runtime-9.0

# 2. El servidor
pkg install -y jellyfin-server

# 3. Arrancar (queda en http://0.0.0.0:8096)
jellyfin
```

Si ves errores de red al arrancar, usa el flag `--nonetchange`:

```bash
jellyfin --nonetchange
```

Si el transcodificado falla por ffmpeg, apúntalo al de Termux:

```bash
jellyfin --ffmpeg $(which ffmpeg)
```

## Configuración recomendada

1. Abre `http://<IP-del-dispositivo>:8096` y completa el asistente.
2. Al añadir una biblioteca, apunta la carpeta a tu **carpeta de descargas del
   NAS** (la misma que usa Transmission). Así lo que bajas aparece solo en
   Jellyfin.
   - Ruta típica del almacenamiento compartido en Termux:
     `/storage/emulated/0/...` (tras `termux-setup-storage`).

## Notas y limitaciones en Android

- **Reproducción directa (direct play)**: fluida incluso en aparatos modestos,
  porque el dispositivo cliente hace el trabajo. Es el modo ideal.
- **Transcodificado**: convertir vídeo sobre la marcha es muy exigente; en
  móviles/tablets antiguos puede ir lento. Recomendado: reproducir formatos
  compatibles con el cliente para evitarlo.
- **Calor y batería**: el transcodificado calienta el aparato. El **Battery
  Guardian** de Lazarus ayuda a proteger la batería pausando descargas si sube la
  temperatura.
- **Persistencia**: arranca Jellyfin al inicio con Termux:Boot (fase posterior).
- **Acceso remoto**: combínalo con Tailscale para verlo fuera de casa.

## Roadmap de la integración

- [ ] Arranque automático con Termux:Boot.
- [ ] Botón de "iniciar/detener" desde el panel.
- [ ] Detección de la carpeta de descargas y pre-configuración de la biblioteca.
