#!/usr/bin/env bash
#
# Lazarus - Preparacion del dispositivo via ADB (macOS / Linux)
#
# Desactiva el "Phantom Process Killer" de Android 12+ para que Termux pueda
# mantener vivos los servicios de Lazarus, y deja recordatorios de bateria.
#
# Uso:
#   1. Activa "Depuracion por USB" en el movil (Opciones de desarrollador).
#   2. Conecta el movil por USB y acepta la huella en pantalla.
#   3. Ejecuta:  bash install/setup-adb.sh
#
set -euo pipefail

ADB="${ADB:-adb}"
say() { printf "\033[1;32m[lazarus]\033[0m %s\n" "$1"; }
warn() { printf "\033[1;33m[lazarus]\033[0m %s\n" "$1"; }

if ! command -v "$ADB" >/dev/null 2>&1; then
  warn "No se encuentra 'adb'. Instala las Platform Tools de Android."
  warn "Descarga: https://developer.android.com/tools/releases/platform-tools"
  exit 1
fi

say "Buscando dispositivo..."
if ! "$ADB" devices | grep -qE "\sdevice$"; then
  warn "Ningun dispositivo autorizado. Conecta el movil, activa Depuracion USB y acepta la huella."
  exit 1
fi
say "Dispositivo detectado."

say "Desactivando el Phantom Process Killer (Android 12+)..."
"$ADB" shell "/system/bin/device_config set_sync_disabled_for_tests persistent" 2>/dev/null || true
"$ADB" shell "/system/bin/device_config put activity_manager max_phantom_processes 2147483647" 2>/dev/null || true
"$ADB" shell settings put global settings_enable_monitor_phantom_procs false 2>/dev/null || true

CHECK="$("$ADB" shell settings get global settings_enable_monitor_phantom_procs | tr -d '\r\n' || true)"
say "settings_enable_monitor_phantom_procs = ${CHECK}  (esperado: false o null)"

echo
say "Hecho. Pasos que debes completar a mano en el movil:"
warn " - Ajustes > Apps > Termux > Bateria > Sin restricciones."
warn " - Lo mismo para Tailscale si lo usas."
warn " - Instala Termux:Boot desde F-Droid y abrelo una vez."
warn " - Marca/fabricante: revisa https://dontkillmyapp.com para tu modelo."
echo
say "Tras esto, reinicia el movil para que el cambio del phantom killer quede fijo."
