# Пресс-кит ADB Center 1.5.0

Короткие описания проекта для прессы, каналов и каталогов. Все факты сверены с
`README.md`, `README.ru.md`, `CHANGELOG.md`, `PRIVACY.md`, `SECURITY.md` и
`website/index.html`. Цифры можно округлять только в пределах, указанных здесь;
слова «лучший», «№1» и любые отзывы не добавлять.

## Бойлерплейты

### RU — 50 слов

ADB Center — открытый менеджер Android-устройств по ADB для Windows и Linux. В одном окне:
USB, Wi-Fi и QR-сопряжение, зеркало экрана через scrcpy, приложения с настоящими именами и
иконками, debloat-пресеты, установка XAPK со сплитами и OBB, файлы, галерея, мониторинг,
твики и терминал. Лицензия MIT, без телеметрии, аккаунтов и облака. Интерфейс пока русский,
проект молодой.

*Слов: {{WORDS_RU50}} · знаков: {{LEN_RU50}}*

### RU — 100 слов

ADB Center — открытый менеджер Android-устройств по ADB для Windows и Linux. Приложение
собирает в одном окне то, что обычно разбросано по командной строке и десятку утилит:
подключение по USB, Wi-Fi и QR-коду, зеркало экрана через scrcpy с управлением мышью и
клавиатурой, менеджер приложений с настоящими именами и иконками, debloat-пресеты для
популярных производителей, установку XAPK/APKS/APKM со сплитами и OBB, файловый менеджер,
галерею, мониторинг, твики и терминал ADB. adb, scrcpy, Node.js и aapt2 уже входят в
комплект, поэтому установка — это один архив, а не настройка Android SDK. Лицензия MIT,
без телеметрии, аккаунтов и облака: интерфейс общается только с локальным сервером на
127.0.0.1. Требования: Windows 10/11 x64 с WebView2 или Linux x86_64. Интерфейс пока
русский, проект молодой.

*Слов: {{WORDS_RU100}} · знаков: {{LEN_RU100}}*

### RU — 250 слов

ADB Center — открытый менеджер Android-устройств по ADB для Windows и Linux, распространяемый
под лицензией MIT. Проект вырос из бытовой задачи: ТВ-приставка на Android TV, YouTube и
желание управлять устройством без командной строки. Сегодня это одно окно, в котором собраны
подключение по USB и Wi-Fi, сопряжение по шестизначному коду и QR-коду (Android 11+),
автопереподключение известных устройств, зеркало экрана через scrcpy с управлением мышью и
клавиатурой, менеджер приложений с настоящими именами и иконками, debloat-пресеты для
популярных семейств устройств, установка APK, XAPK, APKS и APKM со сплитами и OBB, файловый
менеджер, галерея, мониторинг батареи и системы, твики экрана и терминал ADB с журналом
команд.

adb, scrcpy, Node.js и aapt2 входят в комплект: пользователю не нужно ставить Android SDK,
отдельный scrcpy или Node.js. Windows-сборка существует в двух вариантах — установщик с
ярлыками и портативная ZIP-версия без прав администратора. Для Linux есть архив с
установкой из распакованной папки или системной установкой; зеркало на Linux использует
системный пакет scrcpy.

Приватность — часть архитектуры, а не настройка: локальный бэкенд слушает только 127.0.0.1,
требует случайный 192-битный токен при каждом запуске и отвечает 401 без него; у интерфейса
и сервера нет npm-зависимостей и внешних CDN, а CI проверяет, что в коде приложения нет
внешних адресов. Телеметрии, аккаунтов, облака и рекламы нет. Данные хранятся локально:
настройки и кэш иконок — в профиле приложения, скриншоты и загрузки — в стандартных папках.

Ограничения тоже честные: только Windows и Linux (macOS пока нет), нет fastboot и прошивки,
нет бэкапа данных приложений, нет собственного маппинга клавиш, интерфейс пока только на
русском. Проект молодой. Установщик для Windows весит около 35 МБ, архив для Linux — около
47 МБ.

*Слов: {{WORDS_RU250}} · знаков: {{LEN_RU250}}*

### EN — 50 words

ADB Center is an open-source Android device manager for Windows and Linux. One window covers
USB, Wi-Fi and QR pairing, scrcpy screen mirroring, apps with real names and icons, debloat
presets, XAPK installs with splits and OBB, files, gallery, monitoring, tweaks and a terminal.
MIT licensed, local-only, no telemetry, accounts or cloud. The UI is Russian-only for now, and
the project is young.

*Words: {{WORDS_EN50}} · characters: {{LEN_EN50}}*

### EN — 100 words

ADB Center is an open-source (MIT) Android device manager for Windows and Linux. It puts in one
window what usually lives in a terminal and a dozen utilities: USB, Wi-Fi and QR pairing, scrcpy
screen mirroring with mouse and keyboard control, an app manager with real app names and icons,
debloat presets for common vendors, XAPK/APKS/APKM installs with split filtering and OBB
placement, a file manager, gallery, device monitoring, tweaks and an ADB terminal. adb, scrcpy,
Node.js and aapt2 are bundled, so installation is one archive rather than an Android SDK setup.
MIT licensed, with no telemetry, accounts or cloud: the UI talks only to a local server on
127.0.0.1. Requirements: Windows 10/11 x64 with WebView2, or Linux x86_64. The UI is
Russian-only for now, and the project is young.

*Words: {{WORDS_EN100}} · characters: {{LEN_EN100}}*

### EN — 250 words

ADB Center is an open-source Android device manager for Windows and Linux, released under the
MIT license. It started with a practical problem: an Android TV box, YouTube, and a wish to
manage the device without living in a command line. Today it is a single window that covers USB
and Wi-Fi connections, pairing by six-digit code and by QR code (Android 11+), auto-reconnect
for known devices, scrcpy screen mirroring with mouse and keyboard control, an app manager with
real app names and icons, debloat presets for common device families, APK/XAPK/APKS/APKM
installs with split filtering and OBB placement, a file manager, a gallery, battery and system
monitoring, display tweaks and an ADB terminal with a command log.

adb, scrcpy, Node.js and aapt2 are bundled, so users do not need to install the Android SDK,
scrcpy or Node.js separately. The Windows build comes as an installer with shortcuts and as a
portable ZIP that needs no administrator rights. On Linux there is a tarball that runs from the
unpacked folder, with an optional system install; screen mirroring uses the system scrcpy
package.

Privacy is part of the architecture, not a setting: the local backend listens on 127.0.0.1
only, requires a random 192-bit token generated on every launch, and answers 401 without it.
The UI and the server have no npm dependencies, no external CDNs, fonts or scripts, and CI
enforces the no-external-URLs rule. There is no telemetry, no account, no cloud and no ads.
Settings and the icon cache stay in the app profile; screenshots and downloads go to standard
folders.

The limitations are honest too: Windows and Linux only (no macOS yet), no fastboot or firmware
flashing, no app data backup, no custom key mapping, and a Russian-only UI at the moment. The
project is young. The Windows installer is about 35 MB, the Linux tarball about 47 MB.

*Words: {{WORDS_EN250}} · characters: {{LEN_EN250}}*

## Факт-лист

| Параметр | Значение |
|---|---|
| Название | ADB Center |
| Версия | 1.5.0 |
| Лицензия | MIT |
| Платформы | Windows 10/11 x64; Linux x86_64 |
| Язык интерфейса | русский (английская локализация запланирована) |
| Требования Windows | Windows 10/11 x64, Microsoft Edge WebView2 Runtime |
| Требования Linux | x86_64; Chromium-браузер для окна в режиме `--app` (Chrome, Chromium, Edge, Brave, Vivaldi); scrcpy из пакетов дистрибутива для зеркала |
| Размеры | установщик Windows ≈35 МБ; архив Linux ≈47 МБ |
| В комплекте | adb 37.0.3, scrcpy 5.0.1 (Windows), Node.js 24.x, aapt2 8.6.1 |
| Стек | Rust-оболочка (wry/tao; WebView2 на Windows, WebKitGTK на Linux), Node.js-бэкенд без npm-зависимостей, интерфейс на чистом HTML/CSS/JS |
| Приватность | локальный сервер только на 127.0.0.1, случайный 192-битный токен, 401 без токена, телеметрии нет |
| Репозиторий | https://github.com/obemebydlo19-design/adb-center |
| Сайт | https://obemebydlo19-design.github.io/adb-center/ |
| Релизы | https://github.com/obemebydlo19-design/adb-center/releases |
| Документация | README.md (EN), README.ru.md (RU), CHANGELOG.md, PRIVACY.md, SECURITY.md, CONTRIBUTING.md |
| Статус | проект молодой; открытый код, один основной мейнтейнер |

Размеры округлены. Точные размеры и контрольные суммы — в ассетах релиза (`SHA256SUMS.txt`).

## Возможности

### RU

- **Подключение**: USB и Wi-Fi, сопряжение по коду и по QR (Android 11+), mDNS-поиск,
  автопереподключение, Wi-Fi ADB в один клик для устройства на USB.
- **Зеркало и управление**: scrcpy, настройки битрейта, разрешения, FPS, режима ввода,
  «поверх всех окон», «не гасить экран», «без звука».
- **Приложения**: все пакеты с поиском и фильтрами, запуск и остановка, отключение и
  включение, удаление, очистка данных, экспорт APK (в том числе пакетно), подробности,
  настоящие имена и иконки из APK через aapt2 с локальным кэшем.
- **Debloat-пресеты**: списки пакетов для Samsung, Xiaomi/Redmi/POCO, Google/Android,
  Android TV (включая SberBox), Huawei/Honor, медиа и соцсетей; уровни safe и risky;
  рискованные пункты по умолчанию выключены; системные приложения только отключаются,
  изменения обратимы.
- **Установка**: APK, XAPK, APKS, APKM, ZIP; фильтрация сплитов по ABI, плотности и языкам;
  автоматическая раскладка OBB; повтор с полным набором при ошибке.
- **Файлы и фото**: файловый менеджер `/sdcard`, загрузка и скачивание, папки, переименование,
  удаление с подтверждением; галерея с полноэкранным просмотром и «Скачать на ПК».
- **Мониторинг и твики**: батарея, температура, ОЗУ, хранилище, CPU, сеть, прошивка;
  разрешение и DPI, частота обновления, тайм-аут экрана, анимации, тёмная тема,
  Wi-Fi/Bluetooth/авиарежим, перезагрузка в Recovery/Bootloader.
- **Действия и терминал**: скриншоты, запись экрана до 3 минут, кнопки навигации, ввод текста,
  открытие ссылки на устройстве, произвольные команды `adb shell`, журнал команд, две темы.

### EN

- **Connection**: USB and Wi-Fi, pairing by code and QR (Android 11+), mDNS discovery,
  auto-reconnect, one-click Wi-Fi ADB for a USB-connected device.
- **Mirroring and control**: scrcpy with bitrate, resolution, FPS, input mode, always-on-top,
  keep-awake, mute-audio and screen-off options.
- **Apps**: every package with search and filters, launch/force-stop, disable/enable, uninstall,
  clear data, APK export (including batch), app details, real names and icons read from the APK
  with aapt2 and cached locally.
- **Debloat presets**: curated package lists for Samsung, Xiaomi/Redmi/POCO, Google/Android,
  Android TV (including SberBox), Huawei/Honor, media and social apps; safe and risky levels;
  risky items off by default; system apps are disabled, not removed, and changes are reversible.
- **Installs**: APK, XAPK, APKS, APKM and ZIP; split filtering by ABI, screen density and
  languages; automatic OBB placement; retry with the full APK set if a filtered install fails.
- **Files and photos**: `/sdcard` file manager with upload, download, folders, rename and
  delete with confirmation; gallery with fullscreen viewer and "Download to PC".
- **Monitoring and tweaks**: battery, temperature, RAM, storage, CPU, network, firmware;
  resolution and DPI, refresh rate, screen timeout, animation speed, dark theme,
  Wi-Fi/Bluetooth/airplane mode, reboot to Recovery or Bootloader.
- **Actions and terminal**: screenshots, screen recording up to 3 minutes, navigation keys,
  text input, open a URL on the device, arbitrary `adb shell` commands, command log, two themes.

## Честные ограничения

### RU

- нет fastboot и прошивки — только перезагрузка в bootloader;
- нет бэкапа и восстановления данных приложений (APK экспортируется, данные — нет);
- нет собственного маппинга клавиш для игр в зеркале;
- нет macOS — только Windows и Linux;
- интерфейс пока только на русском;
- проект молодой: один мейнтейнер, небольшая история, возможны шероховатости;
- бинарники не подписаны сертификатом, поэтому Windows SmartScreen может предупреждать.

### EN

- no fastboot or firmware flashing — only a reboot hint into bootloader;
- no app data backup/restore (APKs can be exported, app data cannot);
- no custom key mapping for games in the mirror;
- no macOS — Windows and Linux only;
- the UI is Russian-only for now;
- the project is young: a single maintainer, a short history, rough edges are possible;
- binaries are not code-signed, so Windows SmartScreen may warn.

## Ссылки

| Что | Ссылка |
|---|---|
| Репозиторий | https://github.com/obemebydlo19-design/adb-center |
| Все релизы | https://github.com/obemebydlo19-design/adb-center/releases |
| Последний релиз | https://github.com/obemebydlo19-design/adb-center/releases/latest |
| Установщик Windows | https://github.com/obemebydlo19-design/adb-center/releases/latest/download/ADB-Center-Setup-1.5.0.exe |
| Портативная Windows ZIP | https://github.com/obemebydlo19-design/adb-center/releases/latest/download/ADB-Center-portable-1.5.0.zip |
| Linux tar.gz | https://github.com/obemebydlo19-design/adb-center/releases/latest/download/ADB-Center-linux-x64-1.5.0.tar.gz |
| Сайт | https://obemebydlo19-design.github.io/adb-center/ |
| README (EN) | https://github.com/obemebydlo19-design/adb-center/blob/main/README.md |
| README (RU) | https://github.com/obemebydlo19-design/adb-center/blob/main/README.ru.md |
| CHANGELOG | https://github.com/obemebydlo19-design/adb-center/blob/main/CHANGELOG.md |
| PRIVACY | https://github.com/obemebydlo19-design/adb-center/blob/main/PRIVACY.md |
| SECURITY | https://github.com/obemebydlo19-design/adb-center/blob/main/SECURITY.md |
| Issues | https://github.com/obemebydlo19-design/adb-center/issues |

## Заголовки

### RU

1. ADB Center 1.5.0: менеджер Android-устройств по ADB — теперь с иконками приложений и debloat-пресетами
2. ADB Center: одно окно вместо командной строки для Android по ADB
3. Открытый менеджер Android для Windows и Linux: знакомимся с ADB Center
4. SberBox, YouTube и ADB: как появился ADB Center
5. ADB Center 1.5.0 — портативная версия, debloat-пресеты и человеческие имена приложений

### EN

1. ADB Center 1.5.0: an open-source Android device manager for Windows and Linux
2. One window for ADB: ADB Center adds app icons, debloat presets and a portable build
3. ADB Center is a local-only, MIT-licensed Android manager for Windows and Linux
4. From an Android TV box to a desktop app: the story behind ADB Center
5. Show HN: ADB Center — manage Android devices over ADB, locally

## Подписи к скриншотам

Все пути — относительно корня репозитория. В подписях нет названий устройств, аккаунтов и
личных данных; при замене скриншотов проверяйте это отдельно.

| Файл | Подпись RU | Caption EN |
|---|---|---|
| `assets/screenshots/devices.png` | Экран устройств: USB и Wi-Fi в одном списке, карточка подключённой приставки | Devices: USB and Wi-Fi in one list, with a connected TV box |
| `assets/screenshots/qr.png` | Сопряжение по QR-коду на Android 11+ | QR pairing on Android 11+ |
| `assets/screenshots/apps.png` | Менеджер приложений: настоящие иконки, названия и пакетные действия | App manager: real icons, names and batch actions |
| `assets/screenshots/drawer.png` | Панель устройства: быстрые действия и сведения | Device panel: quick actions and device info |
| `assets/screenshots/gallery.png` | Галерея: фото и скриншоты прямо с устройства | Gallery: photos and screenshots straight from the device |
| `assets/screenshots/image-viewer.png` | Полноэкранный просмотр и скачивание фото | Fullscreen image viewer with download |
| `assets/screenshots/monitor.png` | Мониторинг: батарея, ОЗУ, хранилище, CPU, сеть | Monitoring: battery, RAM, storage, CPU, network |
| `assets/screenshots/tweaks.png` | Твики: разрешение, DPI, анимации и другие настройки | Tweaks: resolution, DPI, animations and more |
| `assets/screenshots/light.png` | Светлая тема интерфейса | Light theme |
| `assets/screenshots/settings.png` | Настройки: инструменты, зеркало, подключение, приватность | Settings: tools, mirroring, connection, privacy |
| `assets/screenshots/installer-welcome.png` | Установщик Windows: приветственная страница | Windows installer: welcome page |
| `assets/screenshots/installer-components.png` | Установщик Windows: дополнительные компоненты | Windows installer: optional components |
| `assets/demo.gif` | Демо: подключение устройства, зеркало экрана и менеджер приложений | Demo: connecting a device, screen mirroring and app management |
| `assets/banner.png` | Баннер проекта для соцпревью и анонсов | Project banner for social previews and announcements |

Рекомендации: соцпревью GitHub — 1280×640 PNG; для постов берите 1–2 скриншота на тему и
не вставляйте больше четырёх картинок подряд. GIF лучше держать коротким и лёгким, чтобы
он успевал загрузиться в ленте; точный вес проверьте перед публикацией.

## Хэштеги и ключевые слова

`#ADB #Android #Windows #Linux #OpenSource #MIT #scrcpy #AndroidTV #Debloat #XAPK`
`#opensource #android #adb #scrcpy #devtools #linux #windows #rust`

## Правила использования материалов

- Не менять цифры, названия площадок и ограничения. Если факт изменился — правьте все
  файлы кита одновременно.
- Не добавлять отзывы, рейтинги, «тысячи пользователей» и обещания функций, которых нет
  в релизе.
- Не публиковать тексты от первого лица, если пишет не мейнтейнер: в `habr.md`, `pikabu.md`
  и письмах есть явное раскрытие авторства, его нужно сохранить.
- При публикации ссылки на скачивание вести только на GitHub Releases, на сайт — только
  после того, как он отдаёт 200.
