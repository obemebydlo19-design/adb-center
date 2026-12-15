#!/usr/bin/env bash
# Установка ADB Center (Linux).
set -euo pipefail

SRC="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"
DEST="/opt/adb-center"

if [ "$(id -u)" -eq 0 ]; then SUDO=""; else SUDO="sudo"; fi

echo "== ADB Center: установка в $DEST =="
$SUDO rm -rf "$DEST"
$SUDO mkdir -p "$DEST"
$SUDO cp -a "$SRC"/. "$DEST"/

for f in adb-center install.sh uninstall.sh adb-center-shell; do
  [ -f "$DEST/$f" ] && $SUDO chmod +x "$DEST/$f" || true
done
[ -f "$DEST/node/node" ] && $SUDO chmod +x "$DEST/node/node"
[ -f "$DEST/app/tools/platform-tools/adb" ] && $SUDO chmod +x "$DEST/app/tools/platform-tools/adb"
[ -f "$DEST/app/tools/aapt2/aapt2" ] && $SUDO chmod +x "$DEST/app/tools/aapt2/aapt2"

$SUDO ln -sf "$DEST/adb-center" /usr/bin/adb-center
$SUDO install -Dm644 "$DEST/adb-center.desktop" /usr/share/applications/adb-center.desktop
$SUDO update-desktop-database /usr/share/applications 2>/dev/null || true
$SUDO gtk-update-icon-cache -f /usr/share/icons/hicolor 2>/dev/null || true

echo ""
if ! command -v scrcpy >/dev/null 2>&1 && [ ! -f "$DEST/scrcpy/scrcpy" ]; then
  echo "Для зеркала экрана установите scrcpy:"
  echo "  Debian/Ubuntu: sudo apt install scrcpy"
  echo "  Fedora:        sudo dnf install scrcpy"
  echo "  Arch:          sudo pacman -S scrcpy"
  echo ""
fi

echo "Готово! Запуск: adb-center  (или из меню приложений)"
echo "Удаление:      sudo /opt/adb-center/uninstall.sh"
