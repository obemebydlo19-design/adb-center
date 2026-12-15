# Сторонние компоненты и лицензии

ADB Center распространяется по лицензии **MIT** (см. `LICENSE`).
В состав установщика/архива входят сторонние компоненты, распространяемые
по своим лицензиям. Все они используются как отдельные исполняемые файлы,
исходный код приложения их не модифицирует.

| Компонент | Версия | Лицензия | Правообладатель | Где взять |
|---|---|---|---|---|
| **Node.js** | 24.x | MIT | OpenJS Foundation | https://nodejs.org |
| **Android SDK Platform-Tools / adb** | 37.0.3 | Apache License 2.0 | Google LLC | https://developer.android.com/studio/releases/platform-tools |
| **scrcpy** (+ scrcpy-server) | 5.0.1 | Apache License 2.0 | Genymobile / Simon Ser | https://github.com/Genymobile/scrcpy |
| **aapt2** | 8.6.1 | Apache License 2.0 | Google LLC | https://developer.android.com/studio/command-line/aapt2 (Maven: `com.android.tools.build:aapt2`) |
| **WebView2 Runtime** | системный | Условия Microsoft | Microsoft Corporation | Уже установлен в Windows 10/11 (системный компонент, не входит в установщик) |

Тексты лицензий поставляются вместе с приложением:

- `node/LICENSE` — лицензия Node.js;
- `app/tools/platform-tools/NOTICE.txt` — NOTICE для platform-tools (Apache 2.0);
- `app/tools/scrcpy/LICENSE.txt` — лицензия scrcpy (Apache 2.0);
- `app/tools/aapt2/NOTICE` — NOTICE для aapt2 (Apache 2.0);
- `LICENSE.txt` — лицензия MIT самого приложения.

## Товарные знаки

- **Android** — товарный знак Google LLC.
- **SberBox**, **Салют** — товарные знаки ПАО Сбербанк.
- **Windows**, **Microsoft Edge** — товарные знаки Microsoft Corporation.
- Прочие названия принадлежат их владельцам.

Проект **неофициальный**: он не связан с Google, SberDevices/Сбербанк,
Microsoft, Genymobile и не одобрен ими. Упоминание устройств и брендов носит
информационный характер (описание совместимости).

## Ограничение ответственности

Программа предоставляется «как есть», без гарантий. Авторы не несут
ответственности за возможный ущерб устройству, данным или третьим лицам
в результате использования приложения. Вы используете его на свой риск
и только на собственных устройствах.
