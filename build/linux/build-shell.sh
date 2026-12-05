#!/usr/bin/env bash
# Сборка нативной оболочки ADB Center на Linux (WebKitGTK).
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"

if ! command -v cargo >/dev/null 2>&1; then
  echo "Нужен Rust: https://rustup.rs" >&2
  exit 1
fi

echo "== Проверка зависимостей WebKitGTK =="
if command -v apt >/dev/null 2>&1; then
  sudo apt install -y build-essential pkg-config libwebkit2gtk-4.1-dev libgtk-3-dev libssl-dev || true
elif command -v dnf >/dev/null 2>&1; then
  sudo dnf install -y gcc gcc-c++ make pkgconf webkit2gtk4.1-devel gtk3-devel openssl-devel || true
fi

echo "== Сборка =="
cargo build --release

cp target/release/adb-center ../adb-center-shell
chmod +x ../adb-center-shell
echo ""
echo "Готово: $(cd .. && pwd)/adb-center-shell"
echo "Теперь ./adb-center запустится в нативном окне."
