#!/data/data/com.termux/files/usr/bin/bash
# Reinicio puntual del servicio Lazarus dentro de Termux.
# No reinstala nada: solo reanuda el agente supervisado por termux-services.
SHARED="/storage/emulated/0/Download"
LOG="$SHARED/lazarus-restart.log"
rm -f "$SHARED/lazarus-restart-ok.txt" "$SHARED/lazarus-restart-fail.txt"
export SVDIR="${SVDIR:-$PREFIX/var/service}"
ok=0
{
  echo "[restart] $(date) — Reiniciando servicio lazarus"
  if sv restart lazarus 2>/dev/null; then
    echo "[restart] sv restart OK"
  else
    echo "[restart] sv no disponible; forzando relanzado"
    pkill -f "$HOME/lazarus/agent/src/index.js" 2>/dev/null || true
    . "$PREFIX/etc/profile.d/start-services.sh" 2>/dev/null || true
    sv up lazarus 2>/dev/null || true
  fi
  sleep 4
  echo "[restart] estado del servicio:"
  sv status lazarus 2>/dev/null || true
  echo "[restart] health local:"
  curl -s -m 6 http://127.0.0.1:8420/api/health || echo "CURL_FAIL"
  echo ""
  ok=1
} >> "$LOG" 2>&1
if [ "$ok" = "1" ]; then
  echo "OK" > "$SHARED/lazarus-restart-ok.txt"
else
  echo "FAILED" > "$SHARED/lazarus-restart-fail.txt"
fi
