#!/data/data/com.termux/files/usr/bin/bash
#
# Bootstrap que se ejecuta DENTRO de Termux, lanzado por el deployer de PC
# (deploy-from-pc.ps1 / .sh). No está pensado para ejecutarse a mano.
#
# Extrae el código de Lazarus (empujado por adb a /sdcard/Download), corre el
# instalador local y deja señales en el almacenamiento compartido para que el
# PC sepa que terminó y pueda leer el token.
#
# Todo el log va a /sdcard/Download/lazarus-install.log para poder seguirlo
# desde el PC con `adb shell tail`.

SHARED="/storage/emulated/0/Download"
LOG="$SHARED/lazarus-install.log"
SRC="$SHARED/lazarus-src.tar"
DEST="$HOME/lazarus"

# Limpia señales de intentos previos para no confundir al PC.
rm -f "$SHARED/lazarus-ready.txt" "$SHARED/lazarus-failed.txt" "$SHARED/lazarus-token.txt"

{
  echo "[deploy] $(date) — Iniciando instalación de Lazarus"

  if [ ! -f "$SRC" ]; then
    echo "[deploy] ERROR: no encuentro $SRC (¿falló el adb push?)"
    echo "FAILED" > "$SHARED/lazarus-failed.txt"
    exit 1
  fi

  echo "[deploy] Extrayendo código en $DEST ..."
  mkdir -p "$DEST"
  tar xf "$SRC" -C "$DEST"

  if [ ! -f "$DEST/install/install-local.sh" ]; then
    echo "[deploy] ERROR: el paquete no contiene install/install-local.sh"
    echo "FAILED" > "$SHARED/lazarus-failed.txt"
    exit 1
  fi

  echo "[deploy] Ejecutando instalador local (puede tardar varios minutos)..."
  if bash "$DEST/install/install-local.sh"; then
    echo "[deploy] Instalador terminó OK"
  else
    echo "[deploy] ERROR: el instalador local falló"
    echo "FAILED" > "$SHARED/lazarus-failed.txt"
    exit 1
  fi

  # El agente crea el token en su primer arranque; espera a que aparezca.
  echo "[deploy] Esperando al token del agente..."
  for i in $(seq 1 20); do
    if [ -f "$DEST/agent/.lazarus-token" ]; then
      cp -f "$DEST/agent/.lazarus-token" "$SHARED/lazarus-token.txt"
      echo "[deploy] Token copiado a almacenamiento compartido"
      break
    fi
    sleep 1
  done

  echo "READY" > "$SHARED/lazarus-ready.txt"
  echo "[deploy] $(date) — LISTO. Lazarus instalado y agente arrancado."
} >> "$LOG" 2>&1

# Eco final visible en la propia terminal de Termux.
echo ""
echo "=================================================="
echo " Lazarus instalado. Puedes cerrar esta ventana."
echo " El panel está en http://<ip-del-movil>:8420"
echo "=================================================="
