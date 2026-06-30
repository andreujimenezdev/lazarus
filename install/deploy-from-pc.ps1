# =====================================================================
#  Lazarus — Instalador "de un clic" desde el PC (Windows / PowerShell)
# =====================================================================
#
#  Convierte un Android viejo en un servidor Lazarus SIN tocar la terminal
#  del movil. Tu solo:
#    1) Activa "Depuracion USB" en el movil (Ajustes > Opciones de desarrollo).
#    2) Conecta el movil al PC por USB y acepta el dialogo "Permitir depuracion".
#    3) Ejecuta este script:  powershell -ExecutionPolicy Bypass -File install\deploy-from-pc.ps1
#
#  El script hace el resto: instala Termux + plugins, copia Lazarus, lo instala
#  y abre el panel en tu navegador.
#
#  Requisitos: tener 'adb' (Android Platform Tools). Si no lo tienes, el script
#  te dice como conseguirlo.
# ---------------------------------------------------------------------

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot   # carpeta raiz del repo

function Say  ($m) { Write-Host "[lazarus] $m" -ForegroundColor Green }
function Warn ($m) { Write-Host "[lazarus] $m" -ForegroundColor Yellow }
function Err  ($m) { Write-Host "[lazarus] $m" -ForegroundColor Red }
function Step ($m) { Write-Host ""; Write-Host "==> $m" -ForegroundColor Cyan }

# --- Localizar adb -------------------------------------------------------
function Resolve-Adb {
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
  Err "No encuentro 'adb' (Android Platform Tools)."
  Warn "Descargalo aqui y descomprime: https://developer.android.com/tools/releases/platform-tools"
  Warn "Luego vuelve a ejecutar este script (o anade la carpeta al PATH)."
  exit 1
}
function Adb { & $Adb @args }

# --- Esperar y validar el dispositivo -----------------------------------
Step "Buscando tu dispositivo Android por USB"
Say "Usando adb: $Adb"
Adb start-server | Out-Null
$deadline = (Get-Date).AddSeconds(60)
$serial = $null
while ((Get-Date) -lt $deadline) {
  $lines = (Adb devices) -split "`r?`n" | Where-Object { $_ -match "\t" }
  $authorized = $lines | Where-Object { $_ -match "\tdevice$" }
  $unauth     = $lines | Where-Object { $_ -match "\tunauthorized$" }
  if ($authorized) { $serial = ((@($authorized)[0]) -split "\t")[0]; break }
  if ($unauth) {
    Warn "El movil aparece como NO autorizado. Mira la pantalla del movil y pulsa"
    Warn "'Permitir depuracion USB' (marca 'Siempre')."
  } else {
    Warn "No veo ningun movil. Conectalo por USB y activa la Depuracion USB."
  }
  Start-Sleep 3
}
if (-not $serial) {
  Err "No pude detectar un dispositivo autorizado en 60s. Revisa el cable y la depuracion USB."
  exit 1
}
$abi     = (Adb -s $serial shell getprop ro.product.cpu.abi).Trim()
$model   = (Adb -s $serial shell getprop ro.product.model).Trim()
$sdk     = (Adb -s $serial shell getprop ro.build.version.sdk).Trim()
Say "Dispositivo: $model · Android SDK $sdk · ABI $abi (serie $serial)"

# Mantener la pantalla encendida mientras dura el proceso.
Adb -s $serial shell svc power stayon true 2>$null | Out-Null

# --- Resolver y descargar los 3 APK de Termux (mismo origen = misma firma) -
function Get-TermuxApkUrl ($repo, $deviceAbi) {
  # Usa la API de releases de GitHub; prefiere el APK universal y, si no, el de
  # la ABI del dispositivo. Todos los repos termux/* comparten firma en GitHub.
  $api = "https://api.github.com/repos/termux/$repo/releases/latest"
  try {
    $rel = Invoke-RestMethod -Uri $api -Headers @{ "User-Agent" = "lazarus-deployer" } -TimeoutSec 20
  } catch {
    throw "No pude consultar releases de termux/$repo ($($_.Exception.Message))"
  }
  $assets = $rel.assets | Where-Object { $_.name -like "*.apk" }
  $pick = $assets | Where-Object { $_.name -like "*universal*.apk" } | Select-Object -First 1
  if (-not $pick -and $deviceAbi) {
    $pick = $assets | Where-Object { $_.name -like "*$deviceAbi*.apk" } | Select-Object -First 1
  }
  if (-not $pick) { $pick = $assets | Select-Object -First 1 }
  if (-not $pick) { throw "No hay APK en el ultimo release de termux/$repo" }
  return @{ Url = $pick.browser_download_url; Name = $pick.name; Version = $rel.tag_name }
}

function Download-File ($url, $dest) {
  Invoke-WebRequest -Uri $url -OutFile $dest -TimeoutSec 180
}

$work = Join-Path $env:TEMP "lazarus-deploy"
New-Item -ItemType Directory -Force -Path $work | Out-Null

Step "Descargando Termux y sus plugins (Boot + API)"
$repos = @(
  @{ repo = "termux-app";  label = "Termux" },
  @{ repo = "termux-boot"; label = "Termux:Boot" },
  @{ repo = "termux-api";  label = "Termux:API" }
)
$apks = @()
foreach ($r in $repos) {
  $info = Get-TermuxApkUrl $r.repo $abi
  $out  = Join-Path $work $info.Name
  if (-not (Test-Path $out)) {
    Say "$($r.label) $($info.Version) — descargando..."
    Download-File $info.Url $out
  } else {
    Say "$($r.label) $($info.Version) — ya descargado"
  }
  $apks += $out
}

# --- Instalar los APK ----------------------------------------------------
Step "Instalando Termux en el movil (concediendo permisos)"
foreach ($apk in $apks) {
  Say "Instalando $(Split-Path $apk -Leaf) ..."
  # -r reinstala, -g concede permisos en tiempo de ejecucion (evita dialogos).
  $res = (Adb -s $serial install -r -g $apk) 2>&1 | Out-String
  if ($res -match "Success") {
    Say "  OK"
  } elseif ($res -match "INSTALL_FAILED_UPDATE_INCOMPATIBLE|signatures do not match") {
    Err "Ya hay un Termux instalado con OTRA firma (probablemente de F-Droid/Play)."
    Warn "Desinstalalo primero (perderas sus datos) y reintenta:"
    Warn "  adb uninstall com.termux"
    exit 1
  } else {
    Warn "Resultado inesperado instalando $(Split-Path $apk -Leaf):"
    Write-Host $res
  }
}

# --- Primer arranque de Termux (desempaqueta su entorno) ----------------
Step "Arrancando Termux por primera vez (prepara su entorno)"
Adb -s $serial shell input keyevent KEYCODE_WAKEUP | Out-Null
Adb -s $serial shell am start -n com.termux/.app.TermuxActivity | Out-Null
Say "Esperando a que Termux desempaquete su sistema base..."
Start-Sleep 20

# --- Empujar el codigo de Lazarus + el bootstrap ------------------------
Step "Copiando Lazarus al movil"
$tar = Join-Path $work "lazarus-src.tar"
if (Test-Path $tar) { Remove-Item $tar }
# Empaqueta el repo (sin node_modules, builds, tokens ni logs).
& tar -cf $tar -C $ProjectRoot --exclude=*node_modules* --exclude=*dist* --exclude=*lazarus-cache* --exclude=*/log/* --exclude=*.log --exclude=*lazarus-token --exclude=*lazarus-settings.json agent web install docs services README.md
Adb -s $serial push $tar /sdcard/Download/lazarus-src.tar | Out-Null
Adb -s $serial push (Join-Path $ProjectRoot "install\deploy-run.sh") /sdcard/Download/deploy-run.sh | Out-Null
Say "Codigo copiado."

# --- Lanzar la instalacion dentro de Termux -----------------------------
Step "Lanzando la instalacion dentro de Termux"
Adb -s $serial shell input keyevent KEYCODE_WAKEUP | Out-Null
Adb -s $serial shell am start -n com.termux/.app.TermuxActivity | Out-Null
Start-Sleep 3
# Escribimos el comando en 2 partes porque 'input text' no admite espacios:
# 'bash' + tecla ESPACIO (keyevent 62) + ruta + ENTER (keyevent 66).
Adb -s $serial shell input text "bash" | Out-Null
Adb -s $serial shell input keyevent 62 | Out-Null      # espacio
Adb -s $serial shell input text "/sdcard/Download/deploy-run.sh" | Out-Null
Adb -s $serial shell input keyevent 66 | Out-Null      # enter
Say "Instalacion en marcha. Esto puede tardar 5-15 min (descargas + compilado)."
Warn "Manten el movil conectado y la pantalla encendida."

# --- Esperar a que termine ----------------------------------------------
Step "Esperando a que Lazarus termine de instalarse"
$ok = $false
$deadline = (Get-Date).AddMinutes(20)
while ((Get-Date) -lt $deadline) {
  Start-Sleep 10
  $ready  = (Adb -s $serial shell "test -f /sdcard/Download/lazarus-ready.txt && echo YES") 2>$null
  $failed = (Adb -s $serial shell "test -f /sdcard/Download/lazarus-failed.txt && echo YES") 2>$null
  if ($ready -match "YES")  { $ok = $true; break }
  if ($failed -match "YES") {
    Err "La instalacion fallo. Ultimas lineas del log:"
    Adb -s $serial shell "tail -25 /sdcard/Download/lazarus-install.log" 2>$null
    exit 1
  }
  # Progreso: muestra la ultima linea del log.
  $last = (Adb -s $serial shell "tail -1 /sdcard/Download/lazarus-install.log") 2>$null
  if ($last) { Write-Host "    $last" -ForegroundColor DarkGray }
}
if (-not $ok) {
  Err "Se agoto el tiempo de espera (20 min). Revisa el movil."
  Adb -s $serial shell "tail -25 /sdcard/Download/lazarus-install.log" 2>$null
  exit 1
}
Say "¡Instalacion completada!"

# --- Recuperar token y abrir el panel -----------------------------------
Step "Abriendo el panel de Lazarus"
$token = (Adb -s $serial shell "cat /sdcard/Download/lazarus-token.txt 2>/dev/null").Trim()
# El shell de adb no trae awk; pedimos la ruta cruda y parseamos la IP en el PC.
$route = (Adb -s $serial shell "ip route get 1.1.1.1 2>/dev/null") | Out-String
$ip    = if ($route -match "src\s+(\d+\.\d+\.\d+\.\d+)") { $Matches[1] } else { $null }

# Tunel para abrirlo comodo desde este PC aunque no sepas la IP del movil.
Adb -s $serial forward tcp:8420 tcp:8420 | Out-Null
$localUrl = "http://localhost:8420/"
if ($token) { $localUrl = "http://localhost:8420/?token=$token" }

Write-Host ""
Say "================ LAZARUS LISTO ================"
if ($ip)    { Say "En tu red WiFi:   http://${ip}:8420" }
Say "Desde este PC:    http://localhost:8420  (tunel USB activo)"
if ($token) { Say "Token de acceso:  $token" }
Say "=============================================="
Warn "Recuerda en el movil (una sola vez):"
Warn " - Abre la app 'Termux:Boot' para que Lazarus arranque tras reiniciar."
Warn " - Ajustes > Apps > Termux > Bateria > Sin restricciones."

# Limpieza: el token no debe quedarse en almacenamiento compartido.
Adb -s $serial shell "rm -f /sdcard/Download/lazarus-token.txt /sdcard/Download/lazarus-src.tar /sdcard/Download/lazarus-ready.txt" 2>$null | Out-Null

try { Start-Process $localUrl } catch { }
Say "He abierto el panel en tu navegador. ¡Disfruta tu nuevo servidor!"
