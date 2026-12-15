<p align="center">
  <img src="assets/icon.png" width="112" alt="ADB Center icon"/>
</p>

<h1 align="center">ADB Center</h1>

<p align="center">
  <b>An Android device manager for Windows and Linux — over ADB, locally.</b><br/>
  Mirror and control the screen, manage apps, install XAPK/APKS/APKM, browse files and photos,
  tweak the device, watch its health and run <code>adb shell</code> commands — in one window.<br/>
  No account, no cloud, no telemetry.
</p>

<p align="center">
  <a href="https://github.com/obemebydlo19-design/adb-center/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/obemebydlo19-design/adb-center?label=release&amp;sort=semver&amp;color=2ea043"/></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-2ea043"/></a>
  <a href="#install"><img alt="Platforms: Windows and Linux" src="https://img.shields.io/badge/platform-Windows%20%7C%20Linux-4c8eda"/></a>
  <a href="https://github.com/obemebydlo19-design/adb-center/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/obemebydlo19-design/adb-center?style=social"/></a>
</p>

<p align="center"><b>English</b> · <a href="README.ru.md">Русский</a></p>

<p align="center">
  <img src="assets/screenshots/devices.png" alt="ADB Center main window: a device connected over Wi-Fi and the screen mirroring button" width="88%"/>
</p>

<p align="center">
  <a href="media/ADB-Center-Trailer-1.6.0.mp4"><img src="media/trailer-poster.jpg" alt="ADB Center trailer — 48 seconds, 1080p, with sound" width="76%"/></a>
</p>
<p align="center"><sub><b>▶ Trailer</b> — 48 seconds, 1080p, with sound (MP4, ~15 MB) · <a href="media/ADB-Center-Trailer-1.6.0.mp4">watch / download</a></sub></p>

## Why ADB Center

ADB gives you a lot of control over an Android device, but it only exists as a command line
and a pile of scattered utilities. ADB Center puts the useful parts into one desktop app:
it discovers devices, pairs them over Wi-Fi (including QR pairing on Android 11+), mirrors the
screen with [scrcpy](https://github.com/Genymobile/scrcpy), manages installed apps, installs
archives with splits, browses files and photos, applies tweaks and shows live device stats.

Everything runs on your own computer. The UI talks to a local backend on `127.0.0.1` only,
protected by a random per-launch token. There is no telemetry, no account, no cloud and no
bundled third-party scripts. adb, scrcpy and Node.js are shipped inside the package, so a
typical install is a single download — not an SDK setup.

The app is small on purpose: a Rust shell (wry/tao + WebView2 on Windows, WebKitGTK on Linux),
a dependency-free Node.js backend and a vanilla HTML/CSS/JS interface — no Electron.

## Features

### Interface
- **Neon Glass Ultra design** (v1.6.0): glass panels and neon gradient buttons, a starfield
  canvas with shooting stars, a cursor spotlight, drifting aurora lights, a perspective grid
  floor and a floating 3D cube; 3D card tilt with a pointer spotlight; an animated 3D
  phone/TV scene on the empty screen; circular gauges in monitoring; 3D view and modal
  transitions, staggered list entrances, button shine, animated gradient headings and a
  subtle launch splash. Pure CSS/JS — no external libraries or fonts.
- **Four accent themes** (Emerald, Electric, Neon, Sunset) — switch from the title bar button
  or the command palette; the choice is remembered.
- **Command palette** `Ctrl+K`: jump to any section or device tab and run quick actions
  (refresh, QR pairing, theme, accent, effects, logs…) from the keyboard with live search.
- **Effects switch**: turn decorative effects off for slow PCs or remote desktops; the app
  also honors `prefers-reduced-motion` and hides heavy visuals on small screens.

### Devices and connection

- **USB and Wi-Fi**: device list, connect by `IP:port`, mDNS discovery, disconnect.
- **Pairing**: by 6-digit code and by **QR code** right inside the app (Android 11+).
  Pairing and connecting are separate steps, exactly like `adb pair` / `adb connect`.
- **Auto-reconnect**: known Wi-Fi devices are remembered and reconnected on launch;
  mDNS aliases are merged into a stable `IP:port` so the port is not lost after a reboot.
- **One-click Wi-Fi ADB** for a device connected over USB — unplug the cable afterwards.
- Works with phones, tablets, **Android TV boxes** (SberBox, Mi Box, NVIDIA Shield and similar),
  emulators and watches — anything that speaks ADB.

### Screen mirror and control

- **scrcpy mirroring** with mouse and keyboard control, bundled on Windows.
- Adjustable **bitrate, resolution cap, FPS**, hardware/software decoding, input mode
  (UHID / SDK / AAO), always-on-top, keep screen awake, mute audio, turn the device screen off.
- Start and stop from the device panel; the mirror window is a separate scrcpy process.

### App manager

- Every package — system and user — with search and filters (all / user / system /
  disabled / enabled).
- Launch and force-stop, **disable and re-enable**, uninstall (including system apps for the
  current user), clear data and cache, **export APK**, app details (version, SDK, APK path,
  permissions, flags), batch operations via checkboxes.
- **v1.6.0: human-readable app names and icons.** ADB Center reads them from the APK with
  `aapt2`, caches them locally and shows a real icon and label instead of a bare package name.
  Search works by both name and package; the cache survives restarts and works offline.
- **v1.6.0: debloat presets.** Curated package lists for common device families
  (Samsung, Xiaomi/Redmi/POCO, Google/Android, Android TV including SberBox, Huawei/Honor,
  media and social apps), split into **safe** and **risky** levels. Risky items are off by
  default, system apps can only be *disabled*, and everything can be re-enabled later.

### Package installer

- **APK, XAPK, APKS, APKM and ZIP** archives.
- Base APK + **splits are filtered for the device's ABI, screen density and languages**, then
  installed in one `install-multiple` call.
- **OBB files** are unpacked to `/sdcard/Android/obb/<package>/` automatically.
- Progress reporting, per-archive detection and a retry with the full APK set if a filtered
  install fails.

### Files, photos and gallery

- **File manager** for `/sdcard`: browse, upload and download files, create folders, rename,
  delete (with confirmation), download whole folders.
- **Gallery**: browse device photos and screenshots from the PC, fullscreen viewer,
  "Download to PC", quick jumps to Camera, Screenshots, Pictures, Downloads and the SD card root.

### Monitoring, tweaks and actions

- **Monitoring** (refreshes every 3 s): battery level, temperature and voltage, RAM, storage,
  CPU load, network and RSSI, uptime, firmware build and security patch level.
- **Tweaks**: display resolution and DPI, refresh rate, screen timeout, animation speed,
  dark theme, Wi-Fi / Bluetooth / airplane mode, reboot to Recovery or Bootloader.
- **Quick actions**: screenshot (saved to a folder and to the clipboard), screen recording
  (up to 3 minutes, MP4), reboot, power off, screen on/off, stay awake, rotate, brightness,
  volume, Home/Back/Recents/media keys, type text on the device, open a URL on the device.
- **System shortcuts**: Android settings, developer options, Wi-Fi settings, notification
  shade, UI hierarchy dump (`uiautomator dump`).

### Terminal, logs and UI

- **ADB terminal**: run arbitrary `adb shell` commands, quick presets, command history.
- **Command log**: every command and response, with copy and clear.
- **Two themes**: dark neon and light; no external fonts, no external scripts.
- Some desktop conveniences: F5 to refresh devices, F1 to show the log, Esc to close a panel,
  ↑ for terminal history.

## Screenshots

<p align="center">
  <img src="assets/screenshots/hero.png" width="88%" alt="ADB Center — Neon Glass Ultra 3D welcome scene with a phone and a TV box"/>
</p>
<p align="center"><sub><b>Neon Glass Ultra</b> — 3D welcome scene, glass panels, live stars and a floating cube</sub></p>

<p align="center">
  <img src="assets/screenshots/palette.png" width="49%" alt="Command palette (Ctrl+K)"/>
  <img src="assets/screenshots/settings-blue.png" width="49%" alt="Electric accent theme in settings"/>
</p>
<p align="center"><sub><b>Command palette</b> — Ctrl+K for any action · <b>Accent themes</b> — Emerald, Electric, Neon, Sunset</sub></p>

<p align="center">
  <img src="assets/screenshots/devices.png" width="49%" alt="Devices screen with a connected phone"/>
  <img src="assets/screenshots/qr.png" width="49%" alt="QR pairing window"/>
</p>
<p align="center"><sub><b>Devices</b> — USB and Wi-Fi in one list · <b>QR pairing</b> — Android 11+</sub></p>

<p align="center">
  <img src="assets/screenshots/apps.png" width="49%" alt="App manager with app names and icons"/>
  <img src="assets/screenshots/drawer.png" width="49%" alt="Device panel with quick actions"/>
</p>
<p align="center"><sub><b>App manager</b> — real names, icons and batch actions · <b>Device panel</b> — quick actions and device info</sub></p>

<p align="center">
  <img src="assets/screenshots/gallery.png" width="49%" alt="Gallery of device photos and screenshots"/>
  <img src="assets/screenshots/image-viewer.png" width="49%" alt="Fullscreen image viewer"/>
</p>
<p align="center"><sub><b>Gallery</b> — photos and screenshots straight from the device · <b>Viewer</b> — fullscreen preview and download</sub></p>

<p align="center">
  <img src="assets/screenshots/monitor.png" width="49%" alt="Device monitoring"/>
  <img src="assets/screenshots/tweaks.png" width="49%" alt="Device tweaks"/>
</p>
<p align="center"><sub><b>Monitoring</b> — battery, RAM, storage, CPU, network · <b>Tweaks</b> — resolution, DPI, animations and more</sub></p>

<p align="center">
  <img src="assets/screenshots/light.png" width="49%" alt="Light theme"/>
  <img src="assets/screenshots/settings.png" width="49%" alt="Settings screen"/>
</p>
<p align="center"><sub><b>Light theme</b> · <b>Settings</b> — tools, mirroring, connection and privacy</sub></p>

## Install

### Windows 10/11 (64-bit)

Two builds with the same features — pick one:

**Portable ZIP — no administrator rights, no installation.**
Download [`ADB-Center-portable-1.6.0.zip`](https://github.com/obemebydlo19-design/adb-center/releases/latest/download/ADB-Center-portable-1.6.0.zip),
unpack it anywhere (for example `C:\Tools\ADB Center`) and run `ADB Center.exe`.
To "uninstall", delete the folder.

**Installer — shortcuts, app menu entry and a proper uninstaller.**
Download [`ADB-Center-Setup-1.6.0.exe`](https://github.com/obemebydlo19-design/adb-center/releases/latest/download/ADB-Center-Setup-1.6.0.exe)
and run it. The installer needs **administrator rights** because it writes to
`C:\Program Files\ADB Center`. It creates Start menu and desktop shortcuts and registers
itself in *Settings → Apps*.

Requirements: Windows 10 or 11, 64-bit, and the **Microsoft Edge WebView2 Runtime**.
WebView2 is included in Windows 11 and in most up-to-date Windows 10 installations; if it is
missing, install it once from
[microsoft.com/microsoft-edge/webview2](https://developer.microsoft.com/en-us/microsoft-edge/webview2/).
The installer is about 35 MB and already contains adb, scrcpy and Node.js.

<p align="center">
  <img src="assets/screenshots/installer-welcome.png" width="30%" alt="Windows installer welcome page"/>
  <img src="assets/screenshots/installer-components.png" width="30%" alt="Windows installer components page"/>
</p>
<p align="center"><sub>Windows installer — welcome page and optional components (desktop shortcut, autostart)</sub></p>

> **SmartScreen note.** The binaries are not code-signed yet, so Windows may show
> *"Windows protected your PC"*. Click **More info → Run anyway**. You can verify what you
> download: the source is in this repository and the app makes no network requests except to
> `127.0.0.1`. See [docs/FAQ.md](docs/FAQ.md) (in Russian) for details.

### Linux (x86_64)

Download [`ADB-Center-linux-x64-1.6.0.tar.gz`](https://github.com/obemebydlo19-design/adb-center/releases/latest/download/ADB-Center-linux-x64-1.6.0.tar.gz).

Run from the unpacked folder (no installation, no root):

```bash
tar xzf ADB-Center-linux-x64-1.6.0.tar.gz
cd linux-app
./adb-center
```

Or install system-wide (requires `sudo`, installs to `/opt/adb-center`, adds an `adb-center`
command and an application menu entry):

```bash
sudo bash install.sh
```

What is inside and what is needed:

- Node.js and `adb` are bundled — nothing to install for the backend.
- The window opens through an installed Chromium-based browser (Chrome, Chromium, Edge,
  Brave, Vivaldi) in `--app` mode; if none is found, the interface opens in the default browser.
- A native WebKitGTK window can be built from `shell-src/` (see `README-LINUX.txt` in the
  archive; needs `build-essential pkg-config libwebkit2gtk-4.1-dev libgtk-3-dev`).
- **Screen mirroring** on Linux needs the system `scrcpy` package:
  `sudo apt install scrcpy` (Debian/Ubuntu), `sudo dnf install scrcpy` (Fedora),
  `sudo pacman -S scrcpy` (Arch).

### From source

Requirements: Rust (stable), Node.js 24 (for packaging only), NSIS 3 (Windows installer),
Python + Pillow (only for regenerating icons/installer graphics).

```powershell
# Windows: shell + portable folder + NSIS installer -> dist/
powershell -ExecutionPolicy Bypass -File build/build-win.ps1

# Linux: tar.gz with node, adb and install scripts -> dist/
powershell -ExecutionPolicy Bypass -File build/build-linux.ps1
```

The Linux archive contains the shell source (`shell-src/`) because the WebKitGTK shell is
built on Linux itself with `shell-src/build-shell.sh`. More details in
[CONTRIBUTING.md](CONTRIBUTING.md).

## Quick start

### USB

1. On the device, enable Developer options (tap *Build number* seven times).
2. Enable **USB debugging**.
3. Connect the cable and accept the **"Allow USB debugging"** prompt on the device.
4. The device appears in the list. If it shows as `unauthorized`, accept the prompt
   (and check *Always allow from this computer*).

### Wi-Fi, Android 11+ (pairing by code)

1. On the device: *Developer options → Wireless debugging → Pair device with pairing code*.
2. In ADB Center open **Pairing**, enter the shown address and the 6-digit code.
3. Then use **Connect by IP** with the address from *Wireless debugging → IP address & port*.
4. The address is remembered; next launch tries to reconnect automatically.

### Wi-Fi, QR pairing (Android 11+)

1. On the device: *Developer options → Wireless debugging → Pair device with QR code*.
2. In ADB Center open **QR pairing** and scan the code with the device.
3. The app waits for the scan and connects automatically.

### Android TV boxes

A TV box usually has no convenient "Allow debugging" dialog on screen. Connect it over USB
once, accept the prompt, then press **Wi-Fi ADB** in the app — the box switches to `IP:5555`
and the cable can be removed.

## Where data is stored

- Windows: `%APPDATA%\ADB Center\` — settings, logs, the WebView2 profile and the app-icon cache.
- Linux: `~/.config/adb-center/`.
- Screenshots and recordings: `Pictures\ADB Center` / `~/Pictures/ADB Center` (configurable).
- Files downloaded from the device: `Downloads\ADB Center` / `~/Downloads/ADB Center`.

If the profile directory is not writable (strict policies or antivirus), the app falls back to
a temporary directory and keeps working.

## Privacy and security

- **No telemetry, no analytics, no accounts, no ads.** The app does not send data to the
  developer or to third parties.
- The backend listens only on `127.0.0.1` and requires a random 192-bit token issued at launch
  for every `/api/*` request (header `X-ADB-Token` or `?token=`); requests without the token
  get `401`. This blocks other local programs and browser tabs.
- WebView2 is launched with background networking disabled.
- The UI and backend have **no npm dependencies** and no external CDNs, fonts or scripts.
  CI enforces the "no external URLs in app code" rule.
- Everything (settings, logs, screenshots, downloads) stays on your computer.

Read [PRIVACY.md](PRIVACY.md) and [SECURITY.md](SECURITY.md). Found a vulnerability?
Report it privately via GitHub Security Advisories — not in a public issue.

## How it compares

ADB Center is an all-in-one tool, so it is natural to compare it with specialised ones.
Short version — [full comparison with a feature matrix and "when to use what"](docs/COMPARISON.md) (Russian):

| | ADB Center | ADB AppControl | scrcpy / QtScrcpy / Escrcpy | Android Studio |
|---|---|---|---|---|
| Purpose | all-in-one device manager | app manager & debloat | low-latency mirroring | Android development |
| Platforms | Windows, Linux | Windows | Windows, Linux, macOS | Windows, Linux, macOS |
| Open source | **MIT** | no | Apache-2.0 | no |
| Mirror + control | yes (scrcpy) | no | yes (core strength) | emulator focus |
| Custom key mapping | no | no | QtScrcpy/Escrcpy: yes | no |
| App manager, names/icons, debloat | yes | yes (app data backup too) | no | no |
| XAPK/APKS/APKM with splits + OBB | yes | APK/APKS install | no | no |
| Files, gallery, monitor, tweaks, terminal | yes | partial (terminal, tools) | no | dev tools instead |
| Telemetry | none | closed source | none | Google's own terms |

Where ADB Center is weaker — honestly:

- **no app data backup/restore** (single apps can be exported as APK, but not their data);
- **no fastboot / firmware flashing** — only a reboot hint into bootloader;
- **Windows and Linux only**, no macOS yet;
- **no custom key mapping** for games in the mirror;
- the UI is **Russian-only for now** (English localization is planned);
- the project is **young and small** — those other tools have years of development,
  thousands of users and battle-tested edge cases.

Where it is stronger: it is one open, MIT-licensed app that does connection + mirroring +
app management + files + tweaks in one place, it works on Linux without a separate Windows
machine or Android Studio, it respects privacy (no telemetry, local-only) and it ships a
QR pairing and XAPK/splits/OBB installer that the mirror-only tools do not have.

## Roadmap

- **v1.6.0 (current)**: human-readable app names and icons, debloat presets, batch APK
  export, portable Windows build, SHA256 checksums, GitHub Pages site, EN/RU documentation.
- **Next (1.5)**: app data backup, fastboot tools, multiple devices in parallel,
  English UI localization, macOS investigation.

Details and "not planned" notes: [docs/ROADMAP.md](docs/ROADMAP.md) (Russian).

## Documents

- [docs/FAQ.md](docs/FAQ.md) — common problems: SmartScreen, WebView2, `unauthorized`, pairing, Linux dependencies
- [docs/ROADMAP.md](docs/ROADMAP.md) — what is planned
- [docs/COMPARISON.md](docs/COMPARISON.md) — detailed comparison with other tools
- [CHANGELOG.md](CHANGELOG.md) — release history
- [PRIVACY.md](PRIVACY.md) · [SECURITY.md](SECURITY.md) · [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)
- [CONTRIBUTING.md](CONTRIBUTING.md) · [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)

## Contributing

Issues and pull requests are welcome. Useful contributions right now: English UI strings,
device testing on different Android vendors, bug reports with the ADB log attached, and
packaging (winget/scoop/choco/AUR). Please read [CONTRIBUTING.md](CONTRIBUTING.md) first —
the project deliberately has no npm dependencies and no network calls from the app.
Before opening a PR, make sure `node --check` passes for changed JS files; CI also runs a
privacy guard that rejects external URLs in the app code.

The issue templates will guide you through the information needed for a good bug report
(device model, Android version, connection type and the contents of the ADB log).

## License

**MIT** — see [LICENSE](LICENSE). Bundled third-party components keep their own licenses:

- Node.js — MIT;
- Android SDK Platform-Tools / adb — Apache-2.0 (Google LLC);
- scrcpy — Apache-2.0 (Genymobile);
- aapt2 (Android Asset Packaging Tool) — Apache-2.0 (Google LLC);
- WebView2 — system runtime from Microsoft, not part of the package.

Full texts are in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) and next to the binaries
inside the package.

## Trademarks

This is an **unofficial** project, not affiliated with or endorsed by Google, SberDevices /
Sberbank, Microsoft or Genymobile. Android is a trademark of Google LLC; SberBox is a
trademark of Sberbank; Windows and Microsoft Edge are trademarks of Microsoft Corporation.
Brand names are mentioned only to describe compatibility.

The software is provided "as is", without warranty of any kind. Use it on your own devices
only — actions like uninstalling apps, clearing data or deleting files are irreversible.

---

<p align="center">
  <b>If ADB Center is useful to you, please give the repository a star — it helps other people find it.</b><br/>
  <a href="https://github.com/obemebydlo19-design/adb-center/stargazers">⭐ Star on GitHub</a>
  · <a href="https://github.com/obemebydlo19-design/adb-center/issues">Report an issue</a>
  · <a href="https://github.com/obemebydlo19-design/adb-center/releases/latest">Download the latest release</a>
</p>
