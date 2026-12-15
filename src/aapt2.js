'use strict';

/**
 * ADB Center — обёртка над bundled aapt2 (Android Asset Packaging Tool 2).
 *
 * aapt2 нужен, чтобы читать из APK человекочитаемое имя приложения, версию,
 * иконку (включая adaptive-icon XML) без сторонних зависимостей.
 *
 * Бандл лежит в tools/aapt2/: в dev-режиме — <repo>/tools/aapt2,
 * в упакованном приложении — <app>/tools/aapt2 (та же относительная схема).
 * Windows: aapt2.exe, Linux: aapt2-linux (fallback — aapt2).
 */

const fs = require('fs');
const path = require('path');
const { run } = require('./adb');

const IS_WIN = process.platform === 'win32';
const IS_LINUX = process.platform === 'linux';

function bundleNames() {
  if (IS_WIN) return ['aapt2.exe'];
  if (IS_LINUX) return ['aapt2-linux', 'aapt2'];
  return ['aapt2'];
}

/** Каталоги, где может лежать бандл (dev и упакованный вариант). */
function searchRoots(rootDir) {
  const root = rootDir || path.join(__dirname, '..');
  const roots = [root, path.join(root, '..')];
  // Если src/ оказалась внутри app/, а tools/ — рядом с app/.
  if (path.basename(root) === 'src') roots.push(path.join(root, '..', '..'));
  return roots;
}

/**
 * Найти исполняемый файл aapt2.
 * @param {{aapt2Path?:string, rootDir?:string}} opts — ручной путь (настройки), корень приложения.
 * @returns {string} абсолютный путь или '' если не найден.
 */
function findAapt2(opts = {}) {
  const manual = (opts.aapt2Path || process.env.ADB_CENTER_AAPT2 || '').trim();
  if (manual) {
    try { if (fs.existsSync(manual)) return manual; } catch (_) {}
  }
  for (const root of searchRoots(opts.rootDir)) {
    for (const name of bundleNames()) {
      const p = path.join(root, 'tools', 'aapt2', name);
      try { if (fs.existsSync(p)) return p; } catch (_) {}
    }
  }
  return '';
}

class Aapt2 {
  /**
   * @param {{rootDir?:string, aapt2Path?:string|(()=>string), log?:Function}} opts
   */
  constructor(opts = {}) {
    this.rootDir = opts.rootDir || path.join(__dirname, '..');
    this._aapt2Path = opts.aapt2Path;
    this.log = opts.log || (() => {});
    this._resolved = '';
    this._version = null;
  }

  /** Путь к aapt2 с учётом ручной настройки (может быть функцией). */
  get path() {
    const manual = typeof this._aapt2Path === 'function' ? this._aapt2Path() : this._aapt2Path;
    const found = findAapt2({ aapt2Path: manual, rootDir: this.rootDir });
    if (found) {
      if (IS_LINUX) {
        try { fs.accessSync(found, fs.constants.X_OK); } catch (_) {
          try { fs.chmodSync(found, 0o755); } catch (_) {}
        }
      }
      return found;
    }
    // Запомним для сообщений об ошибке.
    this._resolved = '';
    return '';
  }

  get available() {
    return !!this.path;
  }

  /** Версия aapt2 (например "2.19-11315950"). */
  async version() {
    if (this._version) return this._version;
    const bin = this.path;
    if (!bin) { this._version = { ok: false, version: '', message: 'aapt2 не найден в tools/aapt2' }; return this._version; }
    const res = await run(bin, ['version'], { timeout: 10000 });
    const text = ((res.stdout || '') + ' ' + (res.stderr || '')).trim();
    if (res.code !== 0) {
      this._version = { ok: false, version: '', raw: text };
      return this._version;
    }
    const m = text.match(/([\d]+\.[\d]+[-\d]*)/);
    this._version = { ok: true, version: m ? m[1] : text.split('\n')[0], raw: text };
    return this._version;
  }

  /** Низкоуровневый запуск aapt2 с таймаутом. */
  async run(args, opts = {}) {
    const bin = this.path;
    if (!bin) return { code: -1, stdout: '', stderr: 'aapt2 не найден (tools/aapt2)', available: false };
    return run(bin, args, {
      timeout: opts.timeout || 60000,
      maxBuffer: opts.maxBuffer,
    });
  }

  /** dump badging <apk> — label/versionCode/иконки. */
  async dumpBadging(apkPath, opts = {}) {
    return this.run(['dump', 'badging', apkPath], { timeout: opts.timeout || 60000 });
  }

  /** dump resources <apk> — таблица ресурсов (id → файл/значение). */
  async dumpResources(apkPath, opts = {}) {
    return this.run(['dump', 'resources', apkPath], { timeout: opts.timeout || 90000 });
  }

  /** dump xmltree --file <внутри apk> <apk> — дерево XML ресурса (adaptive-icon). */
  async dumpXmltree(apkPath, fileInApk, opts = {}) {
    return this.run(['dump', 'xmltree', '--file', fileInApk, apkPath], { timeout: opts.timeout || 30000 });
  }
}

/**
 * Разбор вывода `aapt2 dump badging`.
 * Возвращает метку (с приоритетом русской локали), версии и список иконок.
 */
function parseBadging(text) {
  const out = {
    pkg: '',
    versionCode: '',
    versionName: '',
    label: '',
    labelRu: '',
    labels: {},
    icons: [],
    applicationIcon: '',
    launchableActivity: '',
    sdkVersion: '',
    targetSdkVersion: '',
  };
  if (!text) return out;
  const lines = String(text).replace(/\r\n/g, '\n').split('\n');
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    let m = line.match(/^package:\s+name='([^']*)'(?:\s+versionCode='([^']*)')?(?:\s+versionName='([^']*)')?/);
    if (m) {
      out.pkg = m[1] || out.pkg;
      if (m[2] !== undefined) out.versionCode = m[2];
      if (m[3] !== undefined) out.versionName = m[3];
      continue;
    }
    m = line.match(/^application-label(?:-([A-Za-z0-9_-]+))?:'(.*)'$/);
    if (m) {
      const locale = m[1] || '';
      const value = m[2];
      out.labels[locale] = value;
      if (!locale) out.label = value;
      continue;
    }
    m = line.match(/^application-icon-(\d+):'(.*)'$/);
    if (m) {
      out.icons.push({ dpi: Number(m[1]) || 0, path: m[2] });
      continue;
    }
    m = line.match(/^application:\s+label='(.*)'\s+icon='(.*)'$/);
    if (m) {
      if (!out.label) out.label = m[1];
      out.applicationIcon = m[2] || out.applicationIcon;
      continue;
    }
    m = line.match(/^launchable-activity:\s+name='([^']*)'/);
    if (m) { out.launchableActivity = m[1]; continue; }
    m = line.match(/^sdkVersion:'([^']*)'/);
    if (m) { out.sdkVersion = m[1]; continue; }
    m = line.match(/^targetSdkVersion:'([^']*)'/);
    if (m) { out.targetSdkVersion = m[1]; continue; }
  }
  // Приоритет: ru → ru-RU → любой ru-* → основной label → application label.
  const ruKey = Object.keys(out.labels).find((k) => k === 'ru') ||
    Object.keys(out.labels).find((k) => /^ru(-|$)/i.test(k)) || '';
  out.labelRu = ruKey ? out.labels[ruKey] : '';
  // application-icon-<dpi> может отсутствовать — тогда берём иконку из application:.
  if (!out.icons.length && out.applicationIcon) out.icons.push({ dpi: 0, path: out.applicationIcon });
  return out;
}

/** Нормализация id ресурса: 0x7f0d0000 → 7f0d0000. */
function normalizeResId(id) {
  return String(id || '').trim().toLowerCase().replace(/^0x/, '');
}

/**
 * Разбор вывода `aapt2 dump resources`.
 * @returns {Map<string, Array<{config:string, file:string, type:string, value:string}>>}
 *   ключ — id без 0x (например "7f0d0000").
 */
function parseResources(text) {
  const map = new Map();
  if (!text) return map;
  const lines = String(text).replace(/\r\n/g, '\n').split('\n');
  let current = null;
  for (const raw of lines) {
    const resMatch = raw.match(/^\s*resource\s+(0x[0-9a-fA-F]+)\s+(\S+)/);
    if (resMatch) {
      current = { id: normalizeResId(resMatch[1]), name: resMatch[2] };
      if (!map.has(current.id)) map.set(current.id, []);
      continue;
    }
    if (!current) continue;
    const cfg = raw.match(/^\s+\(([^)]*)\)\s+(.*)$/);
    if (!cfg) continue;
    const config = cfg[1];
    const rest = cfg[2].trim();
    const fileMatch = rest.match(/^\(file\)\s+(\S+)(?:\s+type=(\S+))?/);
    if (fileMatch) {
      map.get(current.id).push({ config, file: fileMatch[1], type: (fileMatch[2] || '').toUpperCase(), value: '' });
      continue;
    }
    // Обычное значение: цвет "#ffffffff", строка, ссылка и т.п.
    map.get(current.id).push({ config, file: '', type: '', value: rest });
  }
  return map;
}

/**
 * Разбор вывода `aapt2 dump xmltree --file <xml> <apk>`.
 * Возвращает секции (background/foreground/monochrome/…) со ссылками на ресурсы
 * и прямыми путями к файлам внутри APK.
 * @returns {Array<{section:string, refs:string[], files:string[]}>}
 */
function parseXmltree(text) {
  const sections = [];
  const all = { section: 'all', refs: [], files: [] };
  if (!text) return [all];
  let current = all;
  const sectionByTag = (tag) => {
    if (!tag) return null;
    if (/^background$/i.test(tag)) return 'background';
    if (/^foreground$/i.test(tag)) return 'foreground';
    if (/^monochrome$/i.test(tag)) return 'monochrome';
    return tag;
  };
  for (const raw of String(text).replace(/\r\n/g, '\n').split('\n')) {
    const e = raw.match(/^\s*E:\s+([A-Za-z0-9_.-]+)/);
    if (e) {
      const tag = e[1];
      // Секцией считаем только верхнеуровневые background/foreground/monochrome.
      const sec = sectionByTag(tag);
      if (sec === 'background' || sec === 'foreground' || sec === 'monochrome') {
        let s = sections.find((x) => x.section === sec);
        if (!s) { s = { section: sec, refs: [], files: [] }; sections.push(s); }
        current = s;
      }
      continue;
    }
    for (const m of raw.matchAll(/@(0x[0-9a-fA-F]+)/g)) {
      const id = normalizeResId(m[1]);
      if (!current.refs.includes(id)) current.refs.push(id);
      if (!all.refs.includes(id)) all.refs.push(id);
    }
    for (const m of raw.matchAll(/(res\/[A-Za-z0-9_./-]+\.(?:png|webp|jpe?g|xml))/g)) {
      if (!current.files.includes(m[1])) current.files.push(m[1]);
      if (!all.files.includes(m[1])) all.files.push(m[1]);
    }
  }
  if (!sections.length) return [all];
  // "all" — на случай нестандартной разметки; ставим в конец как запасной вариант.
  sections.push(all);
  return sections;
}

/** Плотность из конфига ресурса: "(xxhdpi)" → 480. */
function densityOf(config) {
  const m = String(config || '').match(/(\d+)dpi/);
  if (m) return Number(m[1]);
  const known = { ldpi: 120, mdpi: 160, tvdpi: 213, hdpi: 240, xhdpi: 320, xxhdpi: 480, xxxhdpi: 640 };
  const k = String(config || '').trim().toLowerCase();
  return known[k] || 0;
}

module.exports = {
  Aapt2,
  findAapt2,
  parseBadging,
  parseResources,
  parseXmltree,
  densityOf,
  normalizeResId,
};
