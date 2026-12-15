'use strict';

/**
 * ADB Center — метаданные приложений: человеческое имя, версия и иконка.
 *
 * Пайплайн (полностью без внешних зависимостей):
 *   pm list packages -f  → путь к base.apk
 *   adb pull base.apk    → временный файл (удаляется сразу после обработки)
 *   aapt2 dump badging   → label (с приоритетом ru), versionCode/versionName, иконки
 *   aapt2 dump xmltree + dump resources → резолв adaptive-icon (XML → PNG/WebP)
 *   src/zip.js           → байты иконки из APK
 *
 * Кэш на диске: <dataDir>/appmeta/{meta,icons}/<serial>/<pkg>.
 * Ключ кэша: serial + pkg + versionCode (versionCode проверяется по устройству),
 * TTL 30 дней, ограничение размера каталога.
 *
 * Одновременных pull — не больше 2, повторные запросы одного пакета не дублируются.
 */

const fs = require('fs');
const path = require('path');
const zip = require('./zip');
const { Aapt2, parseBadging, parseResources, parseXmltree, densityOf, normalizeResId } = require('./aapt2');

const TTL_MS = 30 * 24 * 60 * 60 * 1000;      // 30 дней
const NEGATIVE_TTL_MS = 5 * 60 * 1000;        // повтор после ошибки — через 5 минут
const INDEX_TTL_MS = 3 * 60 * 1000;           // кэш pm list packages на устройстве
const MAX_PARALLEL_PULLS = 2;
const MAX_CACHE_BYTES = 96 * 1024 * 1024;     // 96 МБ на метаданные+иконки
const MAX_ICON_BYTES = 6 * 1024 * 1024;
const ICON_MIN_BYTES = 200;

const IMAGE_EXT_RE = /\.(png|webp|jpe?g)$/i;
const XML_EXT_RE = /\.xml$/i;

function safeName(s) {
  return String(s || '').replace(/[^\w.-]+/g, '_').slice(0, 96) || '_';
}

/** Тип изображения по сигнатуре. */
function sniffImageType(buf) {
  if (!buf || buf.length < 12) return '';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.slice(0, 3).toString('latin1') === 'GIF') return 'image/gif';
  if (buf[0] === 0x42 && buf[1] === 0x4d) return 'image/bmp';
  return '';
}

function extForType(type) {
  if (type === 'image/png') return 'png';
  if (type === 'image/webp') return 'webp';
  if (type === 'image/jpeg') return 'jpg';
  if (type === 'image/gif') return 'gif';
  return 'png';
}

/** Валидные имена пакетов (защита от подстановки путей/команд). */
function validPkg(pkg) {
  return typeof pkg === 'string' && /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)*$/.test(pkg) && pkg.length <= 180;
}

/** Плотность из пути ресурса внутри APK: res/mipmap-xxhdpi-v4/ic.png → 480. */
function densityOfFile(name) {
  const m = String(name || '').match(/(?:mipmap|drawable)-([a-z]+dpi)(?:-v\d+)?\//i);
  if (m) return densityOf(m[1]);
  const m2 = String(name || '').match(/([a-z]+dpi)(?:-v\d+)?\//i);
  return m2 ? densityOf(m2[1]) : 0;
}

function rmQuiet(file) {
  try { fs.rmSync(file, { force: true }); } catch (_) {
    try { fs.unlinkSync(file); } catch (_) {}
  }
}

function statSize(file) {
  try { return fs.statSync(file).size; } catch (_) { return 0; }
}

class AppMeta {
  /**
   * @param {{dataDir:string, adb:object, log?:Function, aapt2Path?:string|Function}} opts
   */
  constructor(opts) {
    this.dataDir = opts.dataDir;
    this.adb = opts.adb;
    this.log = opts.log || (() => {});
    this.root = path.join(opts.dataDir, 'appmeta');
    this.metaDir = path.join(this.root, 'meta');
    this.iconDir = path.join(this.root, 'icons');
    this.tmpDir = path.join(this.root, 'tmp');
    this.aapt2 = new Aapt2({ rootDir: opts.rootDir || path.join(__dirname, '..'), aapt2Path: opts.aapt2Path, log: this.log });

    this._mem = new Map();        // key → meta-запись (in-memory)
    this._inflight = new Map();   // key → Promise
    this._fail = new Map();       // key → {ts, message}
    this._idx = new Map();        // serial → {ts, paths, versions}
    this._idxPromise = new Map(); // serial → Promise (дедупликация индекса)
    this._icons = new Map();      // key → {buffer, type, ts}
    this._activePulls = 0;
    this._waiters = [];
    this._writesSincePrune = 0;
    this._resMapCache = new Map(); // apkPath → Map (только на время обработки)
    this._initDirs();
  }

  _initDirs() {
    for (const d of [this.root, this.metaDir, this.iconDir, this.tmpDir]) {
      try { fs.mkdirSync(d, { recursive: true }); } catch (_) {}
    }
    this._cleanTmp();
    setTimeout(() => this.prune().catch(() => {}), 4000).unref?.();
  }

  /** Удаление «осиротевших» временных APK (старше часа). */
  _cleanTmp() {
    try {
      const now = Date.now();
      for (const name of fs.readdirSync(this.tmpDir)) {
        const full = path.join(this.tmpDir, name);
        try { if (now - fs.statSync(full).mtimeMs > 60 * 60 * 1000) rmQuiet(full); } catch (_) {}
      }
    } catch (_) {}
  }

  _metaFile(serial, pkg) {
    return path.join(this.metaDir, safeName(serial), safeName(pkg) + '.json');
  }

  _iconFile(serial, pkg, ext) {
    return path.join(this.iconDir, safeName(serial), safeName(pkg) + '.' + ext);
  }

  _iconCandidates(serial, pkg) {
    const dir = path.join(this.iconDir, safeName(serial));
    const base = safeName(pkg) + '.';
    try {
      return fs.readdirSync(dir).filter((n) => n.startsWith(base)).map((n) => path.join(dir, n));
    } catch (_) { return []; }
  }

  // ─── Пул одновременных pull ───
  async _acquire() {
    if (this._activePulls < MAX_PARALLEL_PULLS) { this._activePulls++; return; }
    await new Promise((resolve) => this._waiters.push(resolve));
    // Слот передаётся напрямую: _activePulls не меняется.
  }

  _release() {
    const next = this._waiters.shift();
    if (next) { next(); return; }
    this._activePulls = Math.max(0, this._activePulls - 1);
  }

  async _withPullSlot(fn) {
    await this._acquire();
    try { return await fn(); } finally { this._release(); }
  }

  // ─── Индекс устройства: пути APK + versionCode (одна shell-команда) ───
  async _deviceIndex(serial, force = false) {
    const now = Date.now();
    const cached = this._idx.get(serial);
    if (!force && cached && now - cached.ts < INDEX_TTL_MS) return cached;
    if (!force && this._idxPromise.has(serial)) return this._idxPromise.get(serial);
    const promise = (async () => {
      const cmd = 'echo @@F; pm list packages -f; echo @@V; pm list packages --show-versioncode; echo @@END';
      let res;
      try {
        res = await this.adb.shell(serial, cmd, { timeout: 45000 });
      } catch (_) {
        res = { ok: false, stdout: '' };
      }
      const body = String(res.stdout || '');
      const part = (marker) => {
        const m = body.match(new RegExp('@@' + marker + '\\s*\\n([\\s\\S]*?)(?=\\n@@|$)'));
        return m ? m[1] : '';
      };
      const paths = new Map();
      for (const raw of part('F').split('\n')) {
        const line = raw.trim().replace(/^package:/, '');
        if (!line) continue;
        const eq = line.lastIndexOf('=');
        if (eq <= 0) continue;
        const apk = line.slice(0, eq);
        const pkg = line.slice(eq + 1).trim();
        if (!pkg) continue;
        const isSplit = /[\/-]split/i.test(apk) || /split_/i.test(apk);
        const prev = paths.get(pkg);
        // Всегда предпочитаем base.apk сплитам.
        if (!prev || !isSplit) paths.set(pkg, apk);
      }
      const versions = new Map();
      for (const raw of part('V').split('\n')) {
        const m = raw.trim().match(/^package:(\S+)\s+versionCode:(\d+)/);
        if (m) versions.set(m[1], m[2]);
      }
      const entry = { ts: Date.now(), paths, versions };
      this._idx.set(serial, entry);
      return entry;
    })();
    this._idxPromise.set(serial, promise);
    try { return await promise; } finally { this._idxPromise.delete(serial); }
  }

  /** Путь base.apk для пакета: из индекса или через pm path. */
  async _apkPath(serial, pkg) {
    let index = null;
    try { index = await this._deviceIndex(serial); } catch (_) {}
    if (index && index.paths.has(pkg)) return index.paths.get(pkg);
    // Fallback: отдельный запрос pm path (на старых прошивках индекс мог не собраться).
    const res = await this.adb.shell(serial, 'pm path ' + pkg, { timeout: 20000 });
    const lines = String(res.stdout || '').split('\n').map((l) => l.trim().replace(/^package:/, '')).filter(Boolean);
    if (!lines.length) return '';
    return lines.find((p) => /base\.apk$/i.test(p)) || lines[0];
  }

  async _versionCode(serial, pkg) {
    try {
      const index = await this._deviceIndex(serial);
      return index.versions.get(pkg) || '';
    } catch (_) { return ''; }
  }

  // ─── Публичное API ───

  /**
   * Метаданные приложения.
   * @returns {Promise<{ok:boolean, pkg:string, label:string, versionName:string,
   *   versionCode:string, hasIcon:boolean, cached:boolean, message?:string}>}
   */
  async getMeta(serial, pkg, opts = {}) {
    if (!serial) return { ok: false, pkg, message: 'Не указано устройство' };
    if (!validPkg(pkg)) return { ok: false, pkg, message: 'Некорректное имя пакета' };
    const refresh = !!opts.refresh;
    const key = serial + '|' + pkg;

    if (!refresh) {
      const cached = await this._readCached(serial, pkg);
      if (cached) {
        // Проверяем versionCode с устройства: меняется — сбрасываем кэш.
        // Сравниваем «устройство ↔ устройство» (deviceVc), а не с тем, что
        // прочитал aapt2: у сплитов и обфусцированных сборок значения могут
        // законно расходиться, и тогда каждый запрос тянул бы APK заново.
        const vc = opts.skipVersionCheck ? '' : await this._versionCode(serial, pkg);
        const known = cached.deviceVc || cached.versionCode;
        if (!vc || !known || String(vc) === String(known)) {
          cached.cached = true;
          return this._publicMeta(cached);
        }
      }
      const failed = this._fail.get(key);
      if (failed && Date.now() - failed.ts < NEGATIVE_TTL_MS) {
        return { ok: false, pkg, cached: false, message: failed.message || 'Не удалось получить данные' };
      }
      if (this._inflight.has(key)) {
        try { return await this._inflight.get(key); } catch (e) {
          return { ok: false, pkg, cached: false, message: String((e && e.message) || e) };
        }
      }
    }
    const promise = this._fetchAndStore(serial, pkg, { refresh }).then(
      (meta) => this._publicMeta(meta),
      (e) => {
        const message = String((e && e.message) || e);
        this._fail.set(key, { ts: Date.now(), message });
        this.log({ level: 'warn', text: 'app-meta ' + pkg + ': ' + message });
        return { ok: false, pkg, cached: false, message };
      }
    );
    this._inflight.set(key, promise);
    try { return await promise; } finally { this._inflight.delete(key); }
  }

  /**
   * Иконка приложения (байты + content-type) или null.
   * @returns {Promise<{buffer:Buffer, type:string}|null>}
   */
  async getIcon(serial, pkg, opts = {}) {
    if (!serial || !validPkg(pkg)) return null;
    const key = serial + '|' + pkg;
    const refresh = !!opts.refresh;
    if (!refresh) {
      const mem = this._icons.get(key);
      if (mem && Date.now() - mem.ts < TTL_MS) return { buffer: mem.buffer, type: mem.type };
    }
    const meta = await this.getMeta(serial, pkg, { refresh });
    if (!meta || !meta.ok || !meta.hasIcon) return null;
    const file = this._findIconFile(serial, pkg, meta.iconType);
    if (!file) {
      // Мета есть, а файла нет — перекачаем один раз.
      if (!refresh) {
        const again = await this.getMeta(serial, pkg, { refresh: true, skipVersionCheck: true });
        if (!again || !again.ok || !again.hasIcon) return null;
        const f2 = this._findIconFile(serial, pkg, again.iconType);
        return f2 ? this._readIcon(f2, key) : null;
      }
      return null;
    }
    return this._readIcon(file, key);
  }

  _readIcon(file, key) {
    try {
      const buffer = fs.readFileSync(file);
      let type = sniffImageType(buffer);
      if (!type) {
        const ext = path.extname(file).slice(1).toLowerCase();
        type = ext === 'webp' ? 'image/webp' : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : 'image/png';
      }
      if (!buffer.length) return null;
      this._icons.set(key, { buffer, type, ts: Date.now() });
      return { buffer, type };
    } catch (_) { return null; }
  }

  _findIconFile(serial, pkg, iconType) {
    const files = this._iconCandidates(serial, pkg);
    if (!files.length) return '';
    const preferredExt = iconType === 'image/webp' ? 'webp' : iconType === 'image/jpeg' ? 'jpg' : iconType === 'image/gif' ? 'gif' : 'png';
    return files.find((f) => f.endsWith('.' + preferredExt)) || files[0];
  }

  _publicMeta(meta) {
    return {
      ok: true,
      pkg: meta.pkg,
      label: meta.label || '',
      versionName: meta.versionName || '',
      versionCode: meta.versionCode || '',
      hasIcon: !!meta.hasIcon,
      iconType: meta.iconType || '',
      cached: !!meta.cached,
      fetchedAt: meta.fetchedAt || 0,
    };
  }

  async _readCached(serial, pkg) {
    const key = serial + '|' + pkg;
    const mem = this._mem.get(key);
    if (mem && Date.now() - mem.fetchedAt < TTL_MS) return mem;
    const file = this._metaFile(serial, pkg);
    let raw;
    try { raw = fs.readFileSync(file, 'utf8'); } catch (_) { return null; }
    let data;
    try { data = JSON.parse(raw); } catch (_) { return null; }
    if (!data || data.pkg !== pkg) return null;
    if (Date.now() - (data.fetchedAt || 0) > TTL_MS) return null;
    this._mem.set(key, data);
    return data;
  }

  _writeMeta(serial, pkg, meta) {
    const file = this._metaFile(serial, pkg);
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = file + '.tmp-' + process.pid;
      fs.writeFileSync(tmp, JSON.stringify(meta), 'utf8');
      fs.renameSync(tmp, file);
    } catch (e) {
      this.log({ level: 'warn', text: 'Не удалось сохранить кэш меты ' + pkg + ': ' + e.message });
    }
    this._mem.set(serial + '|' + pkg, meta);
    this._afterWrite();
  }

  _writeIcon(serial, pkg, buffer, type) {
    const ext = extForType(type);
    const file = this._iconFile(serial, pkg, ext);
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = file + '.tmp-' + process.pid;
      fs.writeFileSync(tmp, buffer);
      fs.renameSync(tmp, file);
      // Убираем иконки с другим расширением от прошлых версий.
      for (const cand of this._iconCandidates(serial, pkg)) {
        if (cand !== file) rmQuiet(cand);
      }
      return file;
    } catch (e) {
      this.log({ level: 'warn', text: 'Не удалось сохранить иконку ' + pkg + ': ' + e.message });
      return '';
    }
  }

  _afterWrite() {
    this._writesSincePrune++;
    if (this._writesSincePrune >= 40) {
      this._writesSincePrune = 0;
      this.prune().catch(() => {});
    }
  }

  // ─── Основной пайплайн ───

  async _fetchAndStore(serial, pkg, opts = {}) {
    const apkPath = await this._apkPath(serial, pkg);
    if (!apkPath) throw new Error('APK пакета не найден на устройстве');
    const tmp = path.join(this.tmpDir, safeName(pkg) + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.apk');
    try {
      await this._withPullSlot(async () => {
        const started = Date.now();
        const pull = await this.adb.pull(serial, apkPath, tmp);
        if (!pull.ok) throw new Error(pull.message || 'Не удалось скачать APK');
        this.log({ level: 'info', text: 'app-meta: ' + pkg + ' — APK ' + Math.round(statSize(tmp) / 1024) + ' КБ за ' + (Date.now() - started) + ' мс' });
      });
      if (!fs.existsSync(tmp) || statSize(tmp) < 1024) throw new Error('Скачанный APK пуст или повреждён');

      const badging = await this.aapt2.dumpBadging(tmp);
      const info = parseBadging(badging.stdout || '');
      if (!info.pkg) {
        throw new Error('aapt2 не смог прочитать манифест' + (badging.stderr ? ': ' + String(badging.stderr).split('\n')[0] : ''));
      }
      const label = info.labelRu || info.label || pkg;
      const versionName = info.versionName || '';
      const deviceVc = (await this._versionCode(serial, pkg)) || '';
      const versionCode = info.versionCode || deviceVc;

      let icon = null;
      try {
        icon = await this._extractIcon(tmp, info);
      } catch (e) {
        this.log({ level: 'warn', text: 'app-meta: иконка ' + pkg + ': ' + e.message });
      }

      let iconType = '';
      let hasIcon = false;
      if (icon && icon.buffer && icon.buffer.length >= ICON_MIN_BYTES) {
        iconType = sniffImageType(icon.buffer);
        if (!iconType) {
          // Неизвестный формат — сохраняем как png только если это точно изображение.
          iconType = '';
        }
        if (iconType) {
          const file = this._writeIcon(serial, pkg, icon.buffer, iconType);
          if (file) {
            hasIcon = true;
            this.log({ level: 'ok', text: 'app-meta: ' + pkg + ' — иконка ' + Math.round(icon.buffer.length / 1024) + ' КБ (' + (icon.source || '') + ')' });
          }
        }
      }

      const meta = {
        v: 1,
        pkg,
        serial,
        label: String(label || pkg).slice(0, 200),
        versionName: String(versionName || '').slice(0, 80),
        versionCode: String(versionCode || ''),
        deviceVc: String(deviceVc || ''),
        hasIcon,
        iconType,
        iconBytes: hasIcon ? statSize(this._iconFile(serial, pkg, extForType(iconType))) : 0,
        fetchedAt: Date.now(),
        source: 'aapt2',
      };
      this._writeMeta(serial, pkg, meta);
      if (hasIcon && opts.storeIcon !== false) {
        // Иконку уже записали; в памяти не держим — экономии памяти ради.
      }
      this._fail.delete(serial + '|' + pkg);
      return meta;
    } finally {
      rmQuiet(tmp);
      this._resMapCache.clear();
    }
  }

  // ─── Извлечение иконки ───

  /** Пытается достать иконку из APK: badging → adaptive XML → сканирование ZIP. */
  async _extractIcon(apk, info) {
    const entries = zip.readZipEntries(apk);
    if (!entries || !entries.length) return null;
    const byName = new Map(entries.map((e) => [e.name, e]));
    const has = (name) => byName.has(name) || byName.has(String(name || '').replace(/\\/g, '/'));
    const get = (name) => byName.get(name) || byName.get(String(name || '').replace(/\\/g, '/'));

    // 1) Иконки из badging, от самой высокой плотности.
    const icons = (info.icons || []).slice().sort((a, b) => (b.dpi || 0) - (a.dpi || 0));
    const seen = new Set();
    const xmlTried = new Set();
    for (const ic of icons) {
      const p = String(ic.path || '').trim();
      if (!p || seen.has(p)) continue;
      seen.add(p);
      if (IMAGE_EXT_RE.test(p) && has(p)) {
        const got = this._readImageEntry(apk, get(p));
        if (got) return got;
        continue;
      }
      if (XML_EXT_RE.test(p) && !xmlTried.has(p)) {
        xmlTried.add(p);
        const got = await this._iconFromAdaptiveXml(apk, p, byName);
        if (got) return got;
      }
    }

    // 2) Иногда путь в badging — XML, а png рядом; 3) полный скан ZIP.
    return this._scanIcon(apk, entries);
  }

  _readImageEntry(apk, entry) {
    if (!entry) return null;
    try {
      if (entry.uncompSize && entry.uncompSize > MAX_ICON_BYTES) return null;
      const buf = zip.readEntryBuffer(apk, entry, MAX_ICON_BYTES);
      if (!buf || buf.length < ICON_MIN_BYTES) return null;
      const type = sniffImageType(buf);
      if (!type) return null;
      return { buffer: buf, type, source: 'badging:' + entry.name };
    } catch (_) { return null; }
  }

  /** Карта ресурсов APK (id → файлы), кэшируется на время обработки. */
  async _resourcesMap(apk) {
    if (this._resMapCache.has(apk)) return this._resMapCache.get(apk);
    const res = await this.aapt2.dumpResources(apk);
    const map = parseResources(res.stdout || '');
    this._resMapCache.set(apk, map);
    return map;
  }

  /** Резолв adaptive-icon XML: xmltree → resource ids → png/webp из APK. */
  async _iconFromAdaptiveXml(apk, xmlPath, byName) {
    const tree = await this.aapt2.dumpXmltree(apk, xmlPath);
    if (tree.code !== 0 && !tree.stdout) return null;
    const sections = parseXmltree(tree.stdout || '');
    const refs = sections.flatMap((s) => s.refs.map((id) => ({ section: s.section, id })));
    const directFiles = sections.flatMap((s) => s.files.map((f) => ({ section: s.section, file: f })));
    if (!refs.length && !directFiles.length) return null;
    let resMap = null;
    try { resMap = await this._resourcesMap(apk); } catch (_) { resMap = null; }

    const found = { foreground: [], background: [], monochrome: [], other: [] };
    const push = (section, candidate) => {
      const key = found[section] ? section : 'other';
      found[key].push(candidate);
    };

    // Прямые пути (редко, но бывает): res/...png в значении атрибута.
    for (const d of directFiles) {
      if (!IMAGE_EXT_RE.test(d.file) || !byName.has(d.file)) continue;
      push(d.section, byName.get(d.file));
    }

    if (resMap) {
      for (const ref of refs) {
        const entries = resMap.get(normalizeResId(ref.id));
        if (!entries) continue;
        for (const ent of entries) {
          if (!ent.file || !IMAGE_EXT_RE.test(ent.file)) continue;
          const ze = byName.get(ent.file);
          if (!ze) continue;
          push(ref.section, ze);
        }
        // Если слой — XML (layer-list/vector), пробуем заглянуть внутрь (1 уровень).
        if (!entries.some((e) => e.file && IMAGE_EXT_RE.test(e.file))) {
          const xmlLayer = entries.find((e) => e.file && XML_EXT_RE.test(e.file));
          if (xmlLayer) {
            try {
              const nested = await this._iconFromAdaptiveXml(apk, xmlLayer.file, byName);
              if (nested) return nested;
            } catch (_) {}
          }
        }
      }
    }

    const order = ['foreground', 'background', 'monochrome', 'other'];
    for (const section of order) {
      const list = found[section] || [];
      if (!list.length) continue;
      // Выбираем самую плотную и самую крупную версию.
      list.sort((a, b) => {
        const da = densityOf((a.name.match(/(?:^|\/)([a-z]+dpi)/i) || [])[1] || '');
        const db = densityOf((b.name.match(/(?:^|\/)([a-z]+dpi)/i) || [])[1] || '');
        if (da !== db) return db - da;
        return (b.uncompSize || 0) - (a.uncompSize || 0);
      });
      for (const entry of list) {
        const got = this._readImageEntry(apk, entry);
        if (got) { got.source = 'adaptive:' + section + ':' + entry.name; return got; }
      }
    }
    return null;
  }

  /** Последний шанс: сканируем ZIP-оглавление в поисках иконки. */
  _scanIcon(apk, entries) {
    const images = entries.filter((e) => !e.isDir && IMAGE_EXT_RE.test(e.name) && (e.uncompSize || 0) >= ICON_MIN_BYTES);
    if (!images.length) return null;
    const densityScore = (name) => {
      const m = name.match(/res\/(?:mipmap|drawable)-(?:anydpi|nodpi|[a-z]+dpi)(?:-v\d+)?\//i) || name.match(/(?:mipmap|drawable)-([a-z]+dpi)/i);
      const cfg = m ? (m[1] || '') : '';
      return densityOf(cfg);
    };
    const rank = (e) => {
      const n = e.name.toLowerCase();
      let score = 0;
      if (/\/ic_launcher(\.|_)/.test(n)) score += 100;
      else if (/\/ic_app(\.|_)/.test(n)) score += 90;
      else if (/\/(ic_|app_?icon|launcher)/.test(n)) score += 50;
      if (/_round/.test(n) || /\/ic_launcher_round/.test(n)) score -= 15;
      if (/background/.test(n)) score -= 25;
      if (/foreground/.test(n)) score += 15;
      if (/\/res\/mipmap/.test(n)) score += 30;
      if (/\/res\/drawable/.test(n)) score += 5;
      return { score, density: densityScore(e.name), size: e.uncompSize || 0 };
    };
    const ranked = images
      .map((e) => ({ e, r: rank(e) }))
      .filter((x) => x.r.score >= 30) // только осмысленные имена/каталоги
      .sort((a, b) => {
        if (b.r.score !== a.r.score) return b.r.score - a.r.score;
        if (b.r.density !== a.r.density) return b.r.density - a.r.density;
        return b.r.size - a.r.size;
      });
    // Если по именам ничего не нашли, берём самый крупный mipmap-файл.
    const fallback = images
      .filter((e) => /\/res\/mipmap/.test(e.name.toLowerCase()))
      .sort((a, b) => (b.uncompSize || 0) - (a.uncompSize || 0));
    for (const cand of ranked.concat(fallback.map((e) => ({ e, r: rank(e) })))) {
      const got = this._readImageEntry(apk, cand.e);
      if (got) { got.source = 'zip-scan:' + cand.e.name; return got; }
    }
    return null;
  }

  // ─── Обслуживание кэша ───

  /** Полный размер кэша (мета+иконки) и количество записей. */
  async stats() {
    let bytes = 0;
    let files = 0;
    const walk = (dir) => {
      let list;
      try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
      for (const d of list) {
        const full = path.join(dir, d.name);
        if (d.isDirectory()) walk(full);
        else {
          try { bytes += fs.statSync(full).size; files++; } catch (_) {}
        }
      }
    };
    walk(this.metaDir);
    walk(this.iconDir);
    return { bytes, files, memEntries: this._mem.size, activePulls: this._activePulls };
  }

  /** Очистка старых записей и ограничение размера каталога (LRU по mtime). */
  async prune() {
    const now = Date.now();
    const all = [];
    let total = 0;
    const collect = (dir, kind) => {
      let list;
      try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
      for (const d of list) {
        const full = path.join(dir, d.name);
        if (d.isDirectory()) { collect(full, kind); continue; }
        let st;
        try { st = fs.statSync(full); } catch (_) { continue; }
        total += st.size;
        all.push({ file: full, kind, size: st.size, mtime: st.mtimeMs });
        if (now - st.mtimeMs > TTL_MS) { rmQuiet(full); total -= st.size; all.pop(); }
      }
    };
    collect(this.metaDir, 'meta');
    collect(this.iconDir, 'icon');
    if (total > MAX_CACHE_BYTES) {
      all.sort((a, b) => a.mtime - b.mtime);
      for (const item of all) {
        if (total <= MAX_CACHE_BYTES) break;
        rmQuiet(item.file);
        total -= item.size;
      }
      this.log({ level: 'info', text: 'app-meta: кэш очищен до ' + Math.round(total / 1024 / 1024) + ' МБ' });
    }
    this._cleanTmp();
    return { bytes: total, files: all.length };
  }
}

module.exports = { AppMeta, validPkg, sniffImageType };
