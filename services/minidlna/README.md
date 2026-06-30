# DLNA para TV (MiniDLNA) en Lazarus

MiniDLNA (ReadyMedia) es un **servidor DLNA/UPnP ultraligero escrito en C**. Hace
que tu **SmartTV, consola o reproductor** vea la carpeta `Media` directamente en la
red local, **sin instalar nada en la tele**: aparece como una fuente de medios más.

Es la forma recomendada de servir vídeo en **dispositivos antiguos o de 32 bits**,
donde Jellyfin (que necesita el runtime de .NET) no está disponible o va pesado.

## Por qué MiniDLNA y no Jellyfin en equipos viejos

- **Sin .NET**: Jellyfin depende de `dotnet-runtime`, que Termux **no empaqueta
  para 32 bits (arm)**. MiniDLNA es C puro y existe para todas las arquitecturas.
- **Ligerísimo**: el daemon consume unos pocos MB de RAM; ideal para un móvil
  reciclado que hace de NAS.
- **Nativo para TV**: las SmartTV hablan DLNA/UPnP de fábrica. No hace falta app,
  cuenta ni transcodificado: la TV reproduce el archivo directamente.

## Qué hace Lazarus al instalarlo

1. Instala MiniDLNA (`apt-get install --no-install-recommends minidlna`, evitando
   arrastrar el compilador que recomienda la cadena de ffmpeg).
2. Escribe `~/.minidlna/minidlna.conf` apuntando a la carpeta de medios
   (`/storage/emulated/0/Media`), la misma donde **Transmission descarga**.
3. Arranca el daemon (`minidlnad ... -R`), que escanea la carpeta y se anuncia por
   **SSDP** para que los televisores lo descubran solos.

## Verlo en la TV

1. Asegúrate de que la TV está en la **misma red WiFi** que el dispositivo Lazarus.
2. En la TV, abre la fuente de **DLNA / "Servidores de medios" / UPnP** (según
   marca: "Casa Conectada", "Media Server", "Compartir contenido"...).
3. Aparecerá un servidor llamado **Lazarus**. Entra y navega por **Vídeo** →
   verás las películas descargadas. Selecciona y reproduce.

## Detalles técnicos

- **Puerto HTTP**: `8200` (descripción del dispositivo en
  `http://<ip-del-movil>:8200/rootDesc.xml` y estado en `http://<ip>:8200/`).
- **Descubrimiento**: SSDP por multicast UDP `239.255.255.250:1900`.
- **Re-escaneo**: `inotify` detecta archivos nuevos automáticamente; al arrancar se
  fuerza un re-escaneo con `-R`.
- **Config**: `~/.minidlna/minidlna.conf`; base de datos y caché de miniaturas en
  `~/.minidlna/cache`.

## Mando desde el panel

En la sección **Servicios** del panel puedes **arrancar/parar** MiniDLNA y ver si
está corriendo. El estado se detecta con `pgrep -f '[m]inidlnad'` (el truco de los
corchetes evita que la comprobación se detecte a sí misma).

## Limitaciones

- **Sin transcodificado**: MiniDLNA sirve el archivo tal cual. Si la TV no soporta
  un códec/contenedor concreto, no lo reproducirá. Para la mayoría de MP4/H.264 no
  hay problema. Si necesitas transcodificar, ahí sí encaja Jellyfin (en equipos con
  potencia y .NET disponible).
- **Misma red**: DLNA funciona en la LAN. Para acceso remoto, combínalo con el
  acceso por red privada (p. ej. Tailscale) en dispositivos compatibles.
