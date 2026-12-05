'use strict';

/**
 * Установка пакетов приложений на устройство:
 *  • .apk        — обычный APK;
 *  • .xapk       — ZIP с manifest.json, base/split APK и OBB (Android/obb/…);
 *  • .apks       — bundletool-архив (splits/*.apk);
 *  • .apkm       — APKMirror-архив (info.json + *.apk);
 *  • .zip        — то же, если внутри APK (+OBB), распространённый случай.
 *
 * Сплиты фильтруются под конкретное устройство (ABI, плотность, язык),
 * OBB-файлы автоматически раскладываются в /sdcard/Android/obb/<пакет>/.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const zip = require('./zip');

const ARCHIVE_EXT = ['.xapk', '.apks', '.apkm', '.zip'];

const ABI_ALIASES = {
  'arm64-v8a': ['arm64_v8a', 'arm64-v8a', 'arm64'],
  'armeabi-v7a': ['armeabi_v7a', 'armeabi-v7a', 'armeabi_v7a'],
  'armeabi': ['armeabi'],
  'x86_64': ['x86_64', 'x86-64'],
  'x86': ['x86'],
  'mips': ['mips'],
  'mips64': ['mips64'],
};

const ALL_ABI_TOKENS = new Set(Object.values(ABI_ALIASES).flat());
const ABI_LIKE = /^(arm64|armeabi|arm|x86|mips|riscv)/i;

const DENSITY_DPI = { ldpi: 120, mdpi: 160, tvdpi: 213, hdpi: 240, xhdpi: 320, xxhdpi: 480, xxxhdpi: 640 };

function isArchive(file) {
  return ARCHIVE_EXT.includes(path.extname(file || '').toLowerCase());
}

function normalizeToken(tok) {
  return String(tok || '').toLowerCase().replace(/-v\d+$/i, '').trim();
}

function splitToken(baseName) {
  const base = path.basename(baseName).toLowerCase().replace(/\.apk$/, '');
  // config.arm64_v8a / split_config.xxhdpi / base-arm64_v8a / base-master
  let m = base.match(/config[._]([a-z0-9_\-]+)$/i) || base.match(/^base[._-]([a-z0-9_\-]+)$/i);
  if (m) return normalizeToken(m[1]);
  return '';
}

function isBaseApk(name) {
  const base = path.basename(name).toLowerCase();
  if (/^base\.apk$/.test(base) || /^base-master\.apk$/.test(base)) return true;
  // сплиты: config.*, split_config.*, base-<abi/плотность>
  if (/^(config|split_config)[._]/.test(base)) return false;
  if (/\.(config|split_config)[._]/.test(base)) return false;
  if (/^base[._-](master|config|[a-z0-9])/i.test(base) && !/^base\.apk$/.test(base)) return false;
  return true;
}

/**
 * Оставляет только совместимые сплиты: базовый APK, сплит текущей ABI,
 * ближайший по плотности и языки, установленные на устройстве.
 */
function filterSplits(apks, device) {
  const result = [];
  const densitySplits = [];
  for (const apk of apks) {
    if (apk.isBase) { result.push(apk); continue; }
    const tok = apk.token;
    if (!tok) { result.push(apk); continue; }
    const abiHit = (device.abis || []).some((abi) => {
      const aliases = ABI_ALIASES[abi] || [abi];
      return aliases.some((a) => tok === a || tok.includes(a) || a.includes(tok));
    });
    if (abiHit) { result.push(apk); continue; }
    // сплит другой архитектуры (arm64, x86, …) — пропускаем
    if (ALL_ABI_TOKENS.has(tok) || ABI_LIKE.test(tok)) continue;
    const dens = normalizeToken(tok);
    if (DENSITY_DPI[dens]) { densitySplits.push(Object.assign({}, apk, { token: dens })); continue; }
    const lang = tok.replace('_', '-');
    if (/^[a-z]{2,3}(-[a-z]{2,4})?$/.test(lang)) {
      const langBase = lang.split('-')[0];
      const locales = (device.locales || []).map((l) => l.toLowerCase());
      if (locales.some((l) => l === lang || l.startsWith(langBase + '-'))) result.push(apk);
      continue;
    }
    // прочие сплиты (feature-модули и т.п.) — оставляем
    result.push(apk);
  }
  if (densitySplits.length) {
    const target = device.density || 320;
    densitySplits.sort((a, b) => Math.abs(DENSITY_DPI[a.token] - target) - Math.abs(DENSITY_DPI[b.token] - target));
    result.push(densitySplits[0]);
  }
  return result;
}

async function deviceConfig(adb, serial) {
  const r = await adb.shell(serial, [
    'echo @@ABI', 'getprop ro.product.cpu.abilist', 'getprop ro.product.cpu.abi',
    'echo @@DENS', 'wm density',
    'echo @@LOC', 'getprop persist.sys.locale', 'getprop ro.product.locale', 'settings get system system_locales',
    'echo @@SDK', 'getprop ro.build.version.sdk',
    'echo @@END',
  ].join('; '), { timeout: 25000 });
  const body = r.stdout || '';
  const pick = (key) => {
    const m = body.match(new RegExp('@@' + key + '\\s*\\n([\\s\\S]*?)(?=\\n@@|$)'));
    return m ? m[1].trim() : '';
  };
  const abiLines = pick('ABI').split('\n').map((s) => s.trim()).filter(Boolean);
  const abis = [];
  for (const line of abiLines) {
    for (const a of line.split(',')) {
      const t = a.trim();
      if (t && !abis.includes(t)) abis.push(t);
    }
  }
  const densMatch = pick('DENS').match(/(?:Physical|Override) density:\s*(\d+)/);
  const locales = pick('LOC').split('\n').map((s) => s.trim()).filter((s) => s && s !== 'null');
  const sdk = parseInt(pick('SDK').trim(), 10) || 0;
  return { abis, density: densMatch ? parseInt(densMatch[1], 10) : 320, locales, sdk };
}

function packageFromObbPath(name) {
  const m = name.match(/Android\/obb\/([^/]+)\//i);
  if (m) return m[1];
  const file = path.basename(name);
  const m2 = file.match(/^main\.\d+\.([\w.]+)\.obb$/i) || file.match(/^patch\.\d+\.([\w.]+)\.obb$/i);
  return m2 ? m2[1] : '';
}

function inspectPackage(file) {
  const entries = zip.readZipEntries(file);
  const apkEntries = entries.filter((e) => !e.isDir && /\.apk$/i.test(e.name));
  if (!apkEntries.length) throw new Error('В архиве нет APK-файлов');
  const obbEntries = entries.filter((e) => !e.isDir && /\.obb$/i.test(e.name));
  let manifest = null;
  const manEntry = entries.find((e) => !e.isDir && /(^|\/)(manifest|info|meta)\.json$/i.test(e.name));
  if (manEntry) {
    try { manifest = JSON.parse(zip.readEntryBuffer(file, manEntry, 4 * 1024 * 1024).toString('utf8')); } catch (_) { manifest = null; }
  }
  const apks = apkEntries.map((entry) => {
    const baseName = path.basename(entry.name);
    return { entry, name: entry.name, isBase: isBaseApk(baseName), token: splitToken(baseName) };
  });
  let pkg = '';
  if (manifest) {
    pkg = manifest.package_name || manifest.package || manifest.packageName || manifest.pname || '';
  }
  if (!pkg && obbEntries.length) pkg = packageFromObbPath(obbEntries[0].name);
  return {
    kind: path.extname(file).toLowerCase().replace('.', ''),
    apks,
    obbs: obbEntries,
    manifest,
    packageName: pkg,
  };
}

function runInstallMultiple(adb, serial, files, onLine) {
  return new Promise((resolve) => {
    const args = ['-s', serial, 'install-multiple', '-r', '-g'].concat(files);
    const child = spawn(adb.adbPath, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    const push = (d) => {
      const s = d.toString('utf8');
      out += s;
      if (onLine) s.split('\n').filter((l) => l.trim()).forEach((l) => onLine(l.trim()));
    };
    child.stdout.on('data', push);
    child.stderr.on('data', push);
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      try { child.kill(); } catch (_) {}
      resolve({ ok: false, message: 'Установка заняла больше 15 минут — прервано.', raw: out });
    }, 15 * 60 * 1000);
    child.on('error', (e) => {
      if (done) return;
      done = true; clearTimeout(timer);
      resolve({ ok: false, message: 'adb: ' + e.message, raw: out });
    });
    child.on('close', (code) => {
      if (done) return;
      done = true; clearTimeout(timer);
      const ok = code === 0 && /Success/i.test(out);
      let message = ok ? 'Приложение установлено' : (out.match(/Failure \[[^\]]+\]|INSTALL_FAILED_[A-Z_]+|INSTALL_PARSE_FAILED_[A-Z_]+/g) || []).join(' ');
      if (!message) message = out.trim().split('\n').slice(-3).join(' ');
      resolve({ ok, message, raw: out });
    });
  });
}

async function pushObbs(adb, serial, file, obbs, packageName, onLine) {
  let pushed = 0;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'adbcenter-obb-'));
  try {
    for (const entry of obbs) {
      const pkg = packageName || packageFromObbPath(entry.name);
      if (!pkg) continue;
      const dest = '/sdcard/Android/obb/' + pkg + '/' + path.basename(entry.name);
      const local = path.join(tmpDir, path.basename(entry.name));
      if (onLine) onLine('OBB: ' + path.basename(entry.name) + ' → ' + dest);
      await zip.extractEntry(file, entry, local);
      await adb.shell(serial, "mkdir -p '/sdcard/Android/obb/" + pkg + "'", { timeout: 20000 });
      const r = await adb.push(serial, local, dest);
      if (r.ok) pushed++;
      else if (onLine) onLine('OBB: ' + r.message);
    }
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
  return pushed;
}

async function installPackage(adb, serial, file, onLine) {
  const ext = path.extname(file || '').toLowerCase();
  if (ext === '.apk') {
    const res = await adb.install(serial, file, onLine);
    return Object.assign({ kind: 'apk', splitCount: 1, obbCount: 0 }, res);
  }
  if (!isArchive(file)) {
    return { ok: false, kind: 'unknown', message: 'Неподдерживаемый формат: ' + ext };
  }
  if (onLine) onLine('Разбираю архив ' + path.basename(file) + '…');
  const info = inspectPackage(file);
  const device = await deviceConfig(adb, serial);
  if (onLine) onLine('Устройство: ABI ' + (device.abis.join(', ') || '?') + ', ' + device.density + ' dpi, ' + (device.locales.join(', ') || 'язык ?'));
  let selected = filterSplits(info.apks, device);
  if (!selected.some((a) => a.isBase)) selected = info.apks.slice();
  if (onLine) onLine('APK к установке: ' + selected.length + ' из ' + info.apks.length);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'adbcenter-xapk-'));
  try {
    const files = [];
    for (const apk of selected) {
      const dst = path.join(tmpDir, path.basename(apk.name));
      if (onLine) onLine('Распаковка: ' + path.basename(apk.name));
      await zip.extractEntry(file, apk.entry, dst);
      files.push(dst);
    }
    let res;
    if (files.length === 1) {
      res = await adb.install(serial, files[0], onLine);
    } else {
      res = await runInstallMultiple(adb, serial, files, onLine);
      // если отфильтрованный набор не установился — пробуем все APK из архива
      if (!res.ok && selected.length !== info.apks.length) {
        if (onLine) onLine('Повтор с полным набором APK…');
        const allFiles = [];
        for (const apk of info.apks) {
          const dst = path.join(tmpDir, path.basename(apk.name));
          if (!fs.existsSync(dst)) await zip.extractEntry(file, apk.entry, dst);
          allFiles.push(dst);
        }
        res = allFiles.length === 1
          ? await adb.install(serial, allFiles[0], onLine)
          : await runInstallMultiple(adb, serial, allFiles, onLine);
        if (res.ok) selected = info.apks;
      }
    }
    let obbCount = 0;
    if (res.ok && info.obbs.length) {
      if (onLine) onLine('Раскладываю OBB: ' + info.obbs.length);
      obbCount = await pushObbs(adb, serial, file, info.obbs, info.packageName, onLine);
    }
    const name = info.manifest && (info.manifest.name || info.manifest.label) ? info.manifest.name || info.manifest.label : path.basename(file);
    let message;
    if (res.ok) {
      message = 'Установлено: ' + name + ' · APK: ' + selected.length + '/' + info.apks.length;
      if (obbCount) message += ' · OBB: ' + obbCount;
    } else {
      message = 'Не удалось установить: ' + (res.message || 'неизвестная ошибка');
    }
    return {
      ok: !!res.ok,
      kind: info.kind,
      message,
      splitCount: selected.length,
      totalApks: info.apks.length,
      obbCount,
      raw: res.raw || '',
    };
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  }
}

module.exports = { installPackage, inspectPackage, filterSplits, deviceConfig, isArchive };
