# Lazarus - Preparacion del dispositivo via ADB (Windows / PowerShell)
#
# Desactiva el "Phantom Process Killer" de Android 12+ para que Termux pueda
# mantener vivos los servicios de Lazarus, y deja recordatorios de bateria.
#
# Uso:
#   1. Activa "Depuracion por USB" en el movil (Opciones de desarrollador).
#   2. Conecta el movil por USB y acepta la huella en pantalla.
#   3. Ejecuta:  powershell -ExecutionPolicy Bypass -File install\setup-adb.ps1

$ErrorActionPreference = "Stop"

function Say($m) { Write-Host "[lazarus] $m" -ForegroundColor Green }
function Warn($m) { Write-Host "[lazarus] $m" -ForegroundColor Yellow }

# Localiza adb (en PATH o variable ADB).
$adb = if ($env:ADB) { $env:ADB } else { "adb" }
try { & $adb version | Out-Null } catch {
  Warn "No se encuentra 'adb'. Instala las Platform Tools de Android y anadelas al PATH."
  Warn "Descarga: https://developer.android.com/tools/releases/platform-tools"
  exit 1
}

Say "Buscando dispositivo..."
$devices = & $adb devices | Select-String -Pattern "\tdevice$"
if (-not $devices) {
  Warn "Ningun dispositivo autorizado. Conecta el movil, activa Depuracion USB y acepta la huella."
  exit 1
}
Say "Dispositivo detectado."

Say "Desactivando el Phantom Process Killer (Android 12+)..."
& $adb shell "/system/bin/device_config set_sync_disabled_for_tests persistent" 2>$null
& $adb shell "/system/bin/device_config put activity_manager max_phantom_processes 2147483647" 2>$null
& $adb shell settings put global settings_enable_monitor_phantom_procs false 2>$null

$check = (& $adb shell settings get global settings_enable_monitor_phantom_procs).Trim()
Say "settings_enable_monitor_phantom_procs = $check  (esperado: false o null)"

Say "Permitiendo que la tablet sirva con la pantalla APAGADA..."
# 1) No forzar la pantalla siempre encendida: el wake-lock parcial de Termux
#    mantiene la CPU viva aunque la pantalla se apague (menos desgaste/calor).
& $adb shell "svc power stayon false" 2>$null
# 2) Eximir a Termux del modo Doze para que Android no congele el agente.
& $adb shell "dumpsys deviceidle whitelist +com.termux" 2>$null
# 3) Permitir ejecucion en segundo plano (appops).
& $adb shell "cmd appops set com.termux RUN_IN_BACKGROUND allow" 2>$null
& $adb shell "cmd appops set com.termux RUN_ANY_IN_BACKGROUND allow" 2>$null

Write-Host ""
Say "Hecho. Pasos que debes completar a mano en el movil:"
Warn " - Ajustes > Apps > Termux > Bateria > Sin restricciones."
Warn " - Lo mismo para Tailscale si lo usas."
Warn " - Instala Termux:Boot desde F-Droid y abrelo una vez."
Warn " - Marca/fabricante: revisa https://dontkillmyapp.com para tu modelo."
Write-Host ""
Say "Tras esto, reinicia el movil para que el cambio del phantom killer quede fijo."
