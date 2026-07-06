#!/data/data/com.termux/files/usr/bin/bash
#
# Instalador de Lazarus para Termux.
# Uso:
#   curl -fsSL https://raw.githubusercontent.com/andreujimenezdev/lazarus/main/install/install.sh | bash
#
set -euo pipefail

REPO_URL="${LAZARUS_REPO:-https://github.com/andreujimenezdev/lazarus.git}"
INSTALL_DIR="${LAZARUS_DIR:-$HOME/lazarus}"

say() { printf "\033[1;32m[lazarus]\033[0m %s\n" "$1"; }
warn() { printf "\033[1;33m[lazarus]\033[0m %s\n" "$1"; }

if [ ! -d "$PREFIX" ]; then
  warn "Esto debe ejecutarse dentro de Termux. Saliendo."
  exit 1
fi

# Lazarus funciona en 32 y 64 bits. Detectamos la arquitectura para elegir el
# Node correcto y adaptar los avisos (p. ej. el phantom killer solo en Android 12+).
ARCH="$(uname -m 2>/dev/null || echo unknown)"
ANDROID_SDK="$(getprop ro.build.version.sdk 2>/dev/null || echo 0)"
case "$ARCH" in
  aarch64 | arm64 | x86_64) BITS=64 ;;
  armv7* | armv8l | arm | i686 | i386) BITS=32 ;;
  *) BITS="?" ;;
esac
say "Dispositivo: $ARCH (${BITS} bits) · Android SDK $ANDROID_SDK"
if [ "$BITS" = "32" ]; then
  say "Equipo de 32 bits detectado: se usara el Node LTS de Termux (build arm)."
fi

say "Actualizando paquetes base (esto puede tardar en equipos antiguos)..."
pkg update -y >/dev/null 2>&1 || true
# Termux NO soporta actualizaciones parciales: si la base esta desfasada,
# instalar paquetes nuevos rompe el enlazado dinamico (symbol not found en
# libc++/openssl, p. ej. transmission o curl). Un upgrade completo deja todas
# las librerias en versiones coherentes antes de instalar servicios.
export DEBIAN_FRONTEND=noninteractive
apt full-upgrade -y -o Dpkg::Options::=--force-confold -o Dpkg::Options::=--force-confdef >/dev/null 2>&1 || true
pkg install -y git termux-api termux-services >/dev/null

# Node.js: 'nodejs-lts' tiene binarios para arm (32) y aarch64 (64) y es mas
# estable en dispositivos antiguos. Si ya hay un node, lo respetamos (evita el
# conflicto entre los paquetes nodejs y nodejs-lts).
if command -v node >/dev/null 2>&1; then
  say "Node ya presente: $(node -v)"
else
  say "Instalando Node.js LTS..."
  pkg install -y nodejs-lts >/dev/null 2>&1 || pkg install -y nodejs >/dev/null 2>&1 || true
fi
NODE_VER="$(node -v 2>/dev/null || echo '')"
if [ -z "$NODE_VER" ]; then
  warn "No se pudo instalar Node.js."
  warn "Casi siempre es por usar Termux de Play Store (congelada). Instala Termux desde F-Droid."
  warn "Detalles: docs/instalacion.md"
  exit 1
fi
say "Node.js $NODE_VER listo."

say "Descargando Lazarus en $INSTALL_DIR ..."
if [ -d "$INSTALL_DIR/.git" ]; then
  git -C "$INSTALL_DIR" pull --ff-only
else
  git clone --depth 1 "$REPO_URL" "$INSTALL_DIR"
fi

say "Instalando dependencias del agente..."
# --omit=optional evita intentar compilar addons nativos (p. ej. los opcionales
# de 'ws') en dispositivos sin toolchain; el agente funciona sin ellos.
( cd "$INSTALL_DIR/agent" && npm install --omit=dev --omit=optional )

say "Compilando el panel web..."
# OJO: el web NO debe omitir opcionales. esbuild (Vite) instala su binario por
# plataforma (p. ej. @esbuild/android-arm) como dependencia opcional; sin él, el
# build falla. En el agente sí se omiten porque solo son addons nativos de 'ws'.
( cd "$INSTALL_DIR/web" && npm install && npm run build )

# Persistencia (capa 1): servicio supervisado con termux-services (runit).
# runsv reinicia el agente automaticamente si se cae.
say "Configurando el servicio supervisado (auto-reinicio)..."

# Permitir que el launcher (app nativa) arranque el agente por RUN_COMMAND si lo
# encuentra caido al abrir Lazarus, sin sacar Termux a primer plano. Idempotente.
mkdir -p "$HOME/.termux"
touch "$HOME/.termux/termux.properties"
if ! grep -q '^allow-external-apps=true' "$HOME/.termux/termux.properties"; then
  printf '\nallow-external-apps=true\n' >> "$HOME/.termux/termux.properties"
fi
termux-reload-settings >/dev/null 2>&1 || true

SVC_DIR="$PREFIX/var/service/lazarus"
mkdir -p "$SVC_DIR/log"
cat > "$SVC_DIR/run" <<EOF
#!/data/data/com.termux/files/usr/bin/sh
exec 2>&1
termux-wake-lock
cd "$INSTALL_DIR/agent" && exec node src/index.js
EOF
chmod +x "$SVC_DIR/run"
# Log del servicio (svlogd).
cat > "$SVC_DIR/log/run" <<EOF
#!/data/data/com.termux/files/usr/bin/sh
exec svlogd -tt "$INSTALL_DIR/log"
EOF
chmod +x "$SVC_DIR/log/run"
mkdir -p "$INSTALL_DIR/log"

# Persistencia (capa 2): arrancar el supervisor al encender con Termux:Boot.
BOOT_DIR="$HOME/.termux/boot"
mkdir -p "$BOOT_DIR"
cat > "$BOOT_DIR/start-lazarus.sh" <<EOF
#!/data/data/com.termux/files/usr/bin/sh
termux-wake-lock
. \$PREFIX/etc/profile.d/start-services.sh
EOF
chmod +x "$BOOT_DIR/start-lazarus.sh"

# Arranca ya el supervisor en esta sesion (sin esperar a reiniciar).
( . "$PREFIX/etc/profile.d/start-services.sh" ) >/dev/null 2>&1 || true
sv up lazarus >/dev/null 2>&1 || true

say "Listo."
echo
say "El agente queda supervisado: se reinicia solo si se cae o tras reiniciar el movil."
say "Arranque manual (si lo necesitas):  sv up lazarus"
say "Ver el token:  grep -m1 -A2 'Token de acceso' $INSTALL_DIR/log/current 2>/dev/null || cat $INSTALL_DIR/agent/.lazarus-token"
say "Abre el panel en:  http://$(getprop net.dns1 2>/dev/null || echo '<ip-del-movil>'):8420"
echo
warn "IMPORTANTE para que Android NO mate los procesos:"
warn " 1) Instala 'Termux:Boot' desde F-Droid y abrelo una vez."
warn " 2) Ajustes > Apps > Termux > Bateria > Sin restricciones."
if [ "${ANDROID_SDK:-0}" -ge 31 ] 2>/dev/null; then
  warn " 3) Android 12+ detectado: desactiva el Phantom Process Killer ejecutando"
  warn "    install/setup-adb.(ps1|sh) desde un PC, o con Shizuku. Ver docs/persistencia.md"
else
  say " (Tu Android es anterior al 12: no hay Phantom Process Killer del que preocuparse.)"
fi
