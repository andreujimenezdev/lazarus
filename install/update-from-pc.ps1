# =====================================================================
#  Lazarus — Actualizacion en caliente desde el PC (Windows / PowerShell)
# =====================================================================
#
#  Aplica cambios de codigo a un Lazarus YA instalado, sin reinstalar nada.
#  Compila el panel, empaqueta el codigo, lo copia por USB y lo aplica dentro
#  de Termux (extrae + npm install + reinicia el servicio).
#
#  Uso:
#    powershell -ExecutionPolicy Bypass -File install\update-from-pc.ps1
#    ...\update-from-pc.ps1 -SkipBuild      # reutiliza el web/dist ya compilado
#    ...\update-from-pc.ps1 -WebOnly        # solo el panel (no toca el agente)
#
#  Requisitos: 'adb' (Android Platform Tools) y el dispositivo con Depuracion USB.
# ---------------------------------------------------------------------
[CmdletBinding()]
param(
  [switch]$SkipBuild,   # no recompilar el panel (usa el dist actual)
  [switch]$WebOnly      # empaquetar solo web/dist (cambios de frontend)
)

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot

function Say  ($m) { Write-Host "[lazarus] $m" -ForegroundColor Green }
function Warn ($m) { Write-Host "[lazarus] $m" -ForegroundColor Yellow }
function Err  ($m) { Write-Host "[lazarus] $m" -ForegroundColor Red }
function Step ($m) { Write-Host ""; Write-Host "==> $m" -ForegroundColor Cyan }

# --- Localizar adb -------------------------------------------------------
function Resolve-Adb {
  if ($env:LAZ_ADB -and (Test-Path $env:LAZ_ADB)) { return $env:LAZ_ADB }
  $cmd = Get-Command adb -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  $candidates = @(
    "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe",
    "$env:USERPROFILE\AppData\Local\Android\Sdk\platform-tools\adb.exe",
    "$env:ProgramFiles\Android\platform-tools\adb.exe",
    "${env:ProgramFiles(x86)}\Android\platform-tools\adb.exe"
  )
  foreach ($c in $candidates) { if (Test-Path $c) { return $c } }
  return $null
}

$Adb = Resolve-Adb
if (-not $Adb) {
  Err "No encuentro 'adb'. Instala las Android Platform Tools o define `$env:LAZ_ADB."
  exit 1
}
# Ejecutamos adb tolerando sus writes a stderr (Warnings de "Activity not
# started", "tail: No such file" del log, etc.). Con ErrorActionPreference=Stop
# global, cualquier línea a stderr de un comando nativo se convierte en error
# fatal y aborta el despliegue; por eso bajamos el umbral solo para adb.
function Adb {
  $ea = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try { & $Adb @args 2>&1 } finally { $ErrorActionPreference = $ea }
}

# --- Validar dispositivo -------------------------------------------------
Step "Buscando el dispositivo por USB"
Adb start-server | Out-Null
# @() fuerza array: con un solo dispositivo, Where-Object devolveria un string
# escalar y $lines[0] indexaria el primer CARACTER en vez de la primera linea.
$lines = @(Adb devices | Where-Object { $_ -match "`tdevice$" })
if ($lines.Count -eq 0) {
  Err "No hay ningun dispositivo autorizado. Conectalo por USB y acepta la depuracion."
  exit 1
}
$serial = (($lines[0]) -split "`t")[0].Trim()
Say "Dispositivo: $serial"

# --- Compilar el panel ---------------------------------------------------
if (-not $SkipBuild) {
  Step "Compilando el panel (vite build)"
  Push-Location (Join-Path $ProjectRoot "web")
  try {
    if (-not (Test-Path "node_modules")) {
      Say "Instalando dependencias del panel (primera vez)..."
      & npm install --no-audit --no-fund
    }
    & npm run build
    if ($LASTEXITCODE -ne 0) { throw "El build del panel fallo" }
  } finally { Pop-Location }
} else {
  Say "Saltando build (usando web/dist existente)."
}
if (-not (Test-Path (Join-Path $ProjectRoot "web\dist\index.html"))) {
  Err "No existe web/dist. Compila primero (sin -SkipBuild)."
  exit 1
}

# --- Empaquetar los cambios ---------------------------------------------
Step "Empaquetando los cambios"
$work = Join-Path $env:TEMP "lazarus-deploy"
New-Item -ItemType Directory -Force -Path $work | Out-Null
$tar = Join-Path $work "lazarus-update.tar"
if (Test-Path $tar) { Remove-Item $tar }

# El frontend siempre; el agente salvo -WebOnly. Nunca node_modules.
$paths = @("web/dist")
if (-not $WebOnly) { $paths += @("agent/src", "agent/package.json") }
& tar -cf $tar -C $ProjectRoot @paths
if (-not (Test-Path $tar)) { Err "No se pudo crear el paquete tar."; exit 1 }
Say ("Paquete: {0:N0} bytes ({1})" -f (Get-Item $tar).Length, ($paths -join ", "))

# --- Normalizar el script a LF (bash en Termux no admite CRLF) -----------
$srcSh = Join-Path $ProjectRoot "install\update-run.sh"
$lfSh  = Join-Path $work "update-run.sh"
$content = [IO.File]::ReadAllText($srcSh) -replace "`r`n", "`n" -replace "`r", "`n"
[IO.File]::WriteAllText($lfSh, $content)

# --- Copiar al dispositivo ----------------------------------------------
Step "Copiando al dispositivo y limpiando señales previas"
Adb -s $serial shell "rm -f /sdcard/Download/lazarus-update-ok.txt /sdcard/Download/lazarus-update-fail.txt /sdcard/Download/lazarus-update.log" | Out-Null
Adb -s $serial push $tar /sdcard/Download/lazarus-update.tar | Out-Null
Adb -s $serial push $lfSh /sdcard/Download/update-run.sh | Out-Null
Say "Copiado."

# --- Lanzar la actualizacion dentro de Termux ---------------------------
Step "Aplicando la actualizacion en Termux"
# Cerramos posibles overlays (panel de ajustes rápidos, notificaciones) que
# taparían Termux y harían que el comando tecleado no llegara a la consola.
Adb -s $serial shell input keyevent KEYCODE_HOME | Out-Null
Start-Sleep 1
Adb -s $serial shell input keyevent KEYCODE_WAKEUP | Out-Null
Adb -s $serial shell am start -n com.termux/.app.TermuxActivity | Out-Null
Start-Sleep 4
Adb -s $serial shell input keyevent 66 | Out-Null            # Enter: limpia la linea actual
Start-Sleep 1
Adb -s $serial shell input text "bash" | Out-Null
Adb -s $serial shell input keyevent 62 | Out-Null            # espacio
Adb -s $serial shell input text "/sdcard/Download/update-run.sh" | Out-Null
Adb -s $serial shell input keyevent 66 | Out-Null            # Enter
Say "En marcha. Esperando a que termine..."

# --- Esperar señal ------------------------------------------------------
$ok = $false
$deadline = (Get-Date).AddMinutes(5)
while ((Get-Date) -lt $deadline) {
  Start-Sleep 4
  $r = (Adb -s $serial shell "test -f /sdcard/Download/lazarus-update-ok.txt && echo YES") 2>$null
  $f = (Adb -s $serial shell "test -f /sdcard/Download/lazarus-update-fail.txt && echo YES") 2>$null
  if ($r -match "YES") { $ok = $true; break }
  if ($f -match "YES") {
    Err "La actualizacion fallo. Ultimas lineas del log:"
    Adb -s $serial shell "tail -20 /sdcard/Download/lazarus-update.log" 2>$null
    exit 1
  }
  $last = (Adb -s $serial shell "tail -1 /sdcard/Download/lazarus-update.log") 2>$null
  if ($last) { Write-Host "    $last" -ForegroundColor DarkGray }
}
if (-not $ok) {
  Err "Tiempo agotado (5 min). Revisa el dispositivo y el log:"
  Adb -s $serial shell "tail -20 /sdcard/Download/lazarus-update.log" 2>$null
  exit 1
}

# --- Listo --------------------------------------------------------------
Step "Actualizacion aplicada"
Adb -s $serial forward tcp:8420 tcp:8420 | Out-Null
Say "Tunel USB activo. Panel en: http://localhost:8420"
Warn "Si lo ves cacheado, fuerza recarga (en la app: cierra y reabre desde Recientes)."
Adb -s $serial shell "rm -f /sdcard/Download/lazarus-update.tar" 2>$null | Out-Null
