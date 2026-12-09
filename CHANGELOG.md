# Changelog

Todos los cambios notables de este proyecto se documentan aquí.

El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/)
y el proyecto se adhiere a [Versionado Semántico](https://semver.org/lang/es/).

## [0.4.0] - 2026-12-07

### Añadido
- **Modo demo sin dispositivo físico (`npm run demo` / `LAZARUS_SOURCE=mock`)**:
  simula un Android resucitado (métricas en vivo, batería, sparklines, descargas,
  servicios, Tailscale y persistencia) para probar el panel en segundos desde un PC.
- **Organizador de biblioteca para Jellyfin** (`POST /api/media/organize` + panel
  Multimedia): plan dry-run revisable que normaliza `Cap.NNN`/`1x03` a `SxxEyy`,
  estructura temporadas/películas, elimina `.url` y respeta descargas `.part`.
- **Protección CSRF (`originGuard`)** en mutaciones `/api/*` y validación de
  enlaces simbólicos (`realpath`/`lstat`) en todas las operaciones del NAS y galería.
- **Subidas en streaming** en `POST /api/files/upload` con fichero temporal
  `.part` atómico, límite de tamaño (`413`) y limpieza ante abortos del cliente.
- **Batería de tests ampliada** (42 tests con `node --test`) cubriendo archivos,
  symlinks, subidas, seguridad, Battery Guardian, ajustes, organizador, modo demo
  e integración HTTP.

### Cambiado
- **Seguridad por defecto endurecida**: `trustLan` desactivado por defecto
  (loopback sigue entrando directo; LAN abierta opcional vía `LAZARUS_TRUST_LAN=1`),
  y Syncthing/PhotoPrism restringidos a `127.0.0.1` (con contraseña aleatoria en
  PhotoPrism).
- **Arquitectura modular del agente**: `agent/src/index.js` dividido en `app.js`,
  routers por dominio (`routes/*`) y `settings/sanitize.js`. Versiones alineadas
  a `0.4.0` y CI actualizada a Node 22 LTS con `npm ci`.
- **Bucle de métricas *single-flight*** con aislamiento de fallos por subsistema.

### Corregido
- **Battery Guardian**: conserva `pausedIds` (y los persiste en disco) si
  Transmission está caído o falla un `start`, reintentando en el siguiente tick,
  y libera correctamente los torrents al desactivar el guardián mientras retenía
  descargas.
- **Indicador compacto de batería en Inicio**: corregida la lectura de
  `battery.level` (antes `battery.percent`).

## [0.3.0]

### Corregido
- **Login de token mostrado por error cuando el agente no responde**: al abrir
  el panel, si `GET /api/health` fallaba (agente caído o Termux cerrado por
  Android), el panel caía en el login de token como salvaguarda, lo que hacía
  parecer que Lazarus pedía token en local. Ahora se distingue "sin conexión"
  de "hace falta token": si el agente no responde se muestra una pantalla
  "Sin conexión con el agente" con botón de reintentar y reintentos automáticos
  cada 4 s (el panel entra solo en cuanto el agente vuelve). El login de token
  SOLO aparece si el agente responde explícitamente `authRequired: true`
  (acceso remoto por IP pública/Tailscale).
- **Caché del panel tras actualizar**: el `index.html` del SPA se servía sin
  `Cache-Control`, así que el navegador podía cachearlo y, tras una
  actualización, seguir referenciando el JS viejo (UI congelada). Ahora
  `index.html` se sirve con `no-cache, no-store, must-revalidate` y los assets
  (con hash en el nombre) con caché larga e inmutable.
- **Scrollbar fina y sutil** en el WebView de Android (la nativa era gruesa y
  propia de escritorio).

### Añadido
- **Auto-arranque del agente desde el launcher**: al abrir Lazarus, si el agente
  no responde (Termux cerrado por Android o proceso matado), el launcher lo
  levanta solo. Estrategia por capas: primero `RUN_COMMAND` de Termux silencioso
  (sin sacar Termux a primer plano); si no basta en ~6 s, fallback abriendo
  Termux (su shell login arranca `runsvdir` → servicio). En cuanto el agente
  responde, recarga el panel. Requiere el permiso `com.termux.permission.RUN_COMMAND`
  (se pide la primera vez que hace falta) y `allow-external-apps=true` en Termux,
  que el instalador ahora activa automáticamente.
- **Estados vacíos y skeletons unificados**: nuevo componente `EmptyState`
  (icono + título + pista + acción opcional) y skeletons de carga
  (`DownloadsSkeleton`, `FilesSkeleton`, `CardGridSkeleton`,
  `GallerySkeleton`) con animación shimmer (y sin animación si el usuario
  pide `prefers-reduced-motion`). Sustituyen los "Cargando…" en texto plano
  y los estados vacíos dispersos en Descargas, Archivos, Galería y Servicios.
  Los skeletons usan los mismos contenedores que las listas reales para que el
  paso skeleton→contenido no repinte el layout.

### Cambiado
- **Diálogos nativos sustituidos por modales in-app**: se eliminan los 7 usos
  de `window.prompt`/`confirm` en Archivos (renombrar, mover, crear carpeta,
  borrar y borrar en lote) y Descargas (quitar torrents en lote). Los nuevos
  `ConfirmDialog`/`PromptDialog` son on-brand, no bloqueantes, con teclado
  (Enter acepta, Esc cancela) y foco gestionado. `prompt()` nativo puede venir
  desactivado en algunos WebViews de Android, así que renombrar/mover dejan de
  depender de él. Botones con etiquetas verbo+objeto ("Borrar", "Renombrar",
  "Mover", "Crear") y variante peligrosa para borrados.
- **Navegación rediseñada a un solo nivel con barra inferior de 5** (Inicio,
  Descargas, Archivos, Multimedia, Ajustes). Se elimina el nivel intermedio
  "Panel" cuyas secciones estaban ocultas tras un botón opaco: ahora los
  destinos diarios son pestañas primarias, siempre visibles y al alcance del
  pulgar. La barra superior pasa a ser ligera (marca + estado de conexión +
  salir). El historial atrás/adelante y los enlaces profundos antiguos
  (`#/dashboard`, `#/settings`, `#/gallery`, `#/onboarding`, `#/launcher`)
  se mapean a las nuevas vistas.
- **Sistema se reorganiza en Inicio**: vista compacta de CPU / Memoria /
  Temperatura / Batería con barras, y el detalle completo (tarjetas, histórico
  y batería) queda plegado tras "Ver detalle del sistema" para no cargar el
  arranque del panel.
- **Multimedia unifica los tres accesos de "Fotos"** en una sola pestaña con
  sub-pestañas Fotos / Jellyfin.
- **Ajustes agrupa Servicios y Puesta a punto** como sub-pestañas, con un
  indicador en "Puesta a punto" cuando hay requisitos pendientes. Esta deja de
  ser un elemento fijo en la navegación principal.

### Añadido
- **Agrupación de episodios por serie** (ajuste `groupSeries`, activo por defecto):
  las descargas de series se guardan en `Media/Series/<nombre de la serie>` en
  vez de quedar cada capítulo suelto, para que Jellyfin las organice como una
  sola serie con varios episodios. El nombre se extrae del torrent quitando
  corchetes y marcadores de episodio (`Cap.101`, `S01E02`, `1x03`…). Se puede
  desactivar desde Ajustes si la heurística no encaja con tus releases; así
  cada capítulo va directo a `Media/Series`.

### Corregido
- **Clasificación de series**: la heurística no reconocía el formato `Cap.xxx`
  (p. ej. `33 Dias [HDTV 720p][Cap.101]`), muy habitual en releases en español,
  de modo que esas series caían en `Películas`. Ahora `SERIES_RE` detecta
  `Cap.101`, `Cap 101` y `Cap101`. Cubierto con tests nuevos.

### Cambiado
- **Barra superior rediseñada y fija (sticky)**: el estado de conexión pasa a
  ser un indicador con punto pulsante (no un botón), la navegación va en una
  sola fila compacta y el conjunto queda fijo al hacer scroll. Libera el ~40 %
  de alto superior que ocupaban los botones escalonados y evita que el nav
  desaparezca al bajar.
- **Sub-pestañas del Panel ahora sticky** debajo de la barra superior, de modo
  que Sistema / Descargas / Archivos / Servicios / Multimedia siempre quedan a
  un toque sin tener que volver arriba.
- Estado activo de botones y pestañas con fondo acento (antes un borde fino
  apenas perceptible).

### Añadido
- **Sub-pestañas en el Panel** para eliminar el scroll interminable: el dashboard
  se divide en Sistema / Descargas / Archivos / Servicios / Multimedia, cada una
  con su propio grupo de secciones. Contadores en las pestañas: número de
  descargas activas en "Descargas" y de alertas en "Sistema".
- **Torrents finalizados agrupados y colapsados**: las descargas al 100 %
  (incluida la compartición) se recogen bajo "Finalizados (N)", plegado por
  defecto, para que no ensucien el listado de lo que está en curso.

### Corregido
- Temperatura de CPU disparatada (marcaba ~82 °C con la CPU real a ~40 °C). El
  agente tomaba el **máximo de todas** las zonas térmicas del kernel, colándose
  sensores que no son de CPU (carcasa/"sys-therm" mal calibrada) o que ni
  siquiera son temperatura (voltaje de batería, corriente, sensores a −40 °C).
  Ahora `getCpuTemp` filtra por **tipo de zona** (`cpu*`, `cpuss`, `tsens`…),
  descarta lecturas fuera de rango (5–120 °C) y, si no hay zonas de CPU
  identificables, usa la **mediana** en vez del máximo. Además la alerta de
  temperatura del sistema usa un umbral realista de CPU (85 °C) en lugar del de
  batería, evitando falsas alarmas a 40–44 °C.
- Finales de línea forzados a LF en los scripts de shell (`.gitattributes`):
  evita el fallo `$'\r': command not found` al ejecutar los `.sh` en Termux
  cuando se editan desde Windows. El reinicio del agente tras una actualización
  ahora es fiable (exporta `SVDIR` y fuerza el relanzado supervisado si `sv`
  falla).

### Corregido
- Jellyfin no arrancaba en Termux (arm64): el *apphost* fallaba con
  `Failed to resolve libhostfxr.so` / "You must install .NET" porque no
  localizaba el runtime. Ahora el servicio se lanza con `DOTNET_ROOT` apuntando
  a `$PREFIX/lib/dotnet` y vía `dotnet …/jellyfin.dll`. Validado: responde en
  `http://<ip>:8096`. `isRunning`/`stop` ajustados a `jellyfin.dll`.

### Añadido
- Selección múltiple y acciones en lote en **Descargas**: casilla por torrent y
  barra con **Reanudar / Pausar / Eliminar / Seleccionar todo** para operar
  sobre varios a la vez (eliminar pide confirmación). La selección se depura
  sola si un torrent desaparece de la lista.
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
