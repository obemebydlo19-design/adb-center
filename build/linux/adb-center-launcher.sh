#!/usr/bin/env bash
# ADB Center — запуск (Linux).
# Если собрана нативная оболочка (WebView2/WebKitGTK) — запускает её,
# иначе поднимает локальный сервер и открывает интерфейс в отдельном окне браузера.
set -euo pipefail

DIR="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"

if [ -x "$DIR/adb-center-shell" ]; then
  exec "$DIR/adb-center-shell"
fi

NODE="$DIR/node/node"
if [ ! -x "$NODE" ]; then
  NODE="$(command -v node || true)"
fi
if [ -z "$NODE" ]; then
  echo "Не найден Node.js. Установите: sudo apt install nodejs" >&2
  exit 1
fi

PORTFILE="$(mktemp)"
SERVER_PID=""
cleanup() {
  if [ -n "$SERVER_PID" ]; then kill "$SERVER_PID" 2>/dev/null || true; fi
  rm -f "$PORTFILE"
}
trap cleanup EXIT INT TERM

"$NODE" "$DIR/app/server.js" --port 0 --print-port >"$PORTFILE" 2>/dev/null &
SERVER_PID=$!

TOKEN=""
PORT=""
for _ in $(seq 1 120); do
  TOKEN="$(grep -o 'ADB_CENTER_TOKEN=[0-9a-f]*' "$PORTFILE" 2>/dev/null | head -1 | cut -d= -f2 || true)"
  PORT="$(grep -o 'ADB_CENTER_PORT=[0-9]*' "$PORTFILE" 2>/dev/null | head -1 | cut -d= -f2 || true)"
  [ -n "$PORT" ] && break
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    echo "Бэкенд завершился с ошибкой. Запустите вручную для диагностики:" >&2
    echo "  $NODE $DIR/app/server.js" >&2
    exit 1
  fi
  sleep 0.1
done

if [ -z "$PORT" ] || [ -z "$TOKEN" ]; then
  echo "Бэкенд не сообщил порт за 12 секунд" >&2
  exit 1
fi

URL="http://127.0.0.1:${PORT}/?token=${TOKEN}"
CACHE="${XDG_CACHE_HOME:-$HOME/.cache}/adb-center-browser"
mkdir -p "$CACHE"

BROWSER=""
for c in google-chrome google-chrome-stable chromium chromium-browser microsoft-edge brave-browser vivaldi; do
  if command -v "$c" >/dev/null 2>&1; then BROWSER="$c"; break; fi
done

if [ -n "$BROWSER" ]; then
  "$BROWSER" --app="$URL" --window-size=1320,860 --class=adb-center \
    --user-data-dir="$CACHE" --no-first-run --no-default-browser-check >/dev/null 2>&1 &
  BPID=$!
  # Ждём закрытия окна приложения
  wait "$BPID" 2>/dev/null || true
else
  echo "Не найден Chromium/Chrome/Edge — открываю в браузере по умолчанию."
  echo "Для окна-приложения установите chromium: sudo apt install chromium"
  xdg-open "$URL" >/dev/null 2>&1 || true
  echo "Интерфейс доступен по адресу: $URL"
  echo "Нажмите Ctrl+C, чтобы остановить сервер."
  wait "$SERVER_PID" 2>/dev/null || true
fi
