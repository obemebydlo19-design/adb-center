'use strict';

/* ============================================================
   ADB Center — мост между интерфейсом и локальным сервером.
   Одинаково работает в настольной оболочке (WebView2) и в браузере.
   ============================================================ */

(function () {
  const params = new URLSearchParams(location.search);
  const shell = params.get('shell') === '1' || !!window.__ADB_SHELL__;
  const API_TOKEN = params.get('token') || '';
  window.__ADB_SHELL__ = shell;

  const handlers = { log: [], toast: [], install: [], mirrorExit: [], serverReady: [], windowState: [] };
  function on(name, fn) {
    if (!handlers[name]) handlers[name] = [];
    handlers[name].push(fn);
    return () => {
      const i = handlers[name].indexOf(fn);
      if (i >= 0) handlers[name].splice(i, 1);
    };
  }
  function emit(name, payload) {
    (handlers[name] || []).forEach((fn) => { try { fn(payload); } catch (e) { console.error(e); } });
  }

  let events = null;
  function connectEvents() {
    try {
      events = new EventSource('/api/events?token=' + encodeURIComponent(API_TOKEN));
      events.addEventListener('log', (e) => emit('log', JSON.parse(e.data)));
      events.addEventListener('toast', (e) => emit('toast', JSON.parse(e.data)));
      events.addEventListener('install', (e) => emit('install', JSON.parse(e.data)));
      events.addEventListener('mirror-exit', (e) => emit('mirrorExit', JSON.parse(e.data)));
      events.addEventListener('server-ready', (e) => emit('serverReady', JSON.parse(e.data)));
      events.onerror = () => { /* EventSource переподключается сам */ };
    } catch (e) {
      console.error('SSE недоступен', e);
    }
  }
  connectEvents();

  // Пинг: сервер завершается, если интерфейс давно закрыт
  setInterval(() => { fetch('/api/ping', { cache: 'no-store', headers: { 'X-ADB-Token': API_TOKEN } }).catch(() => {}); }, 20000);

  async function request(pathname, opts) {
    try {
      const res = await fetch(pathname, Object.assign({}, opts || {}, {
        headers: Object.assign({}, (opts && opts.headers) || {}, { 'X-ADB-Token': API_TOKEN }),
      }));
      const text = await res.text();
      try { return JSON.parse(text); }
      catch (_) { return { ok: false, message: 'Некорректный ответ сервера (' + res.status + '): ' + text.slice(0, 120) }; }
    } catch (e) {
      return { ok: false, message: 'Нет связи с локальным сервером: ' + e.message };
    }
  }
  const get = (p) => request(p);
  const post = (p, body) => request(p, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
  });

  function qs(obj) {
    const sp = new URLSearchParams();
    Object.keys(obj || {}).forEach((k) => {
      if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') sp.set(k, obj[k]);
    });
    const s = sp.toString();
    return s ? '?' + s : '';
  }

  // ── Управление окном (только в настольной оболочке) ──
  function shellPost(type, payload) {
    if (!shell) return;
    try {
      const msg = Object.assign({ type }, payload || {});
      if (window.ipc && typeof window.ipc.postMessage === 'function') window.ipc.postMessage(JSON.stringify(msg));
    } catch (e) { console.warn('ipc', e); }
  }

  async function upload(file) {
    try {
      const res = await fetch('/api/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Filename': encodeURIComponent(file.name || 'file.bin'),
          'X-ADB-Token': API_TOKEN,
        },
        body: file,
      });
      return await res.json();
    } catch (e) {
      return { ok: false, message: 'Не удалось передать файл серверу: ' + e.message };
    }
  }

  const api = {
    shell,
    isShell: shell,

    // Информация и настройки
    appInfo: async () => {
      const info = await get('/api/info');
      info.isShell = shell;
      info.shell = shell;
      return info;
    },
    getSettings: () => get('/api/settings'),
    setSettings: (patch) => post('/api/settings', patch),
    checkTools: () => get('/api/tools/check'),
    toolsHint: () => get('/api/tools/hint'),

    // ADB
    listDevices: () => get('/api/devices'),
    restartServer: () => post('/api/adb/restart'),
    connect: (hostPort) => post('/api/adb/connect', { hostPort }),
    pair: (hostPort, code) => post('/api/adb/pair', { hostPort, code }),
    disconnect: (target) => post('/api/adb/disconnect', { target }),
    mdns: () => get('/api/adb/mdns'),

    // Устройство
    deviceInfo: (serial, force) => get('/api/device/info' + qs({ serial, force: force ? 1 : 0 })),
    shellCmd: (serial, command, timeout) => post('/api/device/shell', { serial, command, timeout }),
    packages: (serial, thirdPartyOnly) => get('/api/device/packages' + qs({ serial, all: thirdPartyOnly === false ? 1 : 0 })),
    screenshot: (serial) => post('/api/device/screenshot', { serial }),
    recordStart: (serial, opts) => post('/api/device/record/start', Object.assign({ serial }, opts || {})),
    recordStop: (serial) => post('/api/device/record/stop', { serial }),
    installApk: (serial, file) => post('/api/device/install', { serial, path: file }),
    uninstall: (serial, pkg) => post('/api/device/uninstall', { serial, pkg }),
    files: (serial, dir) => get('/api/device/files' + qs({ serial, dir })),
    push: (serial, files, remoteDir) => post('/api/device/push', { serial, files, remoteDir }),
    pull: (serial, remote, local) => post('/api/device/pull', { serial, remote, local }),
    action: (serial, action, payload) => post('/api/device/action', { serial, action, payload }),

    // Менеджер приложений
    apps: (serial) => get('/api/device/apps' + qs({ serial })),
    appDetails: (serial, pkg) => get('/api/device/app' + qs({ serial, pkg })),
    appAction: (serial, packages, action) => post('/api/device/app-action', { serial, packages, action }),
    appMeta: (serial, pkg) => get('/api/device/app-meta' + qs({ serial, pkg })),
    // Иконка отдаётся тем же бинарным способом, что и файлы галереи: <img src> с токеном.
    appIconUrl: (serial, pkg, bust) => '/api/device/app-icon' + qs({ serial, pkg, v: bust || '', token: API_TOKEN }),
    appExport: (serial, packages) => post('/api/device/app-export', { serial, packages }),
    debloat: (serial) => get('/api/device/debloat' + qs({ serial })),
    stats: (serial) => get('/api/device/stats' + qs({ serial })),
    tweak: (serial, key, value) => post('/api/device/tweak', { serial, key, value }),
    fileOp: (serial, op, pathToFile, target) => post('/api/device/file-op', { serial, op, path: pathToFile, target }),
    fileUrl: (serial, pathToFile, download) => '/api/device/file' + qs({ serial, path: pathToFile, download: download ? 1 : 0, token: API_TOKEN }),

    // QR-сопряжение
    qrStart: () => post('/api/adb/qr/start'),
    qrStatus: () => get('/api/adb/qr/status'),
    qrStop: () => post('/api/adb/qr/stop'),

    // Зеркало
    mirrorStart: (serial, opts) => post('/api/device/mirror/start', { serial, opts }),
    mirrorStop: (serial) => post('/api/device/mirror/stop', { serial }),
    mirrorList: () => get('/api/device/mirror/list'),

    // Файлы и системное
    upload,
    openPath: (p) => post('/api/open-path', { path: p }),
    showItem: (p) => post('/api/open-path', { path: p }),
    copyText: async (text) => {
      try {
        await navigator.clipboard.writeText(String(text || ''));
        return { ok: true };
      } catch (_) {
        const ta = document.createElement('textarea');
        ta.value = String(text || '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        let ok = false;
        try { ok = document.execCommand('copy'); } catch (e) {}
        ta.remove();
        return { ok };
      }
    },

    // Окно
    windowAction: (action) => {
      shellPost('window', { action });
      return Promise.resolve({ ok: true });
    },
    minimize: () => { shellPost('window', { action: 'minimize' }); return Promise.resolve(); },
    maximizeToggle: () => { shellPost('window', { action: 'maximize' }); return Promise.resolve(); },
    close: () => { shellPost('window', { action: 'close' }); return Promise.resolve(); },
    isMaximized: () => Promise.resolve(false),

    // События
    onLog: (fn) => on('log', fn),
    onToast: (fn) => on('toast', fn),
    onMirrorExit: (fn) => on('mirrorExit', fn),
    onInstallProgress: (fn) => on('install', fn),
    onWindowState: (fn) => on('windowState', fn),
    onServerReady: (fn) => on('serverReady', fn),
  };

  // Совместимость: старый код мог вызывать api.shell(...)
  window.__adbApi = api.shellCmd;

  window.api = api;
})();
