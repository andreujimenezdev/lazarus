#!/usr/bin/env bash
# =====================================================================
#  Lazarus — Instalador "de un clic" desde el PC (macOS / Linux)
# =====================================================================
#
#  Convierte un Android viejo en un servidor Lazarus SIN tocar la terminal
#  del movil. Tu solo:
#    1) Activa "Depuracion USB" en el movil (Ajustes > Opciones de desarrollo).
#    2) Conecta el movil al PC por USB y acepta "Permitir depuracion".
#    3) Ejecuta:  bash install/deploy-from-pc.sh
#
#  Requisitos: adb (android-platform-tools), curl y tar.
# ---------------------------------------------------------------------
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"

c_green='\033[0;32m'; c_yellow='\033[0;33m'; c_red='\033[0;31m'; c_cyan='\033[0;36m'; c_off='\033[0m'
say()  { echo -e "${c_green}[lazarus]${c_off} $*"; }
warn() { echo -e "${c_yellow}[lazarus]${c_off} $*"; }
err()  { echo -e "${c_red}[lazarus]${c_off} $*"; }
step() { echo; echo -e "${c_cyan}==> $*${c_off}"; }

command -v adb >/dev/null 2>&1 || { err "No encuentro 'adb'. Instala android-platform-tools y reintenta."; exit 1; }
command -v curl >/dev/null 2>&1 || { err "Falta 'curl'."; exit 1; }

# --- Esperar dispositivo -------------------------------------------------
step "Buscando tu dispositivo Android por USB"
adb start-server >/dev/null 2>&1 || true
serial=""
for _ in $(seq 1 20); do
  line=$(adb devices | awk 'NR>1 && $2=="device"{print $1; exit}')
  if [ -n "$line" ]; then serial="$line"; break; fi
  if adb devices | grep -q "unauthorized"; then
    warn "El movil aparece NO autorizado. Pulsa 'Permitir depuracion USB' en su pantalla."
  else
    warn "No veo el movil. Conectalo por USB y activa la Depuracion USB."
  fi
  sleep 3
done
[ -n "$serial" ] || { err "No detecte un dispositivo autorizado. Revisa cable y depuracion USB."; exit 1; }

abi=$(adb -s "$serial" shell getprop ro.product.cpu.abi | tr -d '\r')
model=$(adb -s "$serial" shell getprop ro.product.model | tr -d '\r')
sdk=$(adb -s "$serial" shell getprop ro.build.version.sdk | tr -d '\r')
say "Dispositivo: $model · Android SDK $sdk · ABI $abi (serie $serial)"
adb -s "$serial" shell svc power stayon true >/dev/null 2>&1 || true

# --- Resolver + descargar APKs de Termux (mismo origen = misma firma) ----
work="${TMPDIR:-/tmp}/lazarus-deploy"; mkdir -p "$work"
get_apk_url() { # $1=repo $2=abi
  local json; json=$(curl -fsSL -H "User-Agent: lazarus-deployer" \
    "https://api.github.com/repos/termux/$1/releases/latest")
  local url
  url=$(echo "$json" | grep -oE '"browser_download_url": *"[^"]+universal[^"]*\.apk"' | head -1 | sed -E 's/.*"(https[^"]+)".*/\1/')
  [ -z "$url" ] && url=$(echo "$json" | grep -oE "\"browser_download_url\": *\"[^\"]+$2[^\"]*\\.apk\"" | head -1 | sed -E 's/.*"(https[^"]+)".*/\1/')
  [ -z "$url" ] && url=$(echo "$json" | grep -oE '"browser_download_url": *"[^"]+\.apk"' | head -1 | sed -E 's/.*"(https[^"]+)".*/\1/')
  echo "$url"
}

step "Descargando Termux y plugins (Boot + API)"
apks=()
for repo in termux-app termux-boot termux-api; do
  url=$(get_apk_url "$repo" "$abi")
  [ -n "$url" ] || { err "No pude resolver el APK de termux/$repo"; exit 1; }
  out="$work/$(basename "$url")"
  if [ ! -f "$out" ]; then say "$repo — descargando $(basename "$url")"; curl -fsSL -o "$out" "$url"; else say "$repo — ya descargado"; fi
  apks+=("$out")
done

# --- Instalar APKs -------------------------------------------------------
step "Instalando Termux en el movil (concediendo permisos)"
for apk in "${apks[@]}"; do
  say "Instalando $(basename "$apk") ..."
  res=$(adb -s "$serial" install -r -g "$apk" 2>&1 || true)
  if echo "$res" | grep -q "Success"; then
    say "  OK"
  elif echo "$res" | grep -qE "INSTALL_FAILED_UPDATE_INCOMPATIBLE|signatures do not match"; then
    err "Ya hay un Termux con OTRA firma instalado. Desinstalalo y reintenta:"
    warn "  adb uninstall com.termux"; exit 1
  else
    warn "Resultado inesperado:"; echo "$res"
  fi
done

# --- Primer arranque de Termux ------------------------------------------
step "Arrancando Termux por primera vez (prepara su entorno)"
adb -s "$serial" shell input keyevent KEYCODE_WAKEUP >/dev/null 2>&1 || true
adb -s "$serial" shell am start -n com.termux/.app.TermuxActivity >/dev/null 2>&1 || true
say "Esperando a que desempaquete su sistema base..."; sleep 20

# --- Empujar codigo + bootstrap -----------------------------------------
step "Copiando Lazarus al movil"
tar_path="$work/lazarus-src.tar"; rm -f "$tar_path"
tar -cf "$tar_path" -C "$PROJECT_ROOT" \
  --exclude='*node_modules*' --exclude='*dist*' --exclude='*lazarus-cache*' \
  --exclude='*/log/*' --exclude='*.log' --exclude='*lazarus-token' \
  --exclude='*lazarus-settings.json' \
  agent web install docs services README.md
adb -s "$serial" push "$tar_path" /sdcard/Download/lazarus-src.tar >/dev/null
adb -s "$serial" push "$PROJECT_ROOT/install/deploy-run.sh" /sdcard/Download/deploy-run.sh >/dev/null
say "Codigo copiado."

# --- Lanzar instalacion dentro de Termux --------------------------------
step "Lanzando la instalacion dentro de Termux"
adb -s "$serial" shell input keyevent KEYCODE_WAKEUP >/dev/null 2>&1 || true
adb -s "$serial" shell am start -n com.termux/.app.TermuxActivity >/dev/null 2>&1 || true
sleep 3
adb -s "$serial" shell input text "bash" >/dev/null
adb -s "$serial" shell input keyevent 62 >/dev/null     # espacio
adb -s "$serial" shell input text "/sdcard/Download/deploy-run.sh" >/dev/null
adb -s "$serial" shell input keyevent 66 >/dev/null     # enter
say "Instalacion en marcha. Puede tardar 5-15 min. Manten el movil enchufado."

# --- Esperar fin ---------------------------------------------------------
step "Esperando a que Lazarus termine de instalarse"
ok=false
for _ in $(seq 1 120); do
  sleep 10
  if adb -s "$serial" shell "test -f /sdcard/Download/lazarus-ready.txt && echo YES" 2>/dev/null | grep -q YES; then ok=true; break; fi
  if adb -s "$serial" shell "test -f /sdcard/Download/lazarus-failed.txt && echo YES" 2>/dev/null | grep -q YES; then
    err "La instalacion fallo. Ultimas lineas del log:"
    adb -s "$serial" shell "tail -25 /sdcard/Download/lazarus-install.log" 2>/dev/null || true
    exit 1
  fi
  last=$(adb -s "$serial" shell "tail -1 /sdcard/Download/lazarus-install.log" 2>/dev/null || true)
  [ -n "$last" ] && echo "    $last"
done
$ok || { err "Se agoto el tiempo de espera."; adb -s "$serial" shell "tail -25 /sdcard/Download/lazarus-install.log" 2>/dev/null || true; exit 1; }
say "¡Instalacion completada!"

# --- Token + panel -------------------------------------------------------
step "Abriendo el panel de Lazarus"
token=$(adb -s "$serial" shell "cat /sdcard/Download/lazarus-token.txt 2>/dev/null" | tr -d '\r\n ')
route=$(adb -s "$serial" shell "ip route get 1.1.1.1 2>/dev/null" || true)
ip=$(echo "$route" | grep -oE 'src [0-9.]+' | awk '{print $2}' | head -1)

adb -s "$serial" forward tcp:8420 tcp:8420 >/dev/null
local_url="http://localhost:8420/"; [ -n "$token" ] && local_url="http://localhost:8420/?token=$token"

echo
say "================ LAZARUS LISTO ================"
[ -n "$ip" ]    && say "En tu red WiFi:   http://$ip:8420"
say "Desde este PC:    http://localhost:8420  (tunel USB activo)"
[ -n "$token" ] && say "Token de acceso:  $token"
say "=============================================="
warn "Recuerda en el movil (una sola vez):"
warn " - Abre la app 'Termux:Boot' para que Lazarus arranque tras reiniciar."
warn " - Ajustes > Apps > Termux > Bateria > Sin restricciones."

# Limpieza: el token no debe quedarse en almacenamiento compartido.
adb -s "$serial" shell "rm -f /sdcard/Download/lazarus-token.txt /sdcard/Download/lazarus-src.tar /sdcard/Download/lazarus-ready.txt" >/dev/null 2>&1 || true

if command -v xdg-open >/dev/null 2>&1; then xdg-open "$local_url" >/dev/null 2>&1 || true
elif command -v open >/dev/null 2>&1; then open "$local_url" >/dev/null 2>&1 || true; fi
say "He abierto el panel en tu navegador. ¡Disfruta tu nuevo servidor!"
