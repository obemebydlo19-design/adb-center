#!/usr/bin/env bash
# Удаление ADB Center (Linux).
set -euo pipefail

if [ "$(id -u)" -eq 0 ]; then SUDO=""; else SUDO="sudo"; fi
DEST="/opt/adb-center"

echo "== ADB Center: удаление =="
$SUDO rm -f /usr/bin/adb-center
$SUDO rm -f /usr/share/applications/adb-center.desktop
$SUDO update-desktop-database /usr/share/applications 2>/dev/null || true
$SUDO rm -rf "$DEST"

CFG="$HOME/.config/adb-center"
if [ -d "$CFG" ]; then
  read -r -p "Удалить настройки и журналы ($CFG)? [y/N] " ans
  if [ "$ans" = "y" ] || [ "$ans" = "Y" ]; then rm -rf "$CFG"; fi
fi
echo "Готово."
