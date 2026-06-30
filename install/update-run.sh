#!/data/data/com.termux/files/usr/bin/bash
#
# Actualización en caliente de Lazarus DENTRO de Termux. Pensado para aplicar
# cambios de código ya copiados por adb a /sdcard/Download (sin reinstalar todo).
#
#   - Extrae lazarus-update.tar sobre ~/lazarus (solo los archivos cambiados).
#   - Instala dependencias nuevas del agente (npm install).
#   - Reinicia el servicio supervisado.
#
# Deja señales en /sdcard/Download para que el PC sepa si fue bien.
# No está pensado para ejecutarse a mano.

SHARED="/storage/emulated/0/Download"
LOG="$SHARED/lazarus-update.log"
SRC="$SHARED/lazarus-update.tar"
DEST="$HOME/lazarus"

rm -f "$SHARED/lazarus-update-ok.txt" "$SHARED/lazarus-update-fail.txt"

ok=0
{
  echo "[update] $(date) — Iniciando actualización de Lazarus"

  if [ ! -f "$SRC" ]; then
    echo "[update] ERROR: no encuentro $SRC (¿falló el adb push?)"
  elif [ ! -d "$DEST/agent" ]; then
    echo "[update] ERROR: no encuentro $DEST/agent (¿Lazarus instalado?)"
  else
    echo "[update] Extrayendo cambios en $DEST ..."
    if tar xf "$SRC" -C "$DEST"; then
      echo "[update] Instalando dependencias del agente ..."
      if ( cd "$DEST/agent" && npm install --omit=dev --omit=optional ); then
        echo "[update] Reiniciando el servicio ..."
        # SVDIR debe apuntar al directorio de servicios de termux-services; sin
        # exportarlo, 'sv' falla con "unable to change to service directory" en
        # contextos no interactivos (como este, lanzado por adb).
        export SVDIR="${SVDIR:-$PREFIX/var/service}"
        if sv restart lazarus 2>/dev/null; then
          echo "[update] Servicio reiniciado (sv)"
        else
          # Fallback: si runsv supervisa el agente, matar el proceso fuerza un
          # relanzado inmediato con el código nuevo. Cubrimos varias formas del
          # comando según cómo se arrancara el agente.
          echo "[update] sv no disponible; forzando relanzado del agente"
          pkill -f "$DEST/agent/src/index.js" 2>/dev/null \
            || pkill -f "lazarus/agent/src/index.js" 2>/dev/null \
            || pkill -f "node .*index.js" 2>/dev/null || true
          . "$PREFIX/etc/profile.d/start-services.sh" 2>/dev/null || true
          sv up lazarus 2>/dev/null || true
        fi
        ok=1
      else
        echo "[update] ERROR: npm install falló"
      fi
    else
      echo "[update] ERROR: no se pudo extraer el paquete"
    fi
  fi

  if [ "$ok" = "1" ]; then
    echo "OK" > "$SHARED/lazarus-update-ok.txt"
    echo "[update] $(date) — LISTO"
  else
    echo "FAILED" > "$SHARED/lazarus-update-fail.txt"
    echo "[update] $(date) — FALLÓ"
  fi
} >> "$LOG" 2>&1

echo ""
echo "=================================================="
echo " Actualización de Lazarus finalizada (ver log)."
echo "=================================================="
