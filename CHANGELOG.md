# Changelog

Todos los cambios notables de este proyecto se documentan aquí.

El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y el proyecto se adhiere a [Versionado Semántico](https://semver.org/lang/es/).

## [Sin publicar]

### Corregido
- Finales de línea forzados a LF en los scripts de shell (`.gitattributes`):
  evita el fallo `$'\r': command not found` al ejecutar los `.sh` en Termux
  cuando se editan desde Windows. El reinicio del agente tras una actualización
  ahora es fiable (exporta `SVDIR` y fuerza el relanzado supervisado si `sv`
  falla).

### Añadido
- Selección múltiple y acciones en lote en el explorador NAS: casilla por
  elemento, barra de selección con contador y botones **Mover** / **Borrar** /
  **Seleccionar todo** (visibles, respeta el filtro). Mover pide la carpeta
  destino una sola vez; borrar pide una única confirmación. La selección se
  limpia al cambiar de carpeta.
- Miniaturas reales en el explorador NAS: las imágenes muestran su miniatura
  (reutiliza `/api/files/thumb`, con icono de respaldo si falla) y los vídeos
  un icono multimedia diferenciado.
- Centro de alertas mejorado: el histórico se puede **filtrar por tipo**
  (Críticas/Avisos/Info/OK) con contadores por nivel, muestra la fuente y la
  fecha completa al pasar el ratón, y permite **vaciar solo el tipo filtrado**
  o todo el histórico (`DELETE /api/alerts?level=…`).
- Filtro de búsqueda por nombre en el explorador NAS: campo "Filtrar en esta
  carpeta…" que acota la lista al vuelo (sin distinguir acentos ni mayúsculas),
  con estado de "Sin resultados" y limpieza automática al cambiar de carpeta.
- Interruptor **"Organizar descargas en Películas y Series"** en Ajustes
  (`organizeMedia`), ahora editable desde el panel y con valor por defecto
  explícito en el agente. Permite desactivar la clasificación automática para
  descargar todo en la carpeta de medios.
- Asistente de **Puesta a punto** (onboarding): nueva vista en el panel que
  ejecuta el "doctor" de persistencia y muestra un veredicto tipo **semáforo**
  (verde/ámbar/rojo) con barra de progreso ("X de N requisitos listos"), una
  tarjeta **"Qué hacer ahora"** con los pasos pendientes priorizados (lo crítico
  primero) y su acción, la guía de pasos específica de tu fabricante y un
  **resumen de la suite** accionable:
  cada servicio ofrece **Instalar / Iniciar / Abrir** según su estado (al instalar,
  lleva al Panel para ver el progreso y los logs en vivo). La barra superior avisa
  con un punto ámbar/rojo cuando quedan ajustes pendientes.
- Comando único de actualización en caliente desde el PC
  (`install/update-from-pc.ps1`): compila el panel, empaqueta, normaliza saltos
  de línea a LF, copia por USB y aplica los cambios en Termux sin reinstalar.
  Opciones `-SkipBuild` y `-WebOnly`.
- Pruebas unitarias del agente con el runner nativo de Node (`npm test`,
  `node --test`, sin dependencias) cubriendo la heurística de clasificación de
  medios y el parseo de nombres de magnet/`.torrent`; integradas en CI.
- Organización automática de las descargas en `Media/Películas` y `Media/Series`
  según el nombre del torrent (heurística SxxExx, `1x03`, "temporada", "season",
  "capítulo", "episodio"). El nombre se deriva del `dn` del magnet o del campo
  `info.name` del `.torrent`. Configurable con `organizeMedia` (por defecto
  activo).
- Lazarus como handler del sistema para **enlaces magnet** y **archivos
  `.torrent`**: al pulsar un magnet en el navegador o abrir un `.torrent`
  descargado, Android ofrece "abrir con Lazarus" y el enlace/archivo se envía al
  agente local (loopback, sin token) y se añade a Transmission. Implementado con
  `intent-filter` para `magnet:` y `application/x-bittorrent` (más por extensión)
  en el APK, y captura del intent en `MainActivity`.
- Subida de archivos `.torrent` desde el panel de descargas (botón
  **"Subir .torrent"**) y nuevo endpoint `POST /api/downloads/file` que acepta el
  binario crudo y lo añade vía `metainfo` de Transmission.
- Galería de fotos estilo Immich: nueva vista **Fotos** que recorre el NAS
  (`DCIM` por defecto), agrupa por día y muestra una cuadrícula de miniaturas con
  visor a pantalla completa (lightbox con navegación y descarga).
- Carpetas de la galería configurables desde el servidor: ajustes
  `gallery.folders` (carpetas a analizar, recursivas) y `gallery.exclude`
  (subcarpetas a excluir), con un selector visual ("Carpetas") en la vista Fotos
  para elegir varias carpetas a la vez sin tocar la terminal.
- Endpoints `/api/files/gallery` (listado recursivo por fecha) y
  `/api/files/thumb` (miniaturas JPEG cacheadas). Las miniaturas usan la vía
  rápida de la miniatura EXIF embebida y, como respaldo, redimensionado con
  `jimp` serializado (1 a la vez) para no saturar dispositivos antiguos.
- Confianza en la red local: la API y el WebSocket no exigen token desde
  loopback ni LAN privada (configurable con `LAZARUS_TRUST_LAN=0`). El acceso
  remoto sigue requiriendo token.
- Campo `authRequired` en `/api/health` para que el panel detecte el "modo
  abierto" y se salte el login en la red de confianza.
- El APK launcher abre el panel local (`http://127.0.0.1:8420/`) por defecto,
  sin diálogo ni token.

### Cambiado
- Sustituidos los usos de `color-mix()` en CSS por colores estáticos para que el
  panel se vea correctamente en WebViews antiguos (Chrome 100 y anteriores).

## [0.1.0]

### Añadido
- Agente (Node.js sobre Termux) con métricas en vivo (CPU/RAM/disco/temperatura/
  batería) e historial.
- Panel web (React + Vite) instalable como PWA.
- Battery Guardian: pausa descargas por temperatura o batería baja.
- Explorador de archivos tipo NAS, descargas torrent (Transmission) y servidor
  multimedia (MiniDLNA).
- Suite instalable de un clic (Transmission + Tailscale + AdGuard Home).
- Persistencia con Termux:Boot y `termux-services`; acceso remoto guiado por
  Tailscale.
- Instalador "de un clic" desde el PC vía ADB.
- APK launcher (WebView) y notificación persistente en el dispositivo.
