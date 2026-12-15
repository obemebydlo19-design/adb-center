'use strict';

/**
 * ADB Center — локальный бэкенд.
 * Работает и как часть настольной оболочки (WebView2), и как самостоятельный сервер:
 *   node server.js [--port 0] [--print-port]
 * Слушает только 127.0.0.1. Никаких внешних зависимостей.
 */

const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { Adb, run } = require('./src/adb');
const { AppMeta } = require('./src/appmeta');
const installer = require('./src/xapk');

const APP_DIR = __dirname;
const IS_WIN = process.platform === 'win32';
const IS_LINUX = process.platform === 'linux';
const VERSION = (() => {
  try { return JSON.parse(fs.readFileSync(path.join(APP_DIR, 'package.json'), 'utf8')).version || '1.0.0'; }
  catch (_) { return '1.0.0'; }
})();

const args = process.argv.slice(2);
function argValue(name, def) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
}
const WANT_PORT = Number(argValue('--port', '0')) || 0;
const PRINT_PORT = args.includes('--print-port');

const appName = 'ADB Center';
// Локальный токен: доступ к API возможен только из окна приложения.
// Защищает от обращений других локальных программ/вкладок браузера на 127.0.0.1.
const API_TOKEN = crypto.randomBytes(24).toString('hex');

function dataDir() {
  if (IS_WIN) return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), appName);
  return path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'adb-center');
}

function ensureDirWritable(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, '.write-test');
    fs.writeFileSync(probe, 'ok');
    fs.unlinkSync(probe);
    return true;
  } catch (_) { return false; }
}

// Основной каталог — профиль пользователя; если он недоступен для записи
// (ограничения политик/антивируса), откатываемся на временный каталог.
let DATA_DIR = dataDir();
if (!ensureDirWritable(DATA_DIR)) {
  DATA_DIR = path.join(os.tmpdir(), 'ADB Center');
  ensureDirWritable(DATA_DIR);
}
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const PORT_FILE = path.join(DATA_DIR, 'port.txt');
const TOKEN_FILE = path.join(DATA_DIR, 'token.txt');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

const DEFAULT_SETTINGS = {
  theme: 'dark',
  adbPath: '',
  scrcpyPath: '',
  refreshMs: 2500,
  screenshotDir: '',
  autoReconnect: true,
  knownDevices: [],
  logsOpen: false,
  mirror: {
    maxSize: 1280, bitrate: 8, fps: 30, noAudio: true, alwaysOnTop: false,
    stayAwake: true, keyboard: 'uhid', mouse: 'uhid', turnScreenOff: false, hwdec: 'auto',
  },
  shellHistory: [],
};

function deepMerge(base, patch) {
  if (patch === null || patch === undefined) return base;
  if (Array.isArray(patch)) return patch.slice();
  if (typeof patch !== 'object') return patch;
  const out = Array.isArray(base) ? base.slice() : Object.assign({}, base);
  for (const k of Object.keys(patch)) {
    out[k] = deepMerge(base && typeof base[k] === 'object' && base[k] !== null ? base[k] : {}, patch[k]);
  }
  return out;
}

let settings = null;
function loadSettings() {
  if (settings) return settings;
  try {
    settings = deepMerge(DEFAULT_SETTINGS, JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')));
  } catch (_) {
    settings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  }
  return settings;
}

let saveTimer = null;
function saveSettingsSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveSettingsNow, 250);
}
function saveSettingsNow() {
  const json = JSON.stringify(settings, null, 2);
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(SETTINGS_FILE, json, 'utf8');
  } catch (e) {
    try {
      const alt = path.join(os.tmpdir(), 'ADB Center');
      fs.mkdirSync(alt, { recursive: true });
      fs.writeFileSync(path.join(alt, 'settings.json'), json, 'utf8');
    } catch (_) { log({ level: 'warn', text: 'Не удалось сохранить настройки: ' + e.message }); }
  }
}

function toolsDir() {
  return path.join(APP_DIR, 'tools');
}

function screenshotDir() {
  const custom = settings.screenshotDir && String(settings.screenshotDir).trim();
  if (custom && ensureDirWritable(custom)) return custom;
  const base = IS_WIN
    ? path.join(os.homedir(), 'Pictures', 'ADB Center')
    : path.join(process.env.XDG_PICTURES_DIR || path.join(os.homedir(), 'Pictures'), 'ADB Center');
  if (ensureDirWritable(base)) return base;
  const fallback = path.join(DATA_DIR, 'screenshots');
  ensureDirWritable(fallback);
  return fallback;
}

function downloadsDir() {
  const base = IS_WIN
    ? path.join(process.env.USERPROFILE || os.homedir(), 'Downloads')
    : path.join(os.homedir(), 'Downloads');
  return path.join(base, 'ADB Center');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function timestampName(prefix, ext) {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return prefix + '_' + d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '_' +
    p(d.getHours()) + '-' + p(d.getMinutes()) + '-' + p(d.getSeconds()) + '.' + ext;
}

// ─── События SSE ───
const clients = new Set();
const logBuffer = [];
const LOG_LIMIT = 800;

function sseSend(event, payload) {
  const chunk = 'event: ' + event + '\ndata: ' + JSON.stringify(payload) + '\n\n';
  for (const res of clients) {
    try { res.write(chunk); } catch (_) {}
  }
}

function log(entry) {
  const item = { t: Date.now(), level: entry.level || 'info', text: String(entry.text || '') };
  logBuffer.push(item);
  if (logBuffer.length > LOG_LIMIT) logBuffer.splice(0, logBuffer.length - LOG_LIMIT);
  sseSend('log', item);
}

function toast(kind, text, sub) {
  sseSend('toast', { kind, text, sub: sub || '' });
}

// ─── ADB ───
const adb = new Adb({ toolsDir: toolsDir(), settings: () => loadSettings(), log });

// ─── Метаданные приложений: человеческие названия и иконки ───
// Кэш лежит в <dataDir>/appmeta, иконки отдаются отдельным бинарным эндпоинтом.
const appMeta = new AppMeta({ dataDir: DATA_DIR, adb, rootDir: APP_DIR, log });

/** Имя, безопасное для файловой системы (модель устройства, пакет, APK). */
function safePathPart(value, fallback) {
  const s = String(value || '')
    .replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return s || fallback || 'app';
}

/** Дата в формате ГГГГ-ММ-ДД (для папки экспорта). */
function dateStamp(now) {
  const d = now || new Date();
  const p = (n) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

/**
 * Экспорт установочных APK (base + splits) в «Загрузки/ADB Center/APK/<модель>-<дата>/<пакет>/».
 * @returns {Promise<{ok:boolean, dir:string, items:Array<{pkg:string, files:string[], error:string}>, message?:string}>}
 */
async function exportApkPackages(serial, packages) {
  const list = Array.from(new Set((packages || [])
    .filter((p) => typeof p === 'string' && p.trim())
    .map((p) => p.trim())));
  if (!serial) return { ok: false, dir: '', items: [], message: 'Не выбрано устройство' };
  if (!list.length) return { ok: false, dir: '', items: [], message: 'Не выбраны приложения' };

  let model = '';
  try {
    const r = await adb.shell(serial, 'getprop ro.product.model', { timeout: 15000 });
    model = String((r && r.stdout) || '').trim();
  } catch (_) {}
  if (!model) model = String(serial).split(':')[0];

  const dir = path.join(downloadsDir(), 'APK', safePathPart(model, 'device') + '-' + dateStamp());
  if (!ensureDirWritable(dir)) {
    return { ok: false, dir: '', items: [], message: 'Не удалось создать папку для экспорта: ' + dir };
  }

  const items = [];
  for (const pkg of list) {
    const item = { pkg, files: [], error: '' };
    try {
      const res = await adb.shell(serial, 'pm path ' + pkg, { timeout: 25000 });
      const apks = String((res && res.stdout) || '')
        .split(/\r?\n/)
        .map((l) => l.trim().replace(/^package:/, ''))
        .filter(Boolean);
      if (!apks.length) {
        item.error = 'APK не найден на устройстве';
      } else {
        const destDir = path.join(dir, safePathPart(pkg, 'app'));
        fs.mkdirSync(destDir, { recursive: true });
        for (const apk of apks) {
          const name = safePathPart(path.basename(apk), 'base.apk');
          const dest = path.join(destDir, name);
          const pull = await adb.pull(serial, apk, dest);
          if (pull.ok && fs.existsSync(dest)) item.files.push(dest);
          else item.error = pull.message || ('Не удалось скачать ' + name);
        }
      }
    } catch (e) {
      item.error = String((e && e.message) || e);
    }
    items.push(item);
  }
  const ok = items.length > 0 && items.every((i) => i.files.length > 0);
  return { ok, dir, items };
}

// ─── Debloat: пресеты отключаемых пакетов ───
// src/debloat.js пишется отдельно; пока файла нет — отвечаем пустым списком.
function debloatModuleFile() {
  return path.join(APP_DIR, 'src', 'debloat.js');
}

function normalizeDebloatEntry(raw, installedMap) {
  const pkg = typeof raw === 'string'
    ? raw
    : String((raw && (raw.pkg || raw.package)) || '');
  if (!pkg) return null;
  const known = installedMap.get(pkg) || null;
  const action = raw && raw.action === 'uninstall' ? 'uninstall' : 'disable';
  return {
    pkg,
    title: String((raw && (raw.title || raw.name)) || (known && known.label) || pkg),
    action,
    risky: !!(raw && raw.risky === true),
    installed: !!known,
  };
}

function normalizeDebloatPreset(raw, installedMap) {
  if (!raw || typeof raw !== 'object') return null;
  const refs = Array.isArray(raw.packages)
    ? raw.packages
    : Array.isArray(raw.apps) ? raw.apps
      : Array.isArray(raw.installed) ? raw.installed : [];
  let packages = refs.map((r) => normalizeDebloatEntry(r, installedMap)).filter(Boolean);
  if (!packages.length) return null;
  // Модуль мог уже посчитать installed — уважаем это, но проверяем по факту.
  const installed = packages
    .filter((p) => p.installed)
    .map((p) => ({ pkg: p.pkg, title: p.title, action: p.action, risky: p.risky }));
  const level = raw.level === 'risky' ? 'risky' : 'safe';
  return {
    id: String(raw.id || raw.slug || ('preset-' + packages[0].pkg)).slice(0, 80),
    title: String(raw.title || raw.name || raw.id || 'Пресет').slice(0, 120),
    description: String(raw.description || raw.desc || '').slice(0, 2000),
    level,
    packages: packages.map((p) => ({
      pkg: p.pkg, title: p.title, action: p.action, risky: p.risky, installed: p.installed,
    })),
    installed,
    installedCount: installed.length,
    totalCount: packages.length,
  };
}

async function loadDebloatPresets(serial, apps) {
  let mod;
  try {
    mod = require(debloatModuleFile());
  } catch (e) {
    if (e && e.code === 'MODULE_NOT_FOUND') return [];
    throw e;
  }
  if (!mod) return [];
  const installedMap = new Map((apps || []).map((a) => [a.pkg, a]));
  const ctx = { serial, adb, apps: apps || [], installed: apps || [] };
  let raw = null;

  const accept = (v) => {
    if (!v) return null;
    if (Array.isArray(v)) return v;
    if (Array.isArray(v.presets)) return v.presets;
    if (Array.isArray(v.list)) return v.list;
    return null;
  };

  if (typeof mod.getPresets === 'function') {
    const fn = mod.getPresets;
    const attempts = [];
    if (fn.length >= 2) attempts.push(() => fn(serial, adb));
    if (fn.length >= 1) attempts.push(() => fn(apps || []), () => fn(ctx));
    else attempts.push(() => fn(ctx), () => fn());
    for (const attempt of attempts) {
      try {
        const got = accept(await attempt());
        if (got) { raw = got; break; }
      } catch (_) { /* пробуем следующую сигнатуру */ }
    }
  } else if (typeof mod.buildPresets === 'function') {
    for (const attempt of [() => mod.buildPresets(apps || []), () => mod.buildPresets(ctx), () => mod.buildPresets()]) {
      try {
        const got = accept(await attempt());
        if (got) { raw = got; break; }
      } catch (_) {}
    }
  }
  if (!raw) {
    raw = accept(mod.PRESETS) || accept(mod.presets) || accept(mod.DEBLOAT_PRESETS) ||
      accept(mod.presetList) || accept(mod) || [];
  }
  return raw.map((p) => normalizeDebloatPreset(p, installedMap)).filter(Boolean);
}

const mirrors = new Map();
const recorders = new Map();

// ── QR-сопряжение (adb pair --qr) ──
let qrSession = null;

function stripAnsiText(s) {
  return String(s || '').replace(/\x1b\[[0-9;]*m/g, '');
}

/**
 * Превращает ANSI-арт QR-кода из `adb pair --qr` в матрицу модулей.
 * adb печатает 1 символ = 1 модуль по ширине и 2 модуля по высоте (полублоки ▀▄█).
 * Возвращает { size, rows: ['0101…', …] } или null, пока кода ещё нет.
 */
function parseQrMatrix(text) {
  const plain = stripAnsiText(text);
  const lines = plain.split(/\r?\n/).filter((l) => l.length >= 20 && /^[█▀▄ ]+$/.test(l));
  if (!lines.length) return null;
  const w = lines[0].length;
  const size = w - 8; // 4 модуля тишины с каждой стороны
  if (size < 21 || size > 177) return null;
  const needLines = Math.ceil((size + 8) / 2);
  if (lines.length < needLines) return null;
  const mapWhite = { '█': [1, 1], '▀': [1, 0], '▄': [0, 1], ' ': [0, 0] };
  const rows = [];
  for (const line of lines.slice(0, needLines)) {
    const top = [];
    const bottom = [];
    for (const ch of line) {
      const pair = mapWhite[ch] || [0, 0];
      top.push(1 - pair[0]);
      bottom.push(1 - pair[1]);
    }
    rows.push(top, bottom);
  }
  const m = rows.slice(4, 4 + size).map((r) => r.slice(4, 4 + size).join(''));
  const finderOk = (ox, oy) => {
    for (let y = 0; y < 7; y++) {
      for (let x = 0; x < 7; x++) {
        const edge = y === 0 || y === 6 || x === 0 || x === 6;
        const center = y >= 2 && y <= 4 && x >= 2 && x <= 4;
        const expected = edge || center ? '1' : '0';
        if (!m[oy + y] || m[oy + y][ox + x] !== expected) return false;
      }
    }
    return true;
  };
  if (!finderOk(0, 0) || !finderOk(size - 7, 0) || !finderOk(0, size - 7)) return null;
  return { size, rows: m };
}

function stopQrSession() {
  if (!qrSession) return;
  qrSession.stopped = true;
  try { qrSession.child.kill(); } catch (_) {}
  qrSession = null;
}

async function qrAfterPaired(session) {
  try {
    await sleep(1200);
    const res = await adb.mdnsServices();
    for (const item of res.connect || []) {
      const c = await adb.connect(item.hostPort);
      if (c.ok) {
        rememberDevice(item.hostPort);
        log({ level: 'ok', text: 'Подключено после QR-сопряжения: ' + item.hostPort });
      }
    }
    sseSend('qr-paired', { address: session.paired || '' });
  } catch (e) {
    log({ level: 'warn', text: 'QR: ' + e.message });
  }
}

function startQrSession() {
  stopQrSession();
  const session = {
    child: null, out: '', state: 'starting', message: 'Готовлю QR-код…',
    matrix: null, size: 0, paired: null, error: '', stopped: false, startedAt: Date.now(),
  };
  try {
    session.child = spawn(adb.adbPath, ['pair', '--qr'], {
      windowsHide: true,
      env: Object.assign({}, process.env),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (e) {
    session.state = 'error';
    session.error = e.message;
    qrSession = session;
    return session;
  }
  const onData = (d) => {
    session.out += d.toString('utf8');
    if (!session.matrix) {
      const parsed = parseQrMatrix(session.out);
      if (parsed) {
        session.matrix = parsed.rows;
        session.size = parsed.size;
        session.state = 'waiting';
        session.message = 'Наведите камеру телефона на QR-код';
      }
    }
  };
  session.child.stdout.on('data', onData);
  session.child.stderr.on('data', onData);
  session.child.on('error', (e) => { session.state = 'error'; session.error = e.message; });
  session.child.on('close', (code) => {
    if (session.stopped) return;
    const text = stripAnsiText(session.out);
    const ok = text.match(/Successfully paired to ([^\s]+)/i);
    if (ok) {
      session.state = 'paired';
      session.paired = ok[1];
      session.message = 'Сопряжено: ' + ok[1];
    } else if (code === 0) {
      session.state = 'paired';
      session.message = 'Сопряжение выполнено';
    } else {
      session.state = 'error';
      session.error = text.split('\n').map((l) => l.trim()).filter(Boolean).slice(-2).join(' ')
        || ('adb завершился с кодом ' + code);
      session.message = 'Не удалось: ' + session.error;
    }
    log({ level: session.state === 'paired' ? 'ok' : 'err', text: 'QR-сопряжение: ' + (session.paired || session.message) });
    if (session.state === 'paired') qrAfterPaired(session);
  });
  qrSession = session;
  return session;
}

let lastAliasFix = 0;

function rememberDevice(hostPort) {
  if (!hostPort) return;
  const list = settings.knownDevices || [];
  const clean = String(hostPort).trim();
  if (!list.includes(clean)) list.unshift(clean);
  settings.knownDevices = list.slice(0, 12);
  saveSettingsSoon();
}

function startMirror(serial, opts = {}) {
  if (!serial) return { ok: false, message: 'Не выбрано устройство' };
  if (mirrors.has(serial)) return { ok: true, message: 'Зеркало уже запущено', already: true };
  if (!adb.scrcpyAvailable) {
    return { ok: false, message: 'scrcpy не найден. Windows: переустановите приложение. Linux: sudo apt install scrcpy' };
  }
  const m = Object.assign({}, settings.mirror, opts || {});
  const argv = ['--serial', serial, '--window-title', 'ADB Center — ' + serial];
  if (m.maxSize) argv.push('--max-size=' + m.maxSize);
  if (m.bitrate) argv.push('--video-bit-rate=' + m.bitrate + 'M');
  if (m.fps) argv.push('--max-fps=' + m.fps);
  if (m.noAudio) argv.push('--no-audio');
  if (m.alwaysOnTop) argv.push('--always-on-top');
  if (m.stayAwake) argv.push('--stay-awake');
  if (m.turnScreenOff) argv.push('--turn-screen-off');
  if (m.keyboard) argv.push('--keyboard=' + m.keyboard);
  if (m.mouse) argv.push('--mouse=' + m.mouse);
  if (m.hwdec) argv.push('--hwdec=' + m.hwdec);

  const env = Object.assign({}, process.env);
  if (adb.adbAvailable) env.ADB = adb.adbPath;

  const child = spawn(adb.scrcpyPath, argv, {
    cwd: adb.scrcpyWorkDir(), env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: false, detached: false,
  });
  mirrors.set(serial, { child, startedAt: Date.now() });
  let errText = '';
  child.stdout.on('data', (d) => log({ level: 'info', text: '[scrcpy] ' + String(d).trim() }));
  child.stderr.on('data', (d) => { const t = String(d).trim(); if (t) { errText += t + '\n'; log({ level: 'info', text: '[scrcpy] ' + t }); } });
  child.on('error', (e) => {
    mirrors.delete(serial);
    log({ level: 'err', text: 'scrcpy: ' + e.message });
    sseSend('mirror-exit', { serial, message: 'Не удалось запустить scrcpy: ' + e.message });
  });
  child.on('close', (code) => {
    if (mirrors.delete(serial)) {
      log({ level: 'info', text: 'Зеркало закрыто (код ' + code + ')' });
      sseSend('mirror-exit', { serial, code, message: code === 0 ? '' : 'Зеркало закрыто. ' + errText.split('\n').filter(Boolean).slice(-2).join(' ') });
    }
  });
  log({ level: 'ok', text: 'Зеркало запущено: ' + serial });
  return { ok: true, message: 'Окно зеркала открывается…' };
}

function stopMirror(serial) {
  const rec = mirrors.get(serial);
  if (!rec) return { ok: false, message: 'Зеркало не запущено' };
  try { rec.child.kill(); } catch (_) {}
  mirrors.delete(serial);
  return { ok: true, message: 'Зеркало остановлено' };
}

async function runDeviceAction(serial, action, payload = {}) {
  const sh = async (cmd, timeout) => adb.shell(serial, cmd, timeout ? { timeout } : {});
  switch (action) {
    case 'reboot': {
      const res = await adb.reboot(serial, payload.mode || '');
      if (res.ok) adb.invalidateInfo(serial);
      return res;
    }
    case 'poweroff': {
      const r = await sh('reboot -p');
      return { ok: r.ok, message: 'Устройство выключается' };
    }
    case 'screen-off': return { ok: (await sh('input keyevent 223')).ok, message: 'Экран выключен' };
    case 'screen-on': return { ok: (await sh('input keyevent 224')).ok, message: 'Экран включён' };
    case 'stayon': return { ok: (await sh('svc power stayon true')).ok, message: 'Экран не будет гаснуть' };
    case 'lock': return { ok: (await sh('input keyevent 26')).ok, message: 'Устройство заблокировано' };
    case 'home': return { ok: (await sh('input keyevent 3')).ok, message: 'Домой' };
    case 'back': return { ok: (await sh('input keyevent 4')).ok, message: 'Назад' };
    case 'recents': return { ok: (await sh('input keyevent 187')).ok, message: 'Недавние' };
    case 'notifications': return { ok: (await sh('cmd statusbar expand-notifications')).ok, message: 'Шторка уведомлений' };
    case 'open-settings': return { ok: (await sh('am start -a android.settings.SETTINGS')).ok, message: 'Открыты настройки' };
    case 'open-dev-settings': return { ok: (await sh('am start -a android.settings.APPLICATION_DEVELOPMENT_SETTINGS')).ok, message: 'Настройки для разработчиков' };
    case 'open-wifi-settings': return { ok: (await sh('am start -a android.settings.WIFI_SETTINGS')).ok, message: 'Настройки Wi-Fi' };
    case 'volume-up': return { ok: (await sh('input keyevent 24')).ok, message: 'Громкость +' };
    case 'volume-down': return { ok: (await sh('input keyevent 25')).ok, message: 'Громкость −' };
    case 'volume-mute': return { ok: (await sh('input keyevent 164')).ok, message: 'Без звука' };
    case 'media-playpause': return { ok: (await sh('input keyevent 85')).ok, message: 'Пауза/плей' };
    case 'wifi-adb': {
      const ip = payload.ip || (await adb.wifiIp(serial));
      if (!ip) return { ok: false, message: 'Не удалось определить IP устройства (нет Wi-Fi?).' };
      await sh('setprop service.adb.tcp.port 5555; stop adbd; start adbd', 20000);
      await new Promise((r) => setTimeout(r, 1300));
      const conn = await adb.connect(ip + ':5555');
      if (conn.ok) rememberDevice(ip + ':5555');
      return { ok: conn.ok, message: conn.ok ? 'Wi-Fi отладка включена: ' + ip + ':5555 (можно отключить USB)' : conn.message, ip };
    }
    case 'rotate': {
      const deg = payload.degrees === undefined ? 0 : Number(payload.degrees) % 4;
      await sh('settings put system accelerometer_rotation 0');
      const r = await sh('settings put system user_rotation ' + deg);
      return { ok: r.ok, message: 'Ориентация: ' + deg * 90 + '°' };
    }
    case 'auto-rotate-on': return { ok: (await sh('settings put system accelerometer_rotation 1')).ok, message: 'Автоповорот включён' };
    case 'auto-rotate-off': return { ok: (await sh('settings put system accelerometer_rotation 0')).ok, message: 'Автоповорот выключен' };
    case 'open-url': {
      const url = String(payload.url || '').replace(/"/g, '%22');
      if (!url) return { ok: false, message: 'Укажите ссылку' };
      return { ok: (await sh('am start -a android.intent.action.VIEW -d "' + url + '"')).ok, message: 'Открываю ссылку на устройстве' };
    }
    case 'open-app': {
      const pkg = payload.pkg;
      if (!pkg) return { ok: false, message: 'Не указано приложение' };
      const r = await sh('monkey -p ' + pkg + ' -c android.intent.category.LAUNCHER 1');
      const ok = !/No activities found|monkey aborted/i.test(r.stdout || '');
      return { ok, message: ok ? 'Запущено: ' + pkg : 'Приложение не найдено или не имеет лаунчера' };
    }
    case 'kill-app': {
      const pkg = payload.pkg;
      if (!pkg) return { ok: false, message: 'Не указано приложение' };
      return { ok: (await sh('am force-stop ' + pkg)).ok, message: 'Остановлено: ' + pkg };
    }
    case 'input-text': return await adb.inputText(serial, payload.text || '');
    case 'brightness': {
      const lvl = Math.max(0, Math.min(255, Number(payload.level) || 0));
      return { ok: (await sh('settings put system screen_brightness ' + lvl)).ok, message: 'Яркость: ' + lvl };
    }
    case 'dump-ui': {
      const res = await sh('uiautomator dump /sdcard/window_dump.xml && cat /sdcard/window_dump.xml');
      return { ok: res.ok, message: res.ok ? 'Иерархия интерфейса получена' : res.message, output: res.stdout };
    }
    case 'wake': return { ok: (await sh('input keyevent 224')).ok, message: 'Устройство разбужено' };
    default: return { ok: false, message: 'Неизвестное действие: ' + action };
  }
}

// ─── HTTP ───
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj === undefined ? null : obj);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (d) => {
      size += d.length;
      if (size > (limit || 2 * 1024 * 1024)) { reject(new Error('Слишком большой запрос')); req.destroy(); return; }
      chunks.push(d);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req) {
  const buf = await readBody(req, 4 * 1024 * 1024);
  if (!buf.length) return {};
  try { return JSON.parse(buf.toString('utf8')); } catch (_) { return {}; }
}

function serveStatic(res, relPath) {
  const safe = relPath.replace(/\\/g, '/').replace(/\.\./g, '');
  let file;
  if (safe === '' || safe === '/' || safe === 'index.html') file = path.join(APP_DIR, 'ui', 'index.html');
  else if (safe.startsWith('assets/')) file = path.join(APP_DIR, safe);
  else file = path.join(APP_DIR, 'ui', safe);
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Не найдено'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

function serveDirListing(res, dir) {
  fs.readdir(dir, { withFileTypes: true }, (err, list) => {
    if (err) { sendJson(res, 404, { ok: false, message: 'Папка не найдена' }); return; }
    sendJson(res, 200, {
      ok: true, path: dir,
      entries: list.map((d) => ({
        name: d.name,
        type: d.isDirectory() ? 'dir' : 'file',
        size: d.isFile() ? (fs.statSync(path.join(dir, d.name)).size || 0) : 0,
        date: '',
      })),
    });
  });
}

async function handleApi(req, res, url) {
  const p = url.pathname;
  const m = req.method;
  const q = url.searchParams;

  // ── Служебное ──
  if (p === '/api/ping') { touchPing(); return sendJson(res, 200, { ok: true, pid: process.pid, version: VERSION }); }
  if (p === '/api/info' && m === 'GET') {
    return sendJson(res, 200, {
      name: 'ADB Center',
      version: VERSION,
      platform: process.platform,
      arch: process.arch,
      isShell: false,
      userData: DATA_DIR,
      toolsDir: toolsDir(),
      adbPath: adb.adbPath,
      scrcpyPath: adb.scrcpyPath,
      adbAvailable: adb.adbAvailable,
      scrcpyAvailable: adb.scrcpyAvailable,
      screenshotDir: screenshotDir(),
      logs: logBuffer.slice(-200),
      settings: loadSettings(),
      theme: loadSettings().theme,
      node: process.versions.node,
    });
  }
  if (p === '/api/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 2000\n\n');
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }
  if (p === '/api/settings') {
    if (m === 'GET') return sendJson(res, 200, loadSettings());
    if (m === 'POST') {
      const patch = await readJson(req);
      settings = deepMerge(loadSettings(), patch || {});
      saveSettingsSoon();
      return sendJson(res, 200, settings);
    }
  }
  if (p === '/api/tools/check') {
    const v = await adb.version();
    let scrcpy = { ok: adb.scrcpyAvailable, path: adb.scrcpyPath, version: '' };
    try {
      const r = await run(adb.scrcpyPath, ['--version'], { timeout: 10000 });
      if (r.code === 0) {
        const mm = (r.stdout || r.stderr).match(/scrcpy\s+([\d.]+)/i);
        scrcpy.version = mm ? mm[1] : (r.stdout || r.stderr).split('\n')[0].trim();
        scrcpy.ok = true;
      }
    } catch (_) {}
    return sendJson(res, 200, { adb: v, scrcpy });
  }
  if (p === '/api/tools/hint') {
    if (IS_WIN) return sendJson(res, 200, { text: 'Windows: adb и scrcpy уже входят в состав приложения.' });
    return sendJson(res, 200, {
      text: 'Установите инструменты: sudo apt install adb scrcpy (Debian/Ubuntu) или скачайте platform-tools и scrcpy с github.com. Затем укажите пути в настройках, если их нет в PATH.',
      cmd: 'sudo apt install -y adb scrcpy',
    });
  }

  // ── ADB ──
  if (p === '/api/devices' && m === 'GET') {
    if (!adb.adbAvailable) return sendJson(res, 200, { ok: false, devices: [], message: 'adb не найден. Проверьте настройки инструментов.' });
    await adb.ensureServer();
    let devices = await adb.devices();
    // ALIAS_FIX: mDNS-алиасы (adb-...._adb-tls-connect._tcp) — то же устройство.
    // Раз в 10 секунд пробуем подключиться по найденным сервисам, чтобы получить IP:порт.
    const hasAlias = devices.some((d) => /_adb-tls-connect\._tcp$/.test(d.serial));
    if (hasAlias && Date.now() - lastAliasFix > 10000) {
      lastAliasFix = Date.now();
      try {
        const services = await adb.mdnsServices();
        for (const item of services.connect || []) await adb.connect(item.hostPort);
        if ((services.connect || []).length) devices = await adb.devices();
      } catch (_) {}
    }
    return sendJson(res, 200, { ok: true, devices });
  }
  if (p === '/api/adb/restart' && m === 'POST') {
    const ok = await adb.restartServer();
    adb.invalidateInfo();
    return sendJson(res, 200, { ok, message: ok ? 'ADB-сервер перезапущен' : 'Не удалось перезапустить ADB-сервер' });
  }
  if (p === '/api/adb/connect' && m === 'POST') {
    const body = await readJson(req);
    const r = await adb.connect(body.hostPort);
    if (r.ok) { rememberDevice(body.hostPort); adb.invalidateInfo(); }
    return sendJson(res, 200, r);
  }
  if (p === '/api/adb/pair' && m === 'POST') {
    const body = await readJson(req);
    const r = await adb.pair(body.hostPort, body.code);
    log({ level: r.ok ? 'ok' : 'err', text: 'Сопряжение ' + body.hostPort + ': ' + r.message });
    return sendJson(res, 200, r);
  }
  if (p === '/api/adb/disconnect' && m === 'POST') {
    const body = await readJson(req);
    const r = await adb.disconnect(body.target || body.serial);
    adb.invalidateInfo();
    return sendJson(res, 200, r);
  }
  if (p === '/api/adb/mdns' && m === 'GET') return sendJson(res, 200, await adb.mdnsServices());

  // ── QR-сопряжение ──
  if (p === '/api/adb/qr/start' && m === 'POST') {
    const session = startQrSession();
    return sendJson(res, 200, { ok: session.state !== 'error', message: session.error || '' });
  }
  if (p === '/api/adb/qr/status' && m === 'GET') {
    if (!qrSession) return sendJson(res, 200, { state: 'idle' });
    return sendJson(res, 200, {
      state: qrSession.state,
      message: qrSession.message,
      size: qrSession.size,
      matrix: qrSession.matrix,
      paired: qrSession.paired,
      error: qrSession.error,
    });
  }
  if (p === '/api/adb/qr/stop' && m === 'POST') {
    stopQrSession();
    return sendJson(res, 200, { ok: true });
  }

  // ── Устройство ──
  if (p === '/api/device/info') {
    const serial = q.get('serial');
    try { return sendJson(res, 200, { ok: true, info: await adb.info(serial, q.get('force') === '1') }); }
    catch (e) { return sendJson(res, 200, { ok: false, message: String(e && e.message) }); }
  }
  if (p === '/api/device/shell' && m === 'POST') {
    const body = await readJson(req);
    const r = await adb.shell(body.serial, body.command, { timeout: body.timeout || 30000 });
    if (r.ok && body.command) {
      const hist = (settings.shellHistory || []).filter((x) => x !== body.command);
      hist.unshift(body.command);
      settings.shellHistory = hist.slice(0, 60);
      saveSettingsSoon();
    }
    return sendJson(res, 200, r);
  }
  if (p === '/api/device/packages') return sendJson(res, 200, await adb.listPackages(q.get('serial'), q.get('all') !== '1'));
  if (p === '/api/device/screenshot' && m === 'POST') {
    const body = await readJson(req);
    const dir = screenshotDir();
    const file = path.join(dir, timestampName('screenshot', 'png'));
    log({ level: 'info', text: 'Скриншот: ' + file });
    const r = await adb.screenshot(body.serial, file);
    if (r.ok) toast('ok', 'Скриншот сохранён', file);
    else toast('err', r.message);
    return sendJson(res, 200, r);
  }
  if (p === '/api/device/record/start' && m === 'POST') {
    const body = await readJson(req);
    if (recorders.has(body.serial)) return sendJson(res, 200, { ok: false, message: 'Запись уже идёт' });
    const remote = '/sdcard/ADBCenter_' + Date.now() + '.mp4';
    const child = spawn(adb.adbPath, ['-s', body.serial, 'shell', 'screenrecord',
      '--bit-rate', String((body.bitrate || 8) * 1000000), '--time-limit', String(body.timeLimit || 180), remote],
      { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    recorders.set(body.serial, { remote, child });
    child.on('close', () => {
      const rec = recorders.get(body.serial);
      if (rec && rec.child === child) recorders.delete(body.serial);
    });
    log({ level: 'ok', text: 'Запись экрана начата: ' + remote });
    return sendJson(res, 200, { ok: true, message: 'Запись идёт (макс. ' + (body.timeLimit || 180) + ' с). Нажмите «Стоп», чтобы сохранить видео.' });
  }
  if (p === '/api/device/record/stop' && m === 'POST') {
    const body = await readJson(req);
    const rec = recorders.get(body.serial);
    if (!rec) return sendJson(res, 200, { ok: false, message: 'Запись не идёт' });
    try { rec.child.kill(); } catch (_) {}
    await adb.shell(body.serial, 'pkill -INT screenrecord');
    await new Promise((r) => setTimeout(r, 1600));
    try { rec.child.kill(); } catch (_) {}
    recorders.delete(body.serial);
    const file = path.join(screenshotDir(), timestampName('record', 'mp4'));
    const pull = await adb.pull(body.serial, rec.remote, file);
    await adb.shell(body.serial, 'rm -f ' + rec.remote);
    if (pull.ok) { toast('ok', 'Запись сохранена', file); return sendJson(res, 200, { ok: true, path: file, message: 'Запись сохранена' }); }
    return sendJson(res, 200, { ok: false, message: pull.message });
  }
  if (p === '/api/device/install' && m === 'POST') {
    const body = await readJson(req);
    const file = body.path || '';
    const isArchive = installer.isArchive(file);
    sseSend('install', {
      serial: body.serial,
      line: (isArchive ? 'Установка пакета ' : 'Установка ') + path.basename(file || 'APK') + '…',
      progress: 0.08,
    });
    let r;
    try {
      r = await installer.installPackage(adb, body.serial, file, (line) => sseSend('install', { serial: body.serial, line }));
    } catch (e) {
      r = { ok: false, kind: isArchive ? 'archive' : 'apk', message: 'Ошибка установки: ' + e.message };
    }
    sseSend('install', { serial: body.serial, line: r.message || '', done: true, ok: !!r.ok, details: r });
    return sendJson(res, 200, r);
  }
  if (p === '/api/device/uninstall' && m === 'POST') {
    const body = await readJson(req);
    return sendJson(res, 200, await adb.uninstall(body.serial, body.pkg));
  }
  if (p === '/api/device/files' && m === 'GET') {
    return sendJson(res, 200, await adb.listDir(q.get('serial'), q.get('dir') || '/sdcard'));
  }
  if (p === '/api/device/push' && m === 'POST') {
    const body = await readJson(req);
    const results = [];
    for (const f of body.files || []) {
      const target = (body.remoteDir || '/sdcard/Download') + '/' + path.basename(f);
      const r = await adb.push(body.serial, f, target);
      results.push(Object.assign(r, { file: f, target }));
    }
    return sendJson(res, 200, {
      ok: results.length > 0 && results.every((r) => r.ok),
      results,
      message: results.map((r) => r.message).join('\n'),
    });
  }
  if (p === '/api/device/pull' && m === 'POST') {
    const body = await readJson(req);
    const downloads = path.join(IS_WIN ? (process.env.USERPROFILE || os.homedir()) + '\\Downloads' : path.join(os.homedir(), 'Downloads'), 'ADB Center');
    const local = body.local || path.join(downloads, path.basename(String(body.remote || 'file')));
    const r = await adb.pull(body.serial, body.remote, local);
    if (r.ok) toast('ok', 'Файл сохранён', local);
    return sendJson(res, 200, Object.assign(r, { path: local }));
  }
  if (p === '/api/device/action' && m === 'POST') {
    const body = await readJson(req);
    return sendJson(res, 200, await runDeviceAction(body.serial, body.action, body.payload || {}));
  }
  if (p === '/api/device/mirror/start' && m === 'POST') {
    const body = await readJson(req);
    try { return sendJson(res, 200, startMirror(body.serial, body.opts)); }
    catch (e) { return sendJson(res, 200, { ok: false, message: String(e && e.message) }); }
  }
  if (p === '/api/device/mirror/stop' && m === 'POST') {
    const body = await readJson(req);
    return sendJson(res, 200, stopMirror(body.serial));
  }
  if (p === '/api/device/mirror/list' && m === 'GET') return sendJson(res, 200, Array.from(mirrors.keys()));


  // ── Приложения (менеджер как в ADB AppControl) ──
  if (p === '/api/device/apps' && m === 'GET') {
    return sendJson(res, 200, await adb.packagesDetailed(q.get('serial')));
  }
  if (p === '/api/device/app' && m === 'GET') {
    return sendJson(res, 200, await adb.appDetails(q.get('serial'), q.get('pkg')));
  }
  // Человеческое имя, версия и признак иконки (данные из кэша приложения).
  if (p === '/api/device/app-meta' && m === 'GET') {
    try {
      const serial = q.get('serial');
      const pkg = q.get('pkg');
      if (!serial || !pkg) return sendJson(res, 400, { ok: false, pkg: pkg || '', message: 'Нужны serial и pkg' });
      const meta = await appMeta.getMeta(serial, pkg, { refresh: q.get('refresh') === '1' });
      return sendJson(res, 200, {
        ok: !!meta.ok,
        pkg: meta.pkg || pkg,
        label: meta.label || '',
        versionName: meta.versionName || '',
        versionCode: meta.versionCode || '',
        hasIcon: !!meta.hasIcon,
        cached: !!meta.cached,
        message: meta.message || '',
      });
    } catch (e) {
      return sendJson(res, 500, { ok: false, message: String((e && e.message) || e) });
    }
  }
  // Бинарная иконка приложения: <img src="/api/device/app-icon?serial=…&pkg=…&token=…">.
  if (p === '/api/device/app-icon' && m === 'GET') {
    try {
      const serial = q.get('serial');
      const pkg = q.get('pkg');
      if (!serial || !pkg) return sendJson(res, 400, { ok: false, message: 'Нужны serial и pkg' });
      const icon = await appMeta.getIcon(serial, pkg);
      if (!icon || !icon.buffer || !icon.buffer.length) {
        return sendJson(res, 404, { ok: false, message: 'Иконка не найдена' });
      }
      res.writeHead(200, {
        'Content-Type': icon.type || 'image/png',
        'Content-Length': icon.buffer.length,
        'Cache-Control': 'public, max-age=604800, immutable',
      });
      return res.end(icon.buffer);
    } catch (e) {
      return sendJson(res, 500, { ok: false, message: String((e && e.message) || e) });
    }
  }
  // Пакетный экспорт APK (base + splits) в папку загрузок.
  if (p === '/api/device/app-export' && m === 'POST') {
    try {
      const body = await readJson(req);
      const list = Array.isArray(body.packages)
        ? body.packages
        : (body.pkg ? [body.pkg] : []);
      const result = await exportApkPackages(body.serial, list);
      if (result.ok) {
        log({ level: 'ok', text: 'Экспорт APK: ' + result.items.length + ' прилож. → ' + result.dir });
      } else if (result.message) {
        log({ level: 'warn', text: 'Экспорт APK: ' + result.message });
      }
      return sendJson(res, 200, {
        ok: !!result.ok,
        dir: result.dir || '',
        items: result.items || [],
        message: result.message || '',
      });
    } catch (e) {
      return sendJson(res, 500, { ok: false, message: String((e && e.message) || e) });
    }
  }
  // Пресеты debloat (списки пакетов для отключения под конкретную прошивку).
  if (p === '/api/device/debloat' && m === 'GET') {
    try {
      const serial = q.get('serial') || '';
      let apps = [];
      if (serial) {
        try {
          const detailed = await adb.packagesDetailed(serial);
          apps = (detailed && detailed.apps) || [];
        } catch (_) { apps = []; }
      }
      const presets = await loadDebloatPresets(serial, apps);
      return sendJson(res, 200, { ok: true, presets });
    } catch (e) {
      return sendJson(res, 500, { ok: false, presets: [], message: String((e && e.message) || e) });
    }
  }
  if (p === '/api/device/app-action' && m === 'POST') {
    const body = await readJson(req);
    const serial = body.serial;
    const list = body.packages && body.packages.length ? body.packages : (body.pkg ? [body.pkg] : []);
    const results = [];
    for (const pkg of list) {
      let ok = false;
      let message = '';
      try {
        switch (body.action) {
          case 'run': {
            const r = await adb.shell(serial, 'monkey -p ' + pkg + ' -c android.intent.category.LAUNCHER 1');
            ok = !/No activities found|monkey aborted/i.test(r.stdout || '');
            message = ok ? 'Запущено' : 'Нет launcher-активности';
            break;
          }
          case 'stop': {
            const r = await adb.shell(serial, 'am force-stop ' + pkg);
            ok = r.ok; message = 'Остановлено';
            break;
          }
          case 'disable': {
            let r = await adb.shell(serial, 'pm disable-user --user 0 ' + pkg);
            let text = (r.stdout || '') + (r.stderr || '');
            if (!/disabled|Disabling/i.test(text)) {
              r = await adb.shell(serial, 'pm disable ' + pkg);
              text = (r.stdout || '') + (r.stderr || '');
            }
            ok = /disabled|Disabling/i.test(text) || r.ok;
            message = ok ? 'Отключено' : (text.trim() || 'Не удалось отключить');
            break;
          }
          case 'enable': {
            const r = await adb.shell(serial, 'pm enable ' + pkg);
            const text = (r.stdout || '') + (r.stderr || '');
            ok = r.ok || /enabled|Enabling/i.test(text);
            message = ok ? 'Включено' : (text.trim() || 'Не удалось включить');
            break;
          }
          case 'clear': {
            const r = await adb.shell(serial, 'pm clear ' + pkg);
            const text = (r.stdout || '') + (r.stderr || '');
            ok = /Success/i.test(text);
            message = ok ? 'Данные и кэш очищены' : (text.trim() || 'Не удалось очистить');
            break;
          }
          case 'uninstall': {
            let r = await adb.shell(serial, 'pm uninstall ' + pkg);
            let text = (r.stdout || '') + (r.stderr || '');
            if (!/Success/i.test(text)) {
              r = await adb.shell(serial, 'pm uninstall --user 0 ' + pkg);
              text = (r.stdout || '') + (r.stderr || '');
            }
            ok = /Success/i.test(text);
            message = ok ? 'Удалено' : (text.trim() || 'Не удалось удалить');
            break;
          }
          case 'export': {
            const exported = await exportApkPackages(serial, [pkg]);
            const item = (exported.items || [])[0];
            const saved = (item && item.files) || [];
            ok = saved.length > 0;
            message = ok
              ? 'APK сохранён: ' + saved[0]
              : ((item && item.error) || exported.message || 'Не удалось скачать APK');
            if (saved.length) setTimeout(() => toast('ok', 'APK сохранён', saved[0]), 50);
            break;
          }
          default:
            message = 'Неизвестное действие: ' + body.action;
        }
      } catch (e) {
        message = String(e && e.message);
      }
      results.push({ pkg, ok, message });
    }
    return sendJson(res, 200, { ok: results.every((r) => r.ok), results });
  }

  // ── Мониторинг ──
  if (p === '/api/device/stats' && m === 'GET') {
    return sendJson(res, 200, await adb.stats(q.get('serial')));
  }

  // ── Твики устройства ──
  if (p === '/api/device/tweak' && m === 'POST') {
    const body = await readJson(req);
    const serial = body.serial;
    const v = body.value;
    const sh = (cmd) => adb.shell(serial, cmd);
    let r;
    switch (body.key) {
      case 'density': r = await sh('wm density ' + parseInt(v, 10)); break;
      case 'density-reset': r = await sh('wm density reset'); break;
      case 'size': r = await sh('wm size ' + v); break;
      case 'size-reset': r = await sh('wm size reset'); break;
      case 'anim': {
        const scale = String(v);
        await sh('settings put global window_animation_scale ' + scale);
        await sh('settings put global transition_animation_scale ' + scale);
        r = await sh('settings put global animator_duration_scale ' + scale);
        break;
      }
      case 'dark': r = await sh('cmd uimode night ' + (v ? 'yes' : 'no')); break;
      case 'refresh': r = await sh('settings put system peak_refresh_rate ' + v + '; settings put system min_refresh_rate ' + v); break;
      case 'timeout': r = await sh('settings put system screen_off_timeout ' + (parseInt(v, 10) * 1000)); break;
      case 'wifi': r = await sh('svc wifi ' + (v ? 'enable' : 'disable')); break;
      case 'bt': r = await sh('svc bluetooth ' + (v ? 'enable' : 'disable')); break;
      case 'airplane': r = await sh('cmd connectivity airplane-mode ' + (v ? 'enable' : 'disable')); break;
      case 'reboot-recovery': r = { ok: true, message: 'Перезагрузка в recovery…' }; await adb.reboot(serial, 'recovery'); break;
      case 'reboot-bootloader': r = { ok: true, message: 'Перезагрузка в bootloader…' }; await adb.reboot(serial, 'bootloader'); break;
      default: return sendJson(res, 200, { ok: false, message: 'Неизвестный твик: ' + body.key });
    }
    return sendJson(res, 200, { ok: !!(r && r.ok), message: (r && r.message) || '' });
  }

  // ── Операции с файлами на устройстве ──
  if (p === '/api/device/file-op' && m === 'POST') {
    const body = await readJson(req);
    const serial = body.serial;
    const target = body.path || '';
    let cmd = '';
    if (body.op === 'mkdir') cmd = 'mkdir -p ' + target;
    else if (body.op === 'rm') cmd = 'rm -rf ' + target;
    else if (body.op === 'rename') cmd = 'mv ' + target + ' ' + (body.target || '');
    if (!cmd) return sendJson(res, 200, { ok: false, message: 'Неизвестная операция' });
    const r = await adb.shell(serial, cmd);
    return sendJson(res, 200, { ok: r.ok, message: r.ok ? 'Готово' : r.message });
  }

  // ── Чтение файла с устройства (галерея, предпросмотр, скачивание) ──
  if (p === '/api/device/file' && m === 'GET') {
    const serial = q.get('serial');
    const remote = q.get('path');
    if (!serial || !remote) return sendJson(res, 400, { ok: false, message: 'Нужны serial и path' });
    const buf = await adb.readFile(serial, remote);
    if (!buf.ok || !buf.buffer || !buf.buffer.length) {
      return sendJson(res, 404, { ok: false, message: 'Не удалось прочитать файл' });
    }
    const ext = path.extname(remote).toLowerCase();
    const types = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.bmp': 'image/bmp', '.mp4': 'video/mp4', '.webm': 'video/webm', '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8' };
    const headers = {
      'Content-Type': types[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    };
    if (q.get('download') === '1') headers['Content-Disposition'] = 'attachment; filename="' + encodeURIComponent(path.basename(remote)) + '"';
    res.writeHead(200, headers);
    return res.end(buf.buffer);
  }

  // ── Файлы ──
  if (p === '/api/upload' && m === 'POST') {
    try {
      const name = decodeURIComponent(req.headers['x-filename'] || 'file.bin');
      const safe = path.basename(name).replace(/[<>:"|?*]/g, '_') || 'file.bin';
      fs.mkdirSync(UPLOAD_DIR, { recursive: true });
      const dest = path.join(UPLOAD_DIR, Date.now() + '_' + safe);
      await new Promise((resolve, reject) => {
        const ws = fs.createWriteStream(dest);
        let size = 0;
        req.on('data', (d) => { size += d.length; if (size > 4 * 1024 * 1024 * 1024) { reject(new Error('Файл больше 4 ГБ')); req.destroy(); } });
        req.pipe(ws);
        ws.on('finish', resolve);
        ws.on('error', reject);
        req.on('error', reject);
      });
      return sendJson(res, 200, { ok: true, path: dest, name: safe });
    } catch (e) {
      return sendJson(res, 200, { ok: false, message: 'Не удалось загрузить файл: ' + e.message });
    }
  }
  if (p === '/api/open-path' && m === 'POST') {
    const body = await readJson(req);
    if (!body.path) return sendJson(res, 200, { ok: false });
    try {
      const isDir = fs.existsSync(body.path) && fs.statSync(body.path).isDirectory();
      if (IS_WIN) {
        const cmd = isDir ? ['explorer', [body.path]] : ['explorer', ['/select,', body.path]];
        spawn(cmd[0], cmd[1], { detached: true, stdio: 'ignore', windowsHide: false }).unref();
      } else {
        spawn('xdg-open', [isDir ? body.path : path.dirname(body.path)], { detached: true, stdio: 'ignore' }).unref();
      }
      return sendJson(res, 200, { ok: true });
    } catch (e) { return sendJson(res, 200, { ok: false, message: e.message }); }
  }
  if (p === '/api/read-file' && m === 'GET') {
    const file = q.get('path') || '';
    if (!file || !fs.existsSync(file)) return sendJson(res, 404, { ok: false });
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    return fs.createReadStream(file).pipe(res);
  }
  if (p === '/api/list-dir' && m === 'GET') return serveDirListing(res, q.get('path') || DATA_DIR);

  return sendJson(res, 404, { ok: false, message: 'Неизвестный запрос: ' + p });
}

// ─── Пинг/жизненный цикл ───
let lastPing = 0;
let pingedOnce = false;
function touchPing() { lastPing = Date.now(); pingedOnce = true; }

// AUTO_RECONNECT_LOOP: раз в 15 секунд пробуем вернуть известные Wi-Fi устройства,
// если они пропали из adb (приставки/телефоны иногда теряют wireless debugging).
setInterval(async () => {
  if (!settings.autoReconnect) return;
  const known = (settings.knownDevices || []).slice(0, 5);
  if (!known.length) return;
  try {
    const list = await adb.devices();
    const present = new Set(list.map((d) => d.serial));
    for (const target of known) {
      if (present.has(target)) continue;
      const r = await adb.connect(target);
      if (r.ok) log({ level: 'ok', text: 'Автопереподключение: ' + target });
    }
  } catch (_) {}
}, 15000).unref();

setInterval(() => {
  if (pingedOnce && Date.now() - lastPing > 10 * 60 * 1000) {
    log({ level: 'info', text: 'Нет активности 10 минут — завершаю работу сервера.' });
    saveSettingsNow();
    process.exit(0);
  }
}, 30000).unref();

// ─── Запуск ───
loadSettings();
ensureDirWritable(DATA_DIR);
ensureDirWritable(screenshotDir());
// Чистим старые временные загрузки (старше 24 часов)
try {
  const upDir = path.join(DATA_DIR, 'uploads');
  if (fs.existsSync(upDir)) {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    for (const entry of fs.readdirSync(upDir)) {
      const full = path.join(upDir, entry);
      try { if (fs.statSync(full).mtimeMs < cutoff) fs.rmSync(full, { recursive: true, force: true }); } catch (_) {}
    }
  }
} catch (_) {}

const server = http.createServer((req, res) => {
  let url;
  try { url = new URL(req.url, 'http://127.0.0.1'); } catch (_) { res.writeHead(400); res.end(); return; }
  if (url.pathname.startsWith('/api/')) {
    const token = req.headers['x-adb-token'] || url.searchParams.get('token') || '';
    if (token !== API_TOKEN) {
      return sendJson(res, 401, { ok: false, message: 'Неавторизованный запрос' });
    }
    handleApi(req, res, url).catch((e) => {
      log({ level: 'err', text: 'Ошибка API ' + url.pathname + ': ' + e.message });
      try { sendJson(res, 500, { ok: false, message: e.message }); } catch (_) {}
    });
    return;
  }
  serveStatic(res, url.pathname === '/' ? 'index.html' : url.pathname.slice(1));
});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE' && WANT_PORT) {
    console.error('PORT_IN_USE ' + WANT_PORT);
    process.exit(3);
  }
  console.error('SERVER_ERROR ' + e.message);
  process.exit(4);
});

server.listen(WANT_PORT, '127.0.0.1', () => {
  const port = server.address().port;
  try { fs.writeFileSync(PORT_FILE, String(port), 'utf8'); } catch (_) {}
  try { fs.writeFileSync(TOKEN_FILE, API_TOKEN, 'utf8'); } catch (_) {}
  console.log('ADB_CENTER_TOKEN=' + API_TOKEN);
  console.log('ADB_CENTER_PORT=' + port);
  if (PRINT_PORT) console.log(String(port));
  log({ level: 'info', text: 'ADB Center ' + VERSION + ' · сервер на 127.0.0.1:' + port + ' · ' + process.platform + '/' + process.arch });
  log({ level: 'info', text: 'adb: ' + adb.adbPath });
  log({ level: 'info', text: 'scrcpy: ' + adb.scrcpyPath });
  adb.ensureServer().then(async () => {
    sseSend('server-ready', { ok: true });
    if (!settings.autoReconnect) return;
    for (const target of (settings.knownDevices || []).slice(0, 4)) {
      const r = await adb.connect(target);
      log({ level: r.ok ? 'ok' : 'warn', text: 'Автоподключение ' + target + ': ' + (r.ok ? 'ок' : 'недоступно') });
    }
  }).catch(() => {});
});

process.on('SIGINT', () => { saveSettingsNow(); process.exit(0); });
process.on('SIGTERM', () => { saveSettingsNow(); process.exit(0); });
process.on('exit', () => {
  for (const rec of mirrors.values()) { try { rec.child.kill(); } catch (_) {} }
  if (qrSession) { try { qrSession.child.kill(); } catch (_) {} }
});
