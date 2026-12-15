# Трейлер ADB Center (48 c, 1080p, со звуком)

Готовый ролик: [`../ADB-Center-Trailer-1.6.0.mp4`](../ADB-Center-Trailer-1.6.0.mp4) (H.264 + AAC, 1920×1080, 30 fps, ~48 с).
Постер: [`../trailer-poster.jpg`](../trailer-poster.jpg).

В этой папке — исходники ролика: он целиком рисуется на HTML Canvas (без After Effects, без внешних библиотек), а звук синтезируется на Python (numpy) в WAV. Поэтому трейлер можно пересобрать в любой момент.

## Как пересобрать

Нужны: Node.js 24, Python + numpy, Chromium/Edge, ffmpeg.

```bash
# 1. Звук (48 c, 48 кГц, стерео)
python audio.py

# 2. Сервер ассетов и приёмника кадров
node server.js          # http://127.0.0.1:47100

# 3. Открыть в Chromium/Edge (headless тоже подойдёт)
#    http://127.0.0.1:47100/ — кадры 0..1439 положатся в frames/ (30 fps × 48 c)
#    Готовность: файл done.txt

# 4. Собрать MP4
ffmpeg -y -framerate 30 -i frames/%05d.jpg -i audio.wav \
  -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" \
  -c:v libx264 -preset medium -crf 19 -color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv \
  -movflags +faststart -c:a aac -b:a 192k -ar 48000 -shortest ../ADB-Center-Trailer-1.6.0.mp4
```

## Сцены

| Время | Сцена |
|---|---|
| 0–6 с | Заставка: логотип, «ADB Center», v1.6.0 Neon Glass Ultra |
| 6–12 с | 01 · Подключение — USB, Wi-Fi, QR, автопереподключение |
| 12–18 с | 02 · Приложения — иконки и имена, поиск, экспорт APK |
| 18–24 с | 03 · Debloat-пресеты — safe/risky, обратимость |
| 24–30 с | 04 · Дизайн — Ctrl+K, 4 акцента, 3D |
| 30–36 с | 05 · Данные — мониторинг, файлы, галерея, XAPK |
| 36–40.5 с | 06 · Приватность — локально, без телеметрии, MIT |
| 40.5–48 с | Финал: призыв скачать, ссылка на GitHub |

Звук: эмбиент-пэд (аккорды Am–F–C–G), бас, арпеджио, вуши и импакты на переходах, райзер перед финалом, «пинги» на появлении пунктов.
