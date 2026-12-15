/* ==========================================================================
   ADB Center — website behaviour
   • RU/EN switch without reload (localStorage "adbc-lang")
   • install tabs, screenshot lightbox, mobile menu, scroll reveal
   • graceful fallback when assets/demo.gif is not shipped yet
   No external requests, no dependencies, no trackers.
   ========================================================================== */
(function () {
  'use strict';

  var LANG_KEY = 'adbc-lang';
  var EN = {
    "a11y.skip": "Skip to content",
    "nav.aria": "Main navigation",
    "nav.features": "Features",
    "nav.demo": "Demo",
    "nav.trailer": "Trailer",
    "nav.screens": "Screenshots",
    "nav.privacy": "Privacy",
    "nav.compare": "Comparison",
    "nav.install": "Install",
    "nav.faq": "FAQ",
    "lang.aria": "Site language",
    "nav.menuBtn": "Navigation menu",
    "btn.github": "GitHub",
    "btn.download": "Download",
    "hero.badge": "Open source · MIT · Windows and Linux",
    "hero.whatsnew": "What's new in 1.6.0",
    "hero.titleSub": "manage Android devices from your computer",
    "hero.lead": "USB, Wi-Fi and QR pairing, scrcpy screen mirroring, an app manager, XAPK with OBB installation, files, gallery, monitoring, tweaks and a terminal — in one app. No cloud, no accounts, no telemetry.",
    "btn.win": "Download for Windows",
    "btn.portable": "Portable ZIP",
    "btn.linux": "Download for Linux",
    "btn.demo": "Watch the trailer",
    "hero.sizes": "Setup .exe ≈35 MB · portable .zip · Linux .tar.gz ≈47 MB — all in the latest release",
    "hero.note": "Free, no sign-up. ADB and scrcpy are bundled — nothing else to install.",
    "facts.aria": "App at a glance",
    "facts.mit": "MIT license",
    "facts.telemetry": "Zero telemetry",
    "facts.os": "Windows + Linux",
    "facts.size": "≈35 MB",
    "facts.local": "Fully local",
    "hero.shotAlt": "ADB Center — 3D welcome scene with a phone and a TV box",
    "features.eyebrow": "Features",
    "features.title": "Everything for your device — in one window",
    "features.lead": "Eleven tools that usually take a dozen utilities and a command line. They work over plain ADB — no root.",
    "new.title": "New in 1.6.0",
    "new.0": "Neon Glass Ultra: glass panels, 4 accent themes, Ctrl+K command palette, starfield and a 3D scene",
    "new.1": "Human-readable app names and icons instead of bare package names",
    "new.2": "safe/risky debloat presets for popular firmware",
    "new.3": "Batch APK export via checkboxes",
    "new.4": "Portable Windows build — no installation",
    "feat.connect.title": "USB, Wi-Fi and QR pairing",
    "feat.connect.desc": "Cable, IP:port, mDNS discovery and Android 11+ pairing by code or QR right in the app. Known Wi-Fi addresses reconnect on their own.",
    "feat.mirror.title": "scrcpy screen mirroring",
    "feat.mirror.desc": "Your phone, tablet or TV box screen in a PC window with mouse and keyboard control: bitrate, FPS, size, \"always on top\".",
    "feat.apps.title": "App manager",
    "feat.apps.desc": "Icons and human-readable package names, search and filters, launch and stop, disable and enable, clear data and batch APK export via checkboxes.",
    "feat.debloat.title": "Debloat presets",
    "feat.debloat.desc": "Ready-made sets for safely disabling system apps — ads, analytics, extra services. safe and risky levels, list preview and rollback.",
    "feat.xapk.title": "XAPK, APKS, APKM and OBB",
    "feat.xapk.desc": "Install archives with splits matched to your device's ABI, density and languages. OBB files are unpacked into the right folder on the device automatically.",
    "feat.files.title": "File manager",
    "feat.files.desc": "Browse <code>/sdcard</code>, upload and download, create folders, rename and delete files right from the app window.",
    "feat.gallery.title": "Device gallery",
    "feat.gallery.desc": "Your phone's photos and screenshots on the PC: full-screen view, download and quick jumps to Camera, Screenshots and Downloads.",
    "feat.monitor.title": "Monitoring",
    "feat.monitor.desc": "Battery, RAM, storage, CPU load, network and RSSI, uptime, firmware and security patch — refreshed every 3 seconds.",
    "feat.tweaks.title": "Device tweaks",
    "feat.tweaks.desc": "Resolution and DPI, refresh rate, screen timeout, animations, dark theme, Wi-Fi/Bluetooth/airplane mode, reboot into Recovery and Bootloader.",
    "feat.terminal.title": "Terminal and log",
    "feat.terminal.desc": "Any <code>adb shell</code> command, quick presets and history. Every command and reply goes to the log with copy support.",
    "feat.portable.title": "Portable version",
    "feat.portable.desc": "Windows build in a ZIP: unpack it anywhere and run — no admin rights, no installation, no registry entries. Uninstalling means deleting the folder.",
    "demo.eyebrow": "Demo",
    "trailer.eyebrow": "Trailer",
    "trailer.title": "48 seconds about the app",
    "trailer.lead": "A 48-second trailer with sound: features, design and privacy at a glance.",
    "demo.title": "From connecting to mirroring",
    "demo.lead": "Wi-Fi pairing and starting the mirror take less than a minute — no command line needed.",
    "demo.gifAlt": "ADB Center demo: connecting over Wi-Fi and starting screen mirroring",
    "demo.caption": "UI recording: connecting a device and starting the mirror.",
    "demo.fallbackCaption": "The demo GIF is on its way — for now here is the main screen of the app.",
    "demo.moreShots": "More screenshots",
    "demo.releases": "All releases",
    "screens.eyebrow": "Screenshots",
    "screens.title": "Dark neon — and light",
    "screens.lead": "An interface without clutter: everything in its place. Click a screenshot to look closer.",
    "screens.alt.devices": "ADB Center device list",
    "screens.cap.devices": "Devices",
    "screens.alt.apps": "App manager with real names and icons",
    "screens.cap.apps": "App manager",
    "screens.alt.drawer": "Connected device panel with quick actions",
    "screens.cap.drawer": "Device panel",
    "screens.alt.qr": "QR pairing window",
    "screens.cap.qr": "QR pairing",
    "screens.alt.settings": "ADB Center settings: theme, tools, mirror, connection",
    "screens.cap.settings": "Settings",
    "screens.alt.monitor": "Monitoring: battery, RAM, storage, CPU and network",
    "screens.cap.monitor": "Monitoring",
    "screens.alt.tweaks": "Device tweaks: resolution, DPI, animations",
    "screens.cap.tweaks": "Tweaks",
    "screens.alt.gallery": "Gallery of device photos and screenshots on the computer",
    "screens.cap.gallery": "Gallery",
    "screens.alt.light": "ADB Center light theme",
    "screens.cap.light": "Light theme",
    "screens.alt.viewer": "Viewing a device image on the computer",
    "screens.cap.viewer": "Image viewer",
    "connect.eyebrow": "Quick start",
    "connect.title": "Connect in 30 seconds",
    "connect.lead": "Enable debugging on the device once — ADB Center does the rest.",
    "connect.step1.title": "Enable debugging",
    "connect.step1.desc": "On the device: \"Developer options\" (tap \"Build number\" 7 times) → \"USB debugging\". Android 11+ also offers \"Wireless debugging\".",
    "connect.step2.title": "Connect the device",
    "connect.step2.desc": "A USB cable and an on-screen confirmation — or pairing by code/QR and connecting to IP:port over Wi-Fi.",
    "connect.step3.title": "Done",
    "connect.step3.desc": "The device is in the list: mirror, apps, files, tweaks. The Wi-Fi address is saved and reconnects automatically.",
    "connect.tip": "No cable? On Android 11+ open \"Wireless debugging\" and scan the QR code — the connection happens without a wire.",
    "privacy.eyebrow": "Privacy",
    "privacy.title": "Not a byte leaves your machine",
    "privacy.lead": "ADB Center is a local tool. It has no accounts, no cloud, no ad SDKs and no analytics — all network traffic stays between your PC and your device.",
    "privacy.b1.title": "127.0.0.1 only",
    "privacy.b1.desc": "The local server listens on loopback and requires a random token — other programs and browser tabs can't reach the API.",
    "privacy.b2.title": "No accounts, no cloud",
    "privacy.b2.desc": "No sign-up, no sync, no project servers. The app works without internet.",
    "privacy.b3.title": "Zero telemetry",
    "privacy.b3.desc": "No analytics, no crash reports, no \"update checks\". No data is sent anywhere.",
    "privacy.b4.title": "Your data stays yours",
    "privacy.b4.desc": "Settings, logs, screenshots and downloads are stored only on your computer. They are removed together with the app.",
    "privacy.b5.title": "Open code",
    "privacy.b5.desc": "MIT: you can inspect any line, build the app yourself and check that there are no external endpoints.",
    "privacy.doc.privacy": "Privacy policy",
    "privacy.doc.security": "Security model",
    "privacy.diagram.title": "How the connections work",
    "privacy.diagram.aria": "Connection diagram",
    "privacy.diagram.ui": "UI · WebView2",
    "privacy.diagram.server": "Local server · 127.0.0.1 + token",
    "privacy.diagram.adbLabel": "adb / scrcpy",
    "privacy.diagram.device": "Your device (USB or Wi-Fi)",
    "privacy.diagram.note": "Nothing goes out. Only your PC and your device.",
    "privacy.proof.title": "Check it yourself",
    "privacy.proof.text": "The source has no external endpoints: search for <code>http://</code>, <code>https://</code> and <code>fetch(</code> in <code>ui/</code>, <code>server.js</code> and <code>src/</code> — you will find nothing but <code>127.0.0.1</code>.",
    "privacy.note": "WebView2 is a Microsoft Edge system component; its own telemetry settings are governed by Windows policies and are not controlled by the app. The UI content (local HTML/CSS/JS) makes no outbound requests.",
    "compare.eyebrow": "Comparison",
    "compare.title": "Honest — against the alternatives",
    "compare.lead": "Every tool has its strong side. ADB Center is \"everything at once\" in one window, not a replacement for focused specialists.",
    "compare.tableAria": "Comparison table",
    "compare.col.feature": "Criterion",
    "compare.col.adb": "ADB Center",
    "compare.row.gui": "GUI for Windows and Linux",
    "value.yes": "Yes",
    "value.winOnly": "Windows only",
    "value.no": "No",
    "value.ide": "IDE",
    "compare.row.apps": "App manager: icons, names, enable/disable, APK export",
    "value.partial": "Partial",
    "compare.row.debloat": "Debloat presets",
    "value.pro": "Pro version only",
    "compare.row.mirror": "Screen mirroring with control",
    "value.viaScrcpy": "scrcpy inside",
    "value.etalon": "The reference",
    "compare.row.pair": "QR / Wi-Fi pairing Android 11+",
    "value.viaSdk": "Via SDK",
    "compare.row.xapk": "XAPK / APKS / APKM with splits and OBB",
    "compare.row.license": "Open source",
    "value.mit": "MIT",
    "value.apache": "Apache-2.0",
    "value.gpl": "GPL-3.0",
    "compare.row.price": "Price",
    "value.freeOss": "Free, MIT",
    "value.freemium": "Free + Pro",
    "value.free": "Free",
    "compare.ours.title": "Where ADB Center is stronger",
    "compare.ours.1": "One program for Windows and Linux instead of a set of utilities.",
    "compare.ours.2": "App manager, mirror, XAPK with OBB and tweaks — without the terminal.",
    "compare.ours.3": "Transparency: MIT, a local server and verifiable privacy.",
    "compare.theirs.title": "Where the alternatives are stronger",
    "compare.theirs.1": "ADB AppControl — the most mature app manager for Windows.",
    "compare.theirs.2": "scrcpy — the reference for mirroring quality and performance (CLI).",
    "compare.theirs.3": "QtScrcpy and Escrcpy — lightweight GUIs focused on mirroring.",
    "compare.theirs.4": "Android Studio — deep debugging: Logcat, profiler, Device Explorer.",
    "compare.foot": "Data is current as of December 2026. Products evolve, so check their websites. Mentions are informational, not advertising.",
    "install.eyebrow": "Install",
    "install.title": "Two minutes and you are set",
    "install.lead": "An installer or a portable ZIP for Windows — and an archive with <code>install.sh</code> for Linux. ADB, scrcpy and Node.js are bundled, nothing else to install.",
    "install.tabsAria": "Installation instructions",
    "install.tab.windows": "Windows",
    "install.tab.linux": "Linux",
    "install.win.s1.title": "Download the installer",
    "install.win.s1.desc": "The <code>ADB-Center-Setup-1.6.0.exe</code> file (≈35 MB) — from the latest release page.",
    "install.win.s2.title": "Run and install",
    "install.win.s2.desc": "Administrator rights are required: the app goes to <code>Program Files</code>, shortcuts go to the Start menu and desktop.",
    "install.win.s3.title": "Connect the device",
    "install.win.s3.desc": "Enable USB debugging, confirm the prompt on the device — and it appears in the list.",
    "install.win.meta": "Windows 10/11 x64 · ≈35 MB",
    "install.win.download": "Download for Windows",
    "install.checksums": "Checksums are in the release",
    "install.win.req1": "Windows 10/11 x64",
    "install.win.req2": "WebView2 Runtime — already present on Windows 10/11",
    "install.win.req3": "adb and scrcpy — bundled",
    "install.portable.meta": "Windows 10/11 x64 · no installation",
    "install.portable.title": "Portable ZIP version",
    "install.portable.desc": "Unpack the archive into any folder (for example <code>C:\\Tools\\ADB Center</code>) and run <code>ADB Center.exe</code>. No admin rights and no installation, with the same features as the installer.",
    "install.portable.download": "Download portable ZIP",
    "install.portable.req1": "No admin rights, no installation",
    "install.portable.req2": "Same feature set as the installer",
    "install.portable.req3": "Uninstalling means deleting the folder",
    "install.shots.title": "Windows installer: welcome and components",
    "install.shot.welcomeAlt": "Windows installer welcome page",
    "install.shot.welcome": "Welcome",
    "install.shot.componentsAlt": "Windows installer component selection",
    "install.shot.components": "Components",
    "install.smartscreen.title": "SmartScreen may warn you — that is expected",
    "install.smartscreen.text": "The installer is not signed with a commercial Windows certificate (EV code-signing certificates are expensive for open source). Click \"More info\" → \"Run anyway\" and compare the file's SHA-256 with the value published in the release.",
    "install.smartscreen.webview": "If WebView2 is missing, install it from Microsoft: <a href=\"https://developer.microsoft.com/microsoft-edge/webview2/\" target=\"_blank\" rel=\"noopener noreferrer\">developer.microsoft.com/microsoft-edge/webview2</a>.",
    "install.linux.s1.title": "Download the archive",
    "install.linux.s1.desc": "The <code>ADB-Center-linux-x64-1.6.0.tar.gz</code> file (≈47 MB) from the latest release page.",
    "install.linux.s2.title": "Unpack and install",
    "install.linux.s2.note": "sudo is required to install into /opt/adb-center. Without root you can run <code>./adb-center</code> straight from the unpacked folder.",
    "install.linux.s3.title": "Install scrcpy for mirroring",
    "install.linux.s3.desc": "adb and Node.js are inside the archive; scrcpy for mirroring comes from your distribution's repository:",
    "install.linux.meta": "Linux x64 · ≈47 MB",
    "install.linux.download": "Download for Linux",
    "install.linux.readme": "README-LINUX and building from source",
    "install.linux.req1": "Linux x64 (glibc, WebKitGTK)",
    "install.linux.req2": "Installs to /opt/adb-center",
    "install.linux.req3": "Uninstall: uninstall.sh",
    "faq.eyebrow": "FAQ",
    "faq.title": "Frequently asked questions",
    "faq.lead": "Did not find an answer — ask in the repository Issues.",
    "faq.q1": "Is it safe?",
    "faq.a1": "Yes, as far as an open-source tool can be. The app runs locally, the server listens only on 127.0.0.1 and requires a random token, nothing is sent out. Sources are available for review. Keep in mind: ADB debugging grants broad access to the device — enable it only on your own devices.",
    "faq.q2": "Why does Windows SmartScreen warn about the installer?",
    "faq.a2": "The installer is not signed with a commercial code-signing certificate — a notable expense for an open project. That is why SmartScreen shows \"Unknown publisher\". Compare the SHA-256 of the downloaded file with the value published in the release, and start it via \"More info\" → \"Run anyway\". Reputation grows over time and the warning may disappear.",
    "faq.q3": "Do I need root on Android?",
    "faq.a3": "No. Everything works over plain ADB with debugging enabled. Some operations with system apps depend on the firmware and Android version — the app shows the result and errors in the log.",
    "faq.q4": "Do I have to install ADB and scrcpy separately?",
    "faq.a4": "On Windows — no: adb, scrcpy and Node.js are bundled in the installer. On Linux adb and Node.js are in the archive, while scrcpy for mirroring comes from your distribution's packages (apt/dnf/pacman) — that makes updates easier.",
    "faq.q5": "Does it work with macOS and iPhone?",
    "faq.a5": "No: ADB is an Android tool, so iPhone is not supported. macOS is not among the target platforms yet (Windows and Linux).",
    "faq.q6": "Why is the installer ≈35 MB?",
    "faq.a6": "It bundles Node.js, Android platform-tools (adb) and scrcpy. The shell does not carry Chromium: it uses the system WebView2 (Windows) or WebKitGTK (Linux), which keeps the app compact and fast.",
    "faq.q7": "Is the project really free?",
    "faq.a7": "Yes. MIT license, no Pro version, accounts, ads or subscriptions. You can freely use, fork and build it yourself — the only MIT condition is keeping the copyright notice.",
    "faq.q8": "How do I fully remove the app and its data?",
    "faq.a8": "Windows: uninstall via \"Settings → Apps\" or the installer — it offers to remove settings. Linux: <code>sudo bash /opt/adb-center/uninstall.sh</code>. Manually: delete <code>%APPDATA%\\ADB Center</code> or <code>~/.config/adb-center</code>, plus the screenshots and downloads folders.",
    "faq.q9": "How is the portable version different from the installer?",
    "faq.a9": "Features are identical. The installer puts the app into <code>Program Files</code>, creates Start menu and desktop shortcuts and registers in \"Settings → Apps\" — that needs admin rights. The portable ZIP just unpacks into any folder and runs without installation or admin; to \"uninstall\", delete the folder.",
    "cta.title": "Try it right now",
    "cta.lead": "Download it, connect a device and see that managing Android from a PC works without the cloud and subscriptions.",
    "cta.win": "Windows",
    "cta.portable": "Portable ZIP",
    "cta.linux": "Linux",
    "footer.tagline": "An open Android device manager over ADB for Windows and Linux. Everything local — no accounts, no telemetry.",
    "footer.noanalytics": "This site uses no analytics, trackers or external fonts.",
    "footer.col.productAria": "Product",
    "footer.col.product": "Product",
    "footer.col.projectAria": "Project",
    "footer.col.project": "Project",
    "footer.releases": "Releases",
    "footer.changelog": "Changelog",
    "footer.col.docsAria": "Documents",
    "footer.col.docs": "Documents",
    "footer.privacy": "Privacy",
    "footer.security": "Security",
    "footer.license": "MIT License",
    "footer.third": "Third-party components",
    "footer.copyright": "© 2026 ADB Center · MIT",
    "footer.disclaimer": "Unofficial project. Not affiliated with Google, Microsoft, Genymobile, Sberbank or the developers of the alternatives. Android is a trademark of Google LLC; SberBox is a trademark of Sberbank; Windows and Microsoft Edge are trademarks of Microsoft. The software is provided \"as is\", without warranty.",
    "lightbox.close": "Close",
    "lightbox.prev": "Previous screenshot",
    "lightbox.next": "Next screenshot"
  };

  var DEMO_FALLBACK_RU = "Демо-GIF появится позже — пока главный экран приложения.";
  var DEMO_FALLBACK_EN = EN['demo.fallbackCaption'];

  var TITLE_RU = document.title;
  var metaDesc = document.querySelector('meta[name="description"]');
  var metaOgTitle = document.querySelector('meta[property="og:title"]');
  var metaOgDesc = document.querySelector('meta[property="og:description"]');
  var metaTwTitle = document.querySelector('meta[name="twitter:title"]');
  var metaTwDesc = document.querySelector('meta[name="twitter:description"]');
  var OG_LOCALE = document.querySelector('meta[property="og:locale"]');

  var TITLE_EN = 'ADB Center — Android device manager over ADB for Windows and Linux';
  var DESC_EN = 'Open-source (MIT) Android device manager over ADB: USB, Wi-Fi and QR pairing, scrcpy mirroring, app manager with icons and names, debloat presets, batch APK export, XAPK/APKS/APKM with OBB, files, gallery, monitoring, tweaks and terminal. Windows (installer or portable ZIP) and Linux. Fully local — no telemetry, no accounts.';
  var TW_TITLE_EN = 'ADB Center — Android device manager over ADB';
  var TW_DESC_EN = 'USB, Wi-Fi and QR pairing, scrcpy mirroring, app manager with icons, debloat presets, batch APK export, XAPK with OBB, files, tweaks and terminal. Windows (installer or portable ZIP) and Linux. MIT, zero telemetry.';

  /* Collected nodes: [{el, kind, key, ruHtml|ruAttr}] */
  var nodes = [];
  var currentLang = 'ru';

  function collect() {
    var all = document.querySelectorAll('[data-i18n], [data-i18n-html], [data-i18n-aria], [data-i18n-alt]');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      var k;
      if ((k = el.getAttribute('data-i18n'))) {
        nodes.push({ el: el, kind: 'html', key: k, ru: el.innerHTML });
        continue;
      }
      if ((k = el.getAttribute('data-i18n-html'))) {
        nodes.push({ el: el, kind: 'html', key: k, ru: el.innerHTML });
        continue;
      }
      if ((k = el.getAttribute('data-i18n-aria'))) {
        nodes.push({ el: el, kind: 'attr', attr: 'aria-label', key: k, ru: el.getAttribute('aria-label') || '' });
        continue;
      }
      if ((k = el.getAttribute('data-i18n-alt'))) {
        nodes.push({ el: el, kind: 'attr', attr: 'alt', key: k, ru: el.getAttribute('alt') || '' });
      }
    }
  }

  function updateDemoCaption(lang) {
    var gif = document.getElementById('demoGif');
    var cap = document.getElementById('demoCaption');
    if (!cap) return;
    if (gif && gif.getAttribute('data-fallback') === '1') {
      cap.textContent = lang === 'en' ? DEMO_FALLBACK_EN : DEMO_FALLBACK_RU;
    } else {
      cap.textContent = lang === 'en' ? EN['demo.caption'] : cap.getAttribute('data-ru') || cap.textContent;
    }
  }

  function setMeta(lang) {
    var en = lang === 'en';
    document.documentElement.lang = lang;
    document.documentElement.classList.toggle('lang-en', en);
    document.title = en ? TITLE_EN : TITLE_RU;
    if (metaDesc) metaDesc.setAttribute('content', en ? DESC_EN : (metaDesc.getAttribute('data-ru') || metaDesc.content));
    if (metaOgTitle) metaOgTitle.setAttribute('content', en ? TITLE_EN : (metaOgTitle.getAttribute('data-ru') || metaOgTitle.content));
    if (metaOgDesc) metaOgDesc.setAttribute('content', en ? DESC_EN : (metaOgDesc.getAttribute('data-ru') || metaOgDesc.content));
    if (metaTwTitle) metaTwTitle.setAttribute('content', en ? TW_TITLE_EN : (metaTwTitle.getAttribute('data-ru') || metaTwTitle.content));
    if (metaTwDesc) metaTwDesc.setAttribute('content', en ? TW_DESC_EN : (metaTwDesc.getAttribute('data-ru') || metaTwDesc.content));
    if (OG_LOCALE) OG_LOCALE.setAttribute('content', en ? 'en_US' : 'ru_RU');
  }

  function applyLang(lang) {
    currentLang = lang;
    var en = lang === 'en';
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n.kind === 'html') {
        var value = en ? EN[n.key] : n.ru;
        if (value == null) value = en ? n.ru : n.ru;
        n.el.innerHTML = value;
      } else {
        var av = en ? EN[n.key] : n.ru;
        if (av == null) av = n.ru;
        n.el.setAttribute(n.attr, av);
      }
    }
    setMeta(lang);
    updateDemoCaption(lang);

    var buttons = document.querySelectorAll('.lang-btn');
    for (var b = 0; b < buttons.length; b++) {
      var isCurrent = buttons[b].getAttribute('data-lang') === lang;
      buttons[b].setAttribute('aria-pressed', isCurrent ? 'true' : 'false');
    }
    try { localStorage.setItem(LANG_KEY, lang); } catch (e) {}
    var lb = document.getElementById('lightbox');
    if (lb && lb.open) renderLightbox();
  }

  function savedLang() {
    try {
      var v = localStorage.getItem(LANG_KEY);
      if (v === 'en' || v === 'ru') return v;
    } catch (e) {}
    return document.documentElement.lang === 'en' ? 'en' : 'ru';
  }

  /* ── Mobile menu ─────────────────────────────────────────────────────── */
  function initMenu() {
    var header = document.querySelector('.site-header');
    var btn = document.getElementById('menuBtn');
    var nav = document.getElementById('siteNav');
    if (!header || !btn) return;

    function setOpen(open) {
      header.classList.toggle('nav-open', open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    btn.addEventListener('click', function () {
      setOpen(!header.classList.contains('nav-open'));
    });
    if (nav) {
      nav.addEventListener('click', function (e) {
        if (e.target.closest('a')) setOpen(false);
      });
    }
    document.addEventListener('click', function (e) {
      if (!header.classList.contains('nav-open')) return;
      if (!e.target.closest('.site-header')) setOpen(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') setOpen(false);
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 960) setOpen(false);
    });
  }

  /* ── Install tabs ────────────────────────────────────────────────────── */
  function initTabs() {
    var tabs = Array.prototype.slice.call(document.querySelectorAll('[role="tab"]'));
    if (!tabs.length) return;

    function select(tab) {
      tabs.forEach(function (t) {
        var selected = t === tab;
        t.setAttribute('aria-selected', selected ? 'true' : 'false');
        t.setAttribute('tabindex', selected ? '0' : '-1');
        var panel = document.getElementById(t.getAttribute('aria-controls'));
        if (panel) panel.hidden = !selected;
      });
      tab.focus();
    }

    tabs.forEach(function (tab, idx) {
      tab.addEventListener('click', function () { select(tab); });
      tab.addEventListener('keydown', function (e) {
        var next = null;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = tabs[(idx + 1) % tabs.length];
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = tabs[(idx - 1 + tabs.length) % tabs.length];
        else if (e.key === 'Home') next = tabs[0];
        else if (e.key === 'End') next = tabs[tabs.length - 1];
        if (next) { e.preventDefault(); select(next); }
      });
    });
  }

  /* ── Lightbox ────────────────────────────────────────────────────────── */
  var shots = [];
  var shotIndex = 0;

  function captionFor(btn) {
    var fig = btn.closest('figure');
    var cap = fig ? fig.querySelector('figcaption') : null;
    var text = cap ? cap.textContent.trim() : '';
    return text || btn.getAttribute('data-caption') || '';
  }

  function renderLightbox() {
    var img = document.getElementById('lightboxImg');
    var cap = document.getElementById('lightboxCaption');
    var count = document.getElementById('lightboxCount');
    if (!img || !shots.length) return;
    var btn = shots[shotIndex];
    var src = btn.querySelector('img');
    img.src = src ? src.currentSrc || src.src : '';
    img.alt = src ? src.alt || '' : '';
    if (cap) cap.textContent = captionFor(btn);
    if (count) count.textContent = (shotIndex + 1) + ' / ' + shots.length;
  }

  function initLightbox() {
    var dialog = document.getElementById('lightbox');
    if (!dialog) return;
    shots = Array.prototype.slice.call(document.querySelectorAll('.shot-btn[data-lightbox]'));
    if (!shots.length) return;

    var closeBtn = document.getElementById('lbClose');
    var prevBtn = document.getElementById('lbPrev');
    var nextBtn = document.getElementById('lbNext');

    function open(idx) {
      shotIndex = (idx + shots.length) % shots.length;
      renderLightbox();
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
      document.documentElement.classList.add('lb-open');
    }
    function close() {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
      document.documentElement.classList.remove('lb-open');
    }
    function step(delta) {
      shotIndex = (shotIndex + delta + shots.length) % shots.length;
      renderLightbox();
    }

    shots.forEach(function (btn, idx) {
      btn.addEventListener('click', function (e) { e.preventDefault(); open(idx); });
    });
    if (closeBtn) closeBtn.addEventListener('click', close);
    if (prevBtn) prevBtn.addEventListener('click', function () { step(-1); });
    if (nextBtn) nextBtn.addEventListener('click', function () { step(1); });
    dialog.addEventListener('click', function (e) {
      if (e.target === dialog) close();
    });
    dialog.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    });
    dialog.addEventListener('close', function () {
      document.documentElement.classList.remove('lb-open');
    });
  }

  /* ── Scroll reveal ───────────────────────────────────────────────────── */
  function initReveal() {
    var items = document.querySelectorAll('[data-reveal]');
    if (!items.length) return;
    if (!('IntersectionObserver' in window)) {
      for (var i = 0; i < items.length; i++) items[i].classList.add('is-visible');
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          io.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    for (var j = 0; j < items.length; j++) io.observe(items[j]);
  }

  /* ── Demo GIF graceful fallback ──────────────────────────────────────── */
  function initDemo() {
    var gif = document.getElementById('demoGif');
    if (!gif) return;
    // Preserve the RU caption of the normal (non-fallback) state before i18n stores it.
    var cap = document.getElementById('demoCaption');
    if (cap && !cap.getAttribute('data-ru')) cap.setAttribute('data-ru', cap.textContent);
    if (cap && !cap.getAttribute('data-i18n')) cap.setAttribute('data-i18n', 'demo.caption');

    gif.addEventListener('error', function () {
      if (window.__demoFallback) window.__demoFallback(gif);
      updateDemoCaption(currentLang);
    });
    if (gif.getAttribute('data-fallback') === '1') updateDemoCaption(currentLang);
  }

  /* ── Language switch ─────────────────────────────────────────────────── */
  function initLangSwitch() {
    var buttons = document.querySelectorAll('.lang-btn');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].addEventListener('click', function () {
        applyLang(this.getAttribute('data-lang') === 'en' ? 'en' : 'ru');
      });
    }
  }

  function init() {
    document.documentElement.classList.add('js-ready');
    collect();
    // Capture original meta values for RU restoration.
    if (metaDesc && !metaDesc.getAttribute('data-ru')) metaDesc.setAttribute('data-ru', metaDesc.content);
    if (metaOgTitle && !metaOgTitle.getAttribute('data-ru')) metaOgTitle.setAttribute('data-ru', metaOgTitle.content);
    if (metaOgDesc && !metaOgDesc.getAttribute('data-ru')) metaOgDesc.setAttribute('data-ru', metaOgDesc.content);
    if (metaTwTitle && !metaTwTitle.getAttribute('data-ru')) metaTwTitle.setAttribute('data-ru', metaTwTitle.content);
    if (metaTwDesc && !metaTwDesc.getAttribute('data-ru')) metaTwDesc.setAttribute('data-ru', metaTwDesc.content);

    initDemo();
    initMenu();
    initTabs();
    initLightbox();
    initReveal();
    initLangSwitch();

    var lang = savedLang();
    // RU content is already in the DOM: only run a translation pass when needed,
    // but still sync ARIA/meta state on first load.
    applyLang(lang);

    // Expose a tiny API (also used by automated verification).
    window.ADBC = {
      getLang: function () { return currentLang; },
      setLang: function (l) { applyLang(l === 'en' ? 'en' : 'ru'); }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
