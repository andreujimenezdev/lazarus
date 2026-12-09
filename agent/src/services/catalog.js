/**
 * Snippet Node (sin comillas dobles internas) que resuelve la ruta del flag de
 * demo dentro del propio proceso, para evitar problemas de escapado en el shell.
 */
const FLAG_EXPR =
  "require('path').join(require('os').tmpdir(),'lazarus-demo.flag')";

/**
 * Catalogo de servicios instalables por Lazarus.
 *
 * Cada servicio declara:
 *  - detect:   comando de shell; si termina con exito (codigo 0) se considera instalado.
 *  - isRunning:comando de shell; exito => el servicio esta en ejecucion.
 *  - steps:    lista de pasos de instalacion { name, run }, ejecutados en orden.
 *              La salida (stdout/stderr) de cada paso se transmite en vivo al panel.
 */
export const catalog = [
  {
    id: "demo",
    name: "Servicio de prueba",
    category: "demo",
    viability: "excelente",
    description:
      "Servicio ficticio para validar el motor de instalacion (logs en vivo). No instala nada real.",
    icon: "beaker",
    detect: `node -e "if(require('fs').existsSync(${FLAG_EXPR}))console.log('ok')"`,
    isRunning: null,
    steps: [
      {
        name: "Preparando entorno",
        run: 'node -e "setTimeout(()=>console.log(\'entorno preparado\'),600)"',
      },
      {
        name: "Descargando paquetes",
        run: 'node -e "let i=0;const t=setInterval(()=>{console.log(\'descargado \'+(++i*25)+\'%\');if(i>=4)clearInterval(t)},350)"',
      },
      {
        name: "Marcando como instalado",
        run: `node -e "require('fs').writeFileSync(${FLAG_EXPR},'1');console.log('listo')"`,
      },
    ],
    port: null,
    docsUrl: null,
    requiresProot: false,
  },
  {
    id: "pihole",
    name: "Pi-hole",
    category: "red",
    viability: "excelente",
    description:
      "Bloqueo de anuncios y rastreadores para toda tu red a nivel DNS. Ligero, ideal como primer servicio real.",
    icon: "shield",
    detect: "command -v pihole",
    // El truco [p] evita que pgrep -f coincida con su propio shell envoltorio
    // (que contiene el patrón), un falso positivo que rompe arranque y estado.
    isRunning: "pgrep -f '[p]ihole-FTL' >/dev/null && echo running",
    steps: [
      {
        name: "Instalando proot-distro",
        run: "pkg install -y proot-distro",
      },
      {
        name: "Instalando Debian",
        run: "proot-distro install debian",
      },
      {
        name: "Instalando Pi-hole dentro de Debian",
        run: "proot-distro login debian -- bash -c 'apt update && apt install -y curl && curl -sSL https://install.pi-hole.net | bash'",
      },
    ],
    port: 80,
    docsUrl:
      "https://github.com/andreujimenezdev/lazarus/blob/main/services/pihole/README.md",
    requiresProot: true,
  },
  {
    id: "jellyfin",
    name: "Jellyfin",
    category: "media",
    viability: "buena",
    description:
      "Servidor multimedia libre: organiza y reproduce en streaming tus pelis y series en cualquier dispositivo. Apúntalo a tu carpeta de descargas. La reproducción directa va fina; el transcodificado pesado depende de la potencia del aparato.",
    icon: "film",
    detect: "command -v jellyfin",
    isRunning: "pgrep -f '[j]ellyfin.dll' >/dev/null && echo running",
    steps: [
      {
        name: "Instalando runtime .NET",
        run: "pkg install -y dotnet-runtime-9.0 aspnetcore-runtime-9.0",
      },
      {
        name: "Instalando Jellyfin",
        run: "pkg install -y jellyfin-server",
      },
    ],
    // En Termux el apphost de Jellyfin no localiza el runtime por sí solo
    // (falla con "Failed to resolve libhostfxr.so"). Arrancamos con el host
    // `dotnet` y le indicamos dónde está .NET vía DOTNET_ROOT. El ${PREFIX}
    // con fallback cubre el caso de que el servicio no herede el entorno Termux.
    start:
      'P="${PREFIX:-/data/data/com.termux/files/usr}"; DOTNET_ROOT="$P/lib/dotnet" exec dotnet "$P/lib/jellyfin/jellyfin.dll"',
    stop: "pkill -f jellyfin.dll",
    port: 8096,
    docsUrl:
      "https://github.com/andreujimenezdev/lazarus/blob/main/services/jellyfin/README.md",
    requiresProot: false,
  },
  {
    id: "minidlna",
    name: "DLNA para TV",
    category: "media",
    viability: "excelente",
    description:
      "Servidor DLNA/UPnP ultraligero (escrito en C). Tu SmartTV, consola o reproductor verá la carpeta Media en la red sin instalar nada en la tele. Ideal para dispositivos antiguos donde Jellyfin (.NET) no encaja.",
    icon: "film",
    detect: "command -v minidlnad",
    isRunning: "pgrep -f '[m]inidlnad' >/dev/null && echo running",
    steps: [
      {
        // --no-install-recommends evita arrastrar clang/llvm/ndk (recommends de
        // la cadena de ffmpeg, del que depende minidlna). Ahorra ~300 MB.
        name: "Instalando MiniDLNA",
        run: "apt-get install -y --no-install-recommends minidlna",
      },
      {
        // Config apuntando a la carpeta Media (donde Transmission descarga).
        // minidlna no expande $HOME, así que escribimos rutas absolutas.
        name: "Configurando carpeta Media",
        run: 'H="$HOME/.minidlna"; mkdir -p "$H/cache"; printf \'media_dir=V,/storage/emulated/0/Media\\ndb_dir=%s/cache\\nlog_dir=%s\\nfriendly_name=Lazarus\\nport=8200\\ninotify=yes\\nnotify_interval=60\\nroot_container=B\\n\' "$H" "$H" > "$H/minidlna.conf"; echo "Config:"; cat "$H/minidlna.conf"',
      },
    ],
    // -R fuerza un re-escaneo al arrancar para detectar lo descargado.
    start:
      "minidlnad -f $HOME/.minidlna/minidlna.conf -P $HOME/.minidlna/minidlna.pid -R",
    stop: "pkill -f minidlnad",
    port: 8200,
    docsUrl:
      "https://github.com/andreujimenezdev/lazarus/blob/main/services/minidlna/README.md",
    requiresProot: false,
  },
  {
    id: "syncthing",
    name: "Syncthing",
    category: "archivos",
    viability: "excelente",
    description:
      "Copia de seguridad y sincronización continua de carpetas entre tus dispositivos. Ideal como 'Google Photos del pobre': la galería de tu móvil del día a día se respalda sola en este servidor (y queda visible en el NAS). Ligero (Go), multi-arch y sin root.",
    icon: "refresh",
    detect: "command -v syncthing",
    isRunning: "pgrep -f '[s]yncthing' >/dev/null && echo running",
    steps: [
      { name: "Instalando Syncthing", run: "pkg install -y syncthing" },
      {
        // Genera la config manteniendo la GUI en loopback (127.0.0.1:8384) por
        // seguridad hasta que el usuario ponga contraseña. Ver README para
        // abrirla a la LAN o acceder por túnel/Tailscale.
        name: "Generando configuración segura",
        run: 'CFG="$HOME/.config/syncthing"; mkdir -p "$CFG"; syncthing generate --home="$CFG" >/dev/null 2>&1 || syncthing -generate="$CFG" >/dev/null 2>&1 || true; echo "GUI configurada en loopback (127.0.0.1:8384). Configura usuario y contraseña antes de exponerla en la LAN."',
      },
    ],
    start:
      'syncthing serve --no-browser --home="$HOME/.config/syncthing" || syncthing -no-browser -home="$HOME/.config/syncthing"',
    stop: "pkill -f syncthing",
    port: 8384,
    docsUrl:
      "https://github.com/andreujimenezdev/lazarus/blob/main/services/syncthing/README.md",
    requiresProot: false,
  },
  {
    id: "photoprism",
    name: "PhotoPrism",
    category: "fotos",
    viability: "limitada",
    description:
      "Galería de fotos con IA (álbumes, búsqueda, caras) tipo Google Photos auto-alojado. EXPERIMENTAL en móviles: pesado, recomendado solo en dispositivos de 64 bits (arm64) con 3-4 GB de RAM. Corre dentro de Debian (proot). En 32 bits puede no arrancar.",
    icon: "image",
    // Tanto el .deb (arm64) como el tar.gz (arm) instalan en /opt/photoprism.
    // proot-distro 5.4.0 movió el rootfs a containers/; soportamos ambas rutas.
    detect:
      'test -f "$PREFIX/var/lib/proot-distro/containers/debian/rootfs/opt/photoprism/bin/photoprism" || test -f "$PREFIX/var/lib/proot-distro/installed-rootfs/debian/opt/photoprism/bin/photoprism" && echo ok',
    isRunning: "pgrep -f '[p]hotoprism' >/dev/null && echo running",
    steps: [
      {
        // Puerta de arquitectura: en arm64 va el .deb oficial; en 32 bits avisamos
        // (el paquete arm es experimental) pero seguimos; otras arch: abortar.
        name: "Comprobando arquitectura",
        run: 'A=$(uname -m); echo "Arquitectura: $A"; case "$A" in aarch64|arm64) echo "OK: 64 bits (arm64)";; armv7l|armv8l|arm) echo "AVISO: 32 bits; PhotoPrism es experimental y puede no arrancar";; *) echo "Arquitectura no soportada por PhotoPrism"; exit 1;; esac',
      },
      { name: "Instalando proot-distro", run: "pkg install -y proot-distro" },
      {
        name: "Instalando Debian",
        run: 'test -d "$PREFIX/var/lib/proot-distro/installed-rootfs/debian" || proot-distro install debian',
      },
      {
        // glibc >= 2.35 requerido por los binarios oficiales; Debian Bookworm (proot) cumple.
        name: "Instalando PhotoPrism dentro de Debian",
        run: "proot-distro login debian -- bash -c 'apt update && apt install -y --no-install-recommends ca-certificates curl wget && A=$(uname -m); cd /tmp; if [ \"$A\" = aarch64 ] || [ \"$A\" = arm64 ]; then curl -sLO https://dl.photoprism.app/pkg/linux/deb/arm64.deb && apt install -y --no-install-recommends ./arm64.deb; else mkdir -p /opt/photoprism && wget -qO- https://dl.photoprism.app/pkg/linux/arm.tar.gz | tar -xz -C /opt/photoprism && ln -sf /opt/photoprism/bin/photoprism /usr/local/bin/photoprism; fi; photoprism --version'",
      },
    ],
    // Monta las fotos del Android (/storage/emulated/0) dentro de la proot como
    // originales; SQLite por defecto; GUI en 127.0.0.1:2342 con contraseña
    // aleatoria generada en el primer arranque y guardada con permisos 0600.
    start:
      "proot-distro login debian --bind /storage/emulated/0:/photos -- bash -lc 'PASS_FILE=/opt/photoprism/storage/.admin-pass; mkdir -p /opt/photoprism/storage; if [ ! -f \"$PASS_FILE\" ]; then (head -c 18 /dev/urandom | base64 | tr -dc A-Za-z0-9 | head -c 16) > \"$PASS_FILE\"; chmod 600 \"$PASS_FILE\"; fi; export PHOTOPRISM_HTTP_HOST=127.0.0.1 PHOTOPRISM_HTTP_PORT=2342 PHOTOPRISM_DATABASE_DRIVER=sqlite PHOTOPRISM_STORAGE_PATH=/opt/photoprism/storage PHOTOPRISM_ORIGINALS_PATH=/photos PHOTOPRISM_ADMIN_PASSWORD=\"$(cat \"$PASS_FILE\")\"; exec photoprism start'",
    stop: "pkill -f photoprism",
    port: 2342,
    docsUrl:
      "https://github.com/andreujimenezdev/lazarus/blob/main/services/photoprism/README.md",
    requiresProot: true,
  },
  {
    id: "transmission",
    name: "Transmission",
    category: "descargas",
    viability: "excelente",
    description:
      "Motor de descargas torrent ligero con control remoto (RPC). Es lo que alimenta el panel de Descargas de Lazarus.",
    icon: "download",
    suite: true,
    detect: "command -v transmission-daemon",
    isRunning: "pgrep -f '[t]ransmission-daemon' >/dev/null && echo running",
    steps: [
      // Termux no garantiza ABI estable entre versiones: si libc++ está viejo,
      // el binario nuevo de transmission no enlaza (falta __cxa_init_primary_exception).
      // Actualizamos la runtime de C++ antes de instalar.
      { name: "Actualizando bibliotecas base (libc++)", run: "pkg install -y libc++" },
      { name: "Instalando Transmission", run: "pkg install -y transmission" },
    ],
    // Lanza el daemon con su carpeta de descargas; persistencia vía Termux:Boot.
    start: "transmission-daemon",
    stop: "pkill -f transmission-daemon",
    port: 9091,
    docsUrl:
      "https://github.com/andreujimenezdev/lazarus/blob/main/services/transmission/README.md",
    requiresProot: false,
  },
  {
    id: "tailscale",
    name: "Tailscale",
    category: "red",
    viability: "excelente",
    description:
      "Acceso remoto seguro a tu dispositivo desde cualquier sitio (red privada tipo WireGuard, sin abrir puertos). Tras instalarlo, conéctalo con un clic desde el panel.",
    icon: "globe",
    suite: true,
    detect: "command -v tailscale",
    isRunning: "pgrep -f '[t]ailscaled' >/dev/null && echo running",
    steps: [
      {
        // Estrategia multi-arch: 1) intentar el paquete de Termux (parcheado para
        // Android, ideal en 64-bit y arquitecturas soportadas); 2) si no está en
        // los repos (p. ej. 32-bit), bajar el binario estático oficial (Go).
        // El smoke test `tailscale version` al final detecta incompatibilidades
        // de kernel viejo (Android <10 puede matar el binario Go con SIGSYS por
        // el syscall faccessat2 bloqueado por seccomp).
        name: "Instalando Tailscale",
        run: 'if pkg install -y tailscale >/dev/null 2>&1; then echo "Instalado desde los repos de Termux"; else echo "No está en los repos de Termux; usando binario oficial (Go)"; pkg install -y curl >/dev/null 2>&1 || true; A=$(uname -m); case "$A" in aarch64|arm64) TS=arm64;; armv8l|armv7l|armv6l|arm) TS=arm;; x86_64|amd64) TS=amd64;; i386|i486|i686|x86) TS=386;; *) TS=arm64;; esac; echo "Arquitectura: $A -> $TS"; F=$(curl -fsSL "https://pkgs.tailscale.com/stable/?mode=json" | grep -o "tailscale_[0-9.]*_${TS}\\.tgz" | head -1); echo "Paquete: $F"; curl -fsSL -o "$TMPDIR/ts.tgz" "https://pkgs.tailscale.com/stable/$F" && tar xzf "$TMPDIR/ts.tgz" -C "$TMPDIR" && D=$(echo "$TMPDIR"/tailscale_*_${TS}) && cp "$D/tailscale" "$D/tailscaled" "$PREFIX/bin/" && chmod +x "$PREFIX/bin/tailscale" "$PREFIX/bin/tailscaled"; fi; echo "Comprobando que el binario funciona en este dispositivo..."; tailscale version',
      },
    ],
    // En Termux (sin root): userspace networking + socket/estado en $HOME (no hay /var).
    start:
      "mkdir -p $HOME/.tailscale && tailscaled --tun=userspace-networking --socks5-server=localhost:1055 --state=$HOME/.tailscale/tailscaled.state --socket=$HOME/.tailscale/tailscaled.sock",
    stop: "pkill -f tailscaled",
    port: null,
    docsUrl:
      "https://github.com/andreujimenezdev/lazarus/blob/main/services/tailscale/README.md",
    requiresProot: false,
  },
  {
    id: "adguardhome",
    name: "AdGuard Home",
    category: "red",
    viability: "excelente",
    description:
      "Bloqueo de anuncios y rastreadores para toda la red a nivel DNS, con panel web moderno y DNS cifrado (DoH/DoT). Alternativa potente a Pi-hole. Se ejecuta dentro de una Debian (proot) para que sea estable en Android sin root.",
    icon: "shield",
    suite: true,
    // El binario vive dentro del rootfs de la distro; comprobamos su existencia
    // desde Termux (rápido) en lugar de entrar en proot en cada listado.
    // proot-distro 5.4.0 movió el rootfs de installed-rootfs/ a containers/;
    // soportamos ambas rutas para no romper según la versión instalada.
    detect:
      'test -f "$PREFIX/var/lib/proot-distro/containers/debian/rootfs/opt/AdGuardHome/AdGuardHome" || test -f "$PREFIX/var/lib/proot-distro/installed-rootfs/debian/opt/AdGuardHome/AdGuardHome" && echo ok',
    isRunning: "pgrep -f '[A]dGuardHome' >/dev/null && echo running",
    steps: [
      {
        name: "Instalando proot-distro",
        run: "pkg install -y proot-distro",
      },
      {
        name: "Instalando Debian",
        // Si el rootfs ya existe, no reinstala (exito); si no, instala y propaga
        // el fallo real (antes un `|| echo` lo enmascaraba y dabamos por buena
        // una Debian inexistente).
        run: 'test -d "$PREFIX/var/lib/proot-distro/installed-rootfs/debian" || proot-distro install debian',
      },
      {
        // Detectamos la arquitectura DENTRO de la proot (uname -m) para soportar
        // tanto dispositivos de 32 bits (armv7) como de 64 (arm64), x86, etc.
        name: "Descargando AdGuard Home dentro de Debian",
        run: "proot-distro login debian -- bash -c 'apt update && apt install -y wget ca-certificates && A=$(uname -m); case \"$A\" in x86_64|amd64) ARCH=amd64;; i386|i486|i686|x86) ARCH=386;; armv5*) ARCH=armv5;; armv6*) ARCH=armv6;; armv7*|armv8l) ARCH=armv7;; aarch64|arm64) ARCH=arm64;; *) ARCH=arm64;; esac; echo \"Arquitectura detectada: $A -> $ARCH\"; wget -O /tmp/agh.tar.gz https://static.adtidy.org/adguardhome/release/AdGuardHome_linux_${ARCH}.tar.gz && tar -xzf /tmp/agh.tar.gz -C /opt && rm /tmp/agh.tar.gz'",
      },
    ],
    start:
      "proot-distro login debian -- /opt/AdGuardHome/AdGuardHome --no-check-update",
    stop: "pkill -f AdGuardHome",
    port: 3000,
    docsUrl:
      "https://github.com/andreujimenezdev/lazarus/blob/main/services/adguardhome/README.md",
    requiresProot: true,
  },
];

/**
 * Servicios que forman la "suite Lazarus": lo que se instala de una sola vez
 * para dejar el dispositivo listo. Orden de instalación (rápidos primero, el
 * pesado —AdGuard sobre proot— al final).
 */
export const suiteIds = ["transmission", "tailscale", "adguardhome"];

export function findService(id) {
  return catalog.find((s) => s.id === id) || null;
}

export function suiteServices() {
  return suiteIds.map(findService).filter(Boolean);
}
