#!/data/data/com.termux/files/usr/bin/bash
# Activa allow-external-apps en Termux para que el launcher pueda usar RUN_COMMAND
# (arrancar el agente sin sacar Termux a primer plano). Idempotente.
SHARED="/storage/emulated/0/Download"
rm -f "$SHARED/laz-rc-ok.txt"
mkdir -p "$HOME/.termux"
touch "$HOME/.termux/termux.properties"
if ! grep -q '^allow-external-apps=true' "$HOME/.termux/termux.properties"; then
  printf '\nallow-external-apps=true\n' >> "$HOME/.termux/termux.properties"
fi
termux-reload-settings 2>/dev/null || true
echo OK > "$SHARED/laz-rc-ok.txt"
