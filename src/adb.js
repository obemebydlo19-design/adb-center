'use strict';

/**
 * ADB Center — слой работы с ADB.
 * Кроссплатформенно: Windows / Linux / macOS.
 * Никаких внешних зависимостей — только child_process + fs.
 */

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const IS_WIN = process.platform === 'win32';

function exe(name) {
  return IS_WIN ? name + '.exe' : name;
}

function normalizeText(s) {
  if (!s) return '';
  return String(s).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

function friendlyError(raw, context) {
  const t = normalizeText(raw).trim();
  const low = t.toLowerCase();
  if (!t) return context ? 'Не удалось выполнить: ' + context : 'Неизвестная ошибка';
  if (low.includes('cannot connect to daemon') || low.includes('daemon not running')) {
    return 'ADB-сервер не запущен. Нажмите «Обновить» — приложение запустит его автоматически.';
  }
  if (low.includes('no devices/emulators found') || low.includes('device not found')) {
    return 'Устройство не найдено. Проверьте кабель или подключение по Wi-Fi.';
  }
  if (low.includes('device offline')) return 'Устройство в состоянии offline. Переподключите его.';
  if (low.includes('device unauthorized') || low.includes('unauthorized')) {
    return 'Устройство не авторизовано: подтвердите запрос отладки на экране устройства.';
  }
  if (low.includes('failed to authenticate') || low.includes('authentication failed')) {
    return 'Ошибка авторизации. Удалите старое сопряжение в «Настройки → Отладка по Wi-Fi» и сопрягитесь заново.';
  }
  if (low.includes('unable to connect') || low.includes('cannot connect')) {
    return 'Не удалось подключиться. Проверьте IP/порт, что отладка по Wi-Fi включена, и что устройства в одной сети.';
  }
  if (low.includes('protocol fault') || low.includes('adb server version')) {
    return 'Конфликт версий ADB. Приложение само перезапустит сервер — попробуйте ещё раз.';
  }
  if (low.includes('more than one device')) return 'Подключено несколько устройств — укажите нужное.';
  if (low.includes('permission denied')) return 'Отказано в доступе.';
  return t.split('\n').slice(0, 6).join('\n');
}

/** Запуск внешнего процесса без shell, со сбором вывода и таймаутом. */
function run(bin, args, opts = {}) {
  const timeout = opts.timeout || 20000;
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(bin, args, {
        windowsHide: true,
        cwd: opts.cwd || undefined,
        env: opts.env || process.env,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (e) {
      resolve({ code: -1, stdout: '', stderr: String(e && e.message), spawnError: true });
      return;
    }
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (code, extra) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(Object.assign({ code, stdout: normalizeText(stdout), stderr: normalizeText(stderr) }, extra || {}));
    };
    const timer = setTimeout(() => {
      try { child.kill(); } catch (_) {}
      finish(-2, { timeout: true, stderr: stderr + '\nТаймаут выполнения команды (' + timeout + ' мс)' });
    }, timeout);

    child.stdout.on('data', (d) => { stdout += d.toString('utf8'); if (stdout.length > 4 * 1024 * 1024) stdout = stdout.slice(-4 * 1024 * 1024); });
    child.stderr.on('data', (d) => { stderr += d.toString('utf8'); });
    child.on('error', (e) => finish(-1, { spawnError: true, stderr: stderr + String(e && e.message) }));
    child.on('close', (code) => finish(typeof code === 'number' ? code : -1));
  });
}

/** Запуск внешнего процесса с потоковым выводом (для scrcpy). */
function spawnStream(bin, args, opts = {}) {
  return spawn(bin, args, {
    windowsHide: false,
    cwd: opts.cwd || undefined,
    env: opts.env || process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function splitColumns(line) {
  return line.trim().split(/\s+/);
}

class Adb {
  /**
   * @param {{toolsDir?:string, settings:()=>object, log:Function, onUnauthorized?:Function}} opts
   */
  constructor(opts) {
    this.toolsDir = opts.toolsDir || '';
    this.settings = opts.settings || (() => ({}));
    this.log = opts.log || (() => {});
    this._version = null;
    this._serverStarted = false;
    this._infoCache = new Map();
  }

  get configuredAdbPath() {
    const s = this.settings() || {};
    return s.adbPath && String(s.adbPath).trim() ? String(s.adbPath).trim() : '';
  }

  get adbPath() {
    const configured = this.configuredAdbPath;
    if (configured && fs.existsSync(configured)) return configured;
    const candidates = [
      path.join(this.toolsDir, 'platform-tools', exe('adb')),
      path.join(this.toolsDir, 'scrcpy', exe('adb')),
      path.join(this.toolsDir, exe('adb')),
      path.join(this.toolsDir, 'adb', exe('adb')),
    ];
    for (const c of candidates) {
      try { if (fs.existsSync(c)) return c; } catch (_) {}
    }
    return configured || exe('adb');
  }

  get adbAvailable() {
    try {
      const p = this.adbPath;
      if (path.isAbsolute(p)) return fs.existsSync(p);
      return true; // надеемся на PATH
    } catch (_) { return false; }
  }

  get scrcpyPath() {
    const s = this.settings() || {};
    if (s.scrcpyPath && String(s.scrcpyPath).trim()) {
      const p = String(s.scrcpyPath).trim();
      if (!path.isAbsolute(p) || fs.existsSync(p)) return p;
    }
    const candidates = [
      path.join(this.toolsDir, 'scrcpy', exe('scrcpy')),
      path.join(this.toolsDir, exe('scrcpy')),
    ];
    for (const c of candidates) {
      try { if (fs.existsSync(c)) return c; } catch (_) {}
    }
    return exe('scrcpy');
  }

  get scrcpyAvailable() {
    try {
      const p = this.scrcpyPath;
      return path.isAbsolute(p) ? fs.existsSync(p) : true;
    } catch (_) { return false; }
  }

  scrcpyWorkDir() {
    const p = this.scrcpyPath;
    return path.isAbsolute(p) ? path.dirname(p) : undefined;
  }

  /** Низкоуровневый вызов adb. */
  async call(args, opts = {}) {
    const bin = this.adbPath;
    const started = Date.now();
    this.log({ level: 'cmd', text: 'adb ' + args.join(' ') });
    const res = await run(bin, args, Object.assign({ timeout: 25000 }, opts));
    const ms = Date.now() - started;
    if (res.code !== 0) {
      const msg = friendlyError(res.stderr || res.stdout, 'adb ' + args[0]);
      this.log({ level: 'err', text: 'adb ' + args.join(' ') + ' → ' + msg });
    } else {
      this.log({ level: 'ok', text: 'adb ' + args.join(' ') + ' (' + ms + ' мс)' });
    }
    return res;
  }

  async version() {
    if (this._version) return this._version;
    const res = await run(this.adbPath, ['version'], { timeout: 8000 });
    if (res.code !== 0) {
      this._version = { ok: false, raw: (res.stderr || res.stdout || '').trim() };
      return this._version;
    }
    const raw = res.stdout.trim();
    const m = raw.match(/Android Debug Bridge version ([\d.]+)/);
    this._version = { ok: true, version: m ? m[1] : raw.split('\n')[0], raw };
    return this._version;
  }

  /** Убедиться, что adb-сервер запущен (и перезапустить при рассинхроне). */
  async ensureServer(force = false) {
    if (this._serverStarted && !force) return true;
    const res = await this.call(['start-server'], { timeout: 25000 });
    let ok = res.code === 0;
    if (!ok) {
      await this.call(['kill-server'], { timeout: 12000 });
      const retry = await this.call(['start-server'], { timeout: 25000 });
      ok = retry.code === 0;
    }
    this._serverStarted = ok;
    return ok;
  }

  async restartServer() {
    await this.call(['kill-server'], { timeout: 12000 });
    this._serverStarted = false;
    return this.ensureServer(true);
  }

  /** Список устройств: [{serial, state, model, product, device, transport, isWifi, ip, port}] */
  async devices() {
    if (!this.adbAvailable) return [];
    const res = await this.call(['devices', '-l'], { timeout: 15000 });
    if (!res.stdout) return [];
    const out = normalizeText(res.stdout);
    const lines = out.split('\n').slice(1);
    const list = [];
    for (const line of lines) {
      const t = line.trim();
      if (!t) continue;
      const cols = splitColumns(t);
      if (cols.length < 2) continue;
      const serial = cols[0];
      const state = cols[1];
      const kv = {};
      for (let i = 2; i < cols.length; i++) {
        const [k, ...rest] = cols[i].split(':');
        if (k) kv[k] = rest.join(':');
      }
      const isWifi = serial.includes(':') || /_adb-tls-connect\._tcp$/.test(serial);
      let ip = '', port = '';
      if (isWifi && /^[\d.]+:\d+$/.test(serial)) {
        const p = serial.split(':');
        ip = p[0];
        port = p[1];
      }
      list.push({
        serial,
        state,
        model: kv.model || '',
        product: kv.product || '',
        device: kv.device || '',
        transport: kv.transport_id || '',
        isWifi,
        ip,
        port,
      });
    }
    // Android 11+ при wireless debugging показывает одно и то же устройство дважды:
    // как IP:порт и как mDNS-алиас (adb-...._adb-tls-connect._tcp).
    // Если есть нормальное IP-подключение, алиасы с той же моделью скрываем.
    const aliasRe = /^adb-.+\._adb-tls-(connect|pairing)\._tcp$/;
    const wifiModels = new Set(list.filter((d) => d.isWifi && d.model && !aliasRe.test(d.serial)).map((d) => d.model));
    const deduped = list.filter((d) => {
      if (!aliasRe.test(d.serial)) return true;
      if (!d.model) return true;
      return !wifiModels.has(d.model);
    });
    return deduped;
  }

  async connect(hostPort) {
    const target = String(hostPort).trim();
    if (!target) return { ok: false, message: 'Укажите адрес в формате IP:порт' };
    const res = await this.call(['connect', target], { timeout: 20000 });
    const text = (res.stdout + '\n' + res.stderr).trim();
    const ok = res.code === 0 && /connected to|already connected/i.test(text);
    return {
      ok,
      target,
      message: ok ? 'Подключено: ' + target : friendlyError(text, 'подключение к ' + target),
      raw: text,
    };
  }

  async disconnect(target) {
    const res = await this.call(['disconnect', target], { timeout: 15000 });
    return { ok: res.code === 0, message: (res.stdout || res.stderr).trim() };
  }

  /** Сопряжение по коду (Android 11+): adb pair IP:порт код */
  async pair(hostPort, code) {
    const target = String(hostPort || '').trim();
    const pin = String(code || '').trim();
    if (!target) return { ok: false, message: 'Укажите адрес сопряжения (IP:порт) с экрана «Сопряжение по коду».' };
    if (!/^\d{6}$/.test(pin)) return { ok: false, message: 'Код сопряжения — 6 цифр.' };
    const res = await run(this.adbPath, ['pair', target, pin], { timeout: 35000 });
    const text = normalizeText(res.stdout + '\n' + res.stderr).trim();
    const ok = res.code === 0 && /successfully paired/i.test(text);
    let message;
    if (ok) message = 'Сопряжено с ' + target + '. Теперь подключитесь по IP:порту из строки «IP-адрес и порт» (НЕ порт сопряжения).';
    else if (/unable to pair|failed to authenticate|wrong password/i.test(text)) message = 'Не удалось сопрячься: проверьте код и порт сопряжения (он меняется каждый раз).';
    else message = friendlyError(text, 'сопряжение');
    return { ok, message, raw: text };
  }

  /** mDNS-обнаружение: список сервисов с адресами для подключения и сопряжения. */
  async mdnsServices() {
    const res = await this.call(['mdns', 'services'], { timeout: 12000 });
    const text = normalizeText(res.stdout || res.stderr);
    const connect = [];
    const pairing = [];
    const push = (name, kind, ip, port) => {
      const item = { service: name, ip, port, hostPort: ip + ':' + port };
      if (kind === 'connect') connect.push(item);
      else pairing.push(item);
    };
    for (const line of text.split('\n')) {
      const t = line.trim();
      if (!t) continue;
      // Windows/new adb: "adb-XXXX\t_adb-tls-connect._tcp\t192.168.1.5:37000"
      // другие версии: "adb-XXXX._adb-tls-connect._tcp.\t192.168.1.5:37000"
      let m = t.match(/^(\S+)\s+_adb-tls-(connect|pairing)\._tcp\.?\s+([\d.]+):(\d+)/i);
      if (!m) m = t.match(/^(\S+\._adb-tls-(connect|pairing)\._tcp\.?)\s+([\d.]+):(\d+)/i);
      if (m) push(m[1], m[2].toLowerCase(), m[3], m[4]);
    }
    const uniq = (arr) => {
      const seen = new Set();
      return arr.filter((x) => (seen.has(x.hostPort) ? false : (seen.add(x.hostPort), true)));
    };
    return { connect: uniq(connect), pairing: uniq(pairing), raw: text };
  }

  async shell(serial, command, opts = {}) {
    const res = await this.call(['-s', serial, 'shell', command], Object.assign({ timeout: 25000 }, opts));
    return {
      ok: res.code === 0,
      stdout: res.stdout,
      stderr: res.stderr,
      message: res.code === 0 ? '' : friendlyError(res.stderr || res.stdout, command),
      code: res.code,
    };
  }

  /** Бинарный exec-out (скриншоты и пр.) */
  async execOut(serial, args) {
    return new Promise((resolve) => {
      const child = spawn(this.adbPath, ['-s', serial, 'exec-out'].concat(args), {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      const chunks = [];
      let err = '';
      let settled = false;
      const finish = (obj) => { if (!settled) { settled = true; resolve(obj); } };
      child.stdout.on('data', (d) => chunks.push(d));
      child.stderr.on('data', (d) => { err += d.toString('utf8'); });
      child.on('error', (e) => finish({ ok: false, buffer: Buffer.concat(chunks), stderr: String(e && e.message) }));
      child.on('close', (code) => finish({ ok: code === 0, buffer: Buffer.concat(chunks), stderr: err }));
      setTimeout(() => { try { child.kill(); } catch (_) {} finish({ ok: false, buffer: Buffer.concat(chunks), stderr: err + '\nТаймаут' }); }, 40000);
    });
  }

  async screenshot(serial, outPath) {
    let res = await this.execOut(serial, ['screencap', '-p']);
    let buf = res.buffer;
    if (!buf || buf.length < 200 || (buf[0] !== 0x89 && buf[1] !== 0x50)) {
      // Фолбэк: снять в файл на устройстве и забрать
      const remote = '/sdcard/adbcenter_screenshot.png';
      await this.shell(serial, 'screencap -p ' + remote);
      const tmp = outPath + '.tmp';
      const pull = await this.call(['-s', serial, 'pull', remote, tmp], { timeout: 40000 });
      if (pull.code === 0 && fs.existsSync(tmp)) {
        buf = fs.readFileSync(tmp);
        try { fs.unlinkSync(tmp); } catch (_) {}
      }
      await this.shell(serial, 'rm -f ' + remote);
    }
    if (!buf || buf.length < 200) {
      return { ok: false, message: 'Не удалось получить скриншот. Устройство заблокировано или экран выключен?' };
    }
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, buf);
    return { ok: true, path: outPath, size: buf.length };
  }

  /** Подробная информация об устройстве (кэш 45 секунд). */
  async info(serial, force = false) {
    const cached = this._infoCache.get(serial);
    if (cached && !force && Date.now() - cached.ts < 45000) return cached.info;
    const cmd = [
      'echo @@MODEL', 'getprop ro.product.model',
      'echo @@BRAND', 'getprop ro.product.manufacturer',
      'echo @@DEVICE', 'getprop ro.product.device',
      'echo @@REL', 'getprop ro.build.version.release',
      'echo @@SDK', 'getprop ro.build.version.sdk',
      'echo @@ABI', 'getprop ro.product.cpu.abi',
      'echo @@SERIAL', 'getprop ro.serialno',
      'echo @@NAME', 'settings get global device_name',
      'echo @@SIZE', 'wm size',
      'echo @@DENS', 'wm density',
      'echo @@BAT', 'dumpsys battery',
      'echo @@DF', 'df -k /data',
      'echo @@NET', 'ip -4 -o addr show wlan0 2>/dev/null || ip -4 -o addr show 2>/dev/null',
      'echo @@END',
    ].join('; ');
    const res = await this.shell(serial, cmd, { timeout: 30000 });
    const body = res.stdout || '';
    const pick = (key) => {
      const re = new RegExp('@@' + key + '\\s*\\n([\\s\\S]*?)(?=\\n@@|$)');
      const m = body.match(re);
      return m ? m[1].trim() : '';
    };
    const model = pick('MODEL') || pick('DEVICE') || '';
    const brand = pick('BRAND');
    const rel = pick('REL');
    const sdk = pick('SDK');
    const abi = pick('ABI');
    const serialNo = pick('SERIAL');
    const name = pick('NAME');
    const sizeRaw = pick('SIZE');
    const densRaw = pick('DENS');
    const batRaw = pick('BAT');
    const dfRaw = pick('DF');
    const netRaw = pick('NET');

    const mSize = sizeRaw.match(/(?:Override|Physical) size:\s*(\d+x\d+)/);
    const mDens = densRaw.match(/(?:Override|Physical) density:\s*(\d+)/);
    const batLevel = (batRaw.match(/level:\s*(\d+)/) || [])[1];
    const batStatus = (batRaw.match(/status:\s*(\d+)/) || [])[1];
    const batTemp = (batRaw.match(/temperature:\s*(\d+)/) || [])[1];
    const dfLine = dfRaw.split('\n').find((l) => /\s\/data$/.test(l.trim())) || '';
    const dfCols = dfLine.trim().split(/\s+/);
    let storage = null;
    if (dfCols.length >= 4) {
      const totalKb = parseInt(dfCols[1], 10);
      const usedKb = parseInt(dfCols[2], 10);
      if (!isNaN(totalKb) && !isNaN(usedKb)) {
        storage = { total: totalKb * 1024, used: usedKb * 1024, free: (totalKb - usedKb) * 1024 };
      }
    }
    let ip = '';
    const mIp = netRaw.match(/inet\s+([\d.]+)\//);
    if (mIp) ip = mIp[1];

    const statusMap = { 1: 'Не заряжается', 2: 'Заряжается', 3: 'Разряжается', 4: 'Не заряжается', 5: 'Полный' };
    const info = {
      serial,
      model,
      brand,
      name: name && name !== 'null' ? name : '',
      android: rel,
      sdk,
      abi,
      serialNo,
      resolution: mSize ? mSize[1] : '',
      density: mDens ? mDens[1] : '',
      battery: batLevel ? {
        level: parseInt(batLevel, 10),
        status: statusMap[parseInt(batStatus, 10)] || '',
        temperature: batTemp ? (parseInt(batTemp, 10) / 10).toFixed(1) : '',
      } : null,
      storage,
      ip,
      raw: { sizeRaw, densRaw, netRaw },
    };
    this._infoCache.set(serial, { ts: Date.now(), info });
    return info;
  }

  invalidateInfo(serial) {
    if (serial) this._infoCache.delete(serial);
    else this._infoCache.clear();
  }

  async listPackages(serial, thirdPartyOnly = true) {
    const res = await this.shell(serial, 'pm list packages ' + (thirdPartyOnly ? '-3' : ''));
    const list = (res.stdout || '').split('\n').map((l) => l.trim().replace(/^package:/, '')).filter(Boolean).sort();
    return { ok: res.ok, packages: list };
  }

  async install(serial, apkPath, onLine) {
    return new Promise((resolve) => {
      const child = spawn(this.adbPath, ['-s', serial, 'install', '-r', '-g', apkPath], {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let out = '';
      const onData = (d) => {
        const s = d.toString('utf8');
        out += s;
        if (onLine) s.split('\n').filter(Boolean).forEach((l) => onLine(l.trim()));
      };
      child.stdout.on('data', onData);
      child.stderr.on('data', onData);
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try { child.kill(); } catch (_) {}
        resolve({ ok: false, message: 'Установка тормозит больше 3 минут — отменено.', raw: out });
      }, 180000);
      child.on('close', (code) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        const ok = code === 0 && /success/i.test(out);
        let message = ok ? 'Приложение установлено.' : friendlyError(out, 'установка APK');
        if (/INSTALL_FAILED_ALREADY_EXISTS/i.test(out)) message = 'Приложение уже установлено с другой подписью. Сначала удалите его.';
        if (/INSTALL_FAILED_INSUFFICIENT_STORAGE/i.test(out)) message = 'Недостаточно места на устройстве.';
        if (/INSTALL_FAILED_UPDATE_INCOMPATIBLE/i.test(out)) message = 'Конфликт подписи: удалите старую версию.';
        if (/INSTALL_FAILED_VERSION_DOWNGRADE/i.test(out)) message = 'Установленная версия новее.';
        resolve({ ok, message, raw: out });
      });
      child.on('error', (e) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({ ok: false, message: String(e && e.message), raw: out });
      });
    });
  }

  async uninstall(serial, pkg) {
    const res = await this.call(['-s', serial, 'uninstall', pkg], { timeout: 60000 });
    const text = (res.stdout + res.stderr).trim();
    const ok = res.code === 0 && /success/i.test(text);
    return { ok, message: ok ? 'Приложение удалено: ' + pkg : friendlyError(text, 'удаление ' + pkg), raw: text };
  }

  async push(serial, local, remote) {
    const res = await this.call(['-s', serial, 'push', local, remote], { timeout: 300000 });
    return { ok: res.code === 0, message: res.code === 0 ? 'Файл отправлен: ' + remote : friendlyError(res.stderr || res.stdout, 'отправка файла'), raw: res.stdout + res.stderr };
  }

  async pull(serial, remote, local) {
    const res = await this.call(['-s', serial, 'pull', remote, local], { timeout: 600000 });
    return { ok: res.code === 0, message: res.code === 0 ? 'Файл сохранён: ' + local : friendlyError(res.stderr || res.stdout, 'получение файла'), raw: res.stdout + res.stderr };
  }

  /** Листинг каталога устройства */
  async listDir(serial, dir) {
    const target = dir || '/sdcard';
    const withSlash = target.endsWith('/') ? target : target + '/';
    let res = await this.shell(serial, 'ls -la ' + shellQuoteStr(withSlash), { timeout: 25000 });
    let lines = (res.stdout || '').split('\n');
    let entries = parseLs(lines);
    if (!entries.length) {
      const res2 = await this.shell(serial, 'ls -p ' + shellQuoteStr(target), { timeout: 20000 });
      entries = (res2.stdout || '').split('\n').filter(Boolean).map((name) => {
        const n = name.trim();
        return { name: n, type: n.endsWith('/') ? 'dir' : 'file', size: 0, date: '', perms: '', link: '' };
      });
    }
    entries.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1));
    return { ok: true, path: target, entries };
  }

  async reboot(serial, mode) {
    const args = ['-s', serial, 'reboot'];
    if (mode) args.push(mode);
    const res = await this.call(args, { timeout: 20000 });
    return { ok: res.code === 0, message: res.code === 0 ? 'Команда перезагрузки отправлена' : friendlyError(res.stderr || res.stdout, 'перезагрузка') };
  }

  async keyevent(serial, code) {
    const res = await this.shell(serial, 'input keyevent ' + code);
    return { ok: res.ok, message: res.ok ? 'Клавиша отправлена' : res.message };
  }

  async inputText(serial, text) {
    const escaped = String(text).replace(/ /g, '%s').replace(/([()<>|;&*~"'`$\\])/g, '\\$1');
    const res = await this.shell(serial, 'input text ' + escaped);
    return { ok: res.ok, message: res.ok ? 'Текст введён' : res.message };
  }


  /** Полный список приложений с признаками (системное/отключено/путь к APK). */
  async packagesDetailed(serial) {
    const cmd = [
      'echo @@ALL', 'pm list packages',
      'echo @@THIRD', 'pm list packages -3',
      'echo @@DIS', 'pm list packages -d',
      'echo @@SYS', 'pm list packages -s',
      'echo @@PATHS', 'pm list packages -f',
      'echo @@END',
    ].join('; ');
    const res = await this.shell(serial, cmd, { timeout: 60000 });
    const body = res.stdout || '';
    const pick = (key) => {
      const re = new RegExp('@@' + key + '\\s*\\n([\\s\\S]*?)(?=\\n@@|$)');
      const m = body.match(re);
      return m ? m[1].trim() : '';
    };
    const toSet = (raw) => new Set(raw.split('\n').map((l) => l.trim().replace(/^package:/, '')).filter(Boolean));
    const all = toSet(pick('ALL'));
    const third = toSet(pick('THIRD'));
    const disabled = toSet(pick('DIS'));
    const sys = toSet(pick('SYS'));
    const paths = new Map();
    for (const line of pick('PATHS').split('\n')) {
      const t = line.trim().replace(/^package:/, '');
      const eq = t.lastIndexOf('=');
      if (eq < 0) continue;
      const apk = t.slice(0, eq);
      const pkg = t.slice(eq + 1);
      const isSplit = /split/i.test(apk);
      if (!paths.has(pkg) || (isSplit && !/split/i.test(paths.get(pkg)))) paths.set(pkg, apk);
    }
    const apps = Array.from(all).sort().map((pkg) => ({
      pkg,
      system: sys.has(pkg),
      thirdParty: third.has(pkg),
      enabled: !disabled.has(pkg),
      apkPath: paths.get(pkg) || '',
    }));
    return { ok: res.ok, apps, message: res.ok ? '' : res.message };
  }

  /** Подробности о приложении (dumpsys package). */
  async appDetails(serial, pkg) {
    // __APP_DETAILS_FIXED__
    const res = await this.shell(
      serial,
      "dumpsys package " + pkg + " | grep -m 40 -E 'versionName|versionCode|minSdk|targetSdk|firstInstallTime|lastUpdateTime|dataDir|codePath|pkgFlags'",
      { timeout: 30000 }
    );
    const t = res.stdout || '';
    const pick = (re) => { const m = t.match(re); return m ? m[1].trim() : ''; };
    const perms = await this.shell(serial, 'dumpsys package ' + pkg + ' | grep -c "android.permission."', { timeout: 20000 });
    const permCount = parseInt((perms.stdout || '0').trim(), 10) || 0;
    return {
      ok: res.ok,
      pkg,
      versionName: pick(/versionName=([^\s]+)/),
      versionCode: pick(/versionCode=(\d+)/),
      minSdk: pick(/minSdk=(\d+)/),
      targetSdk: pick(/targetSdk=(\d+)/),
      firstInstallTime: pick(/firstInstallTime=([^\n]+)/),
      lastUpdateTime: pick(/lastUpdateTime=([^\n]+)/),
      dataDir: pick(/dataDir=([^\s]+)/),
      codePath: pick(/codePath=([^\s]+)/),
      flags: pick(/pkgFlags=\[([^\]]*)\]/),
      permissions: permCount,
      message: res.ok ? '' : res.message,
    };
  }

  /** Живые показатели устройства (мониторинг). */
  async stats(serial) {
    const cmd = [
      'echo @@BAT', 'dumpsys battery',
      'echo @@MEM', 'cat /proc/meminfo',
      'echo @@LOAD', 'cat /proc/loadavg; cat /proc/uptime; grep -c processor /proc/cpuinfo',
      'echo @@DF', 'df -k /data',
      'echo @@WIFI', 'ip -4 -o addr show wlan0 2>/dev/null; cmd wifi status 2>/dev/null | head -12',
      'echo @@FW', 'getprop ro.build.version.release; getprop ro.build.version.security_patch; getprop ro.build.display.id; getprop ro.product.model',
      'echo @@END',
    ].join('; ');
    const res = await this.shell(serial, cmd, { timeout: 40000 });
    const body = res.stdout || '';
    const pick = (key) => {
      const re = new RegExp('@@' + key + '\\s*\\n([\\s\\S]*?)(?=\\n@@|$)');
      const m = body.match(re);
      return m ? m[1].trim() : '';
    };
    const bat = pick('BAT');
    const mem = pick('MEM');
    const load = pick('LOAD').split('\n');
    const df = pick('DF');
    const wifi = pick('WIFI');
    const fw = pick('FW').split('\n');
    const num = (re, src) => { const m = (src || '').match(re); return m ? parseFloat(m[1]) : null; };
    const level = num(/level:\s*(\d+)/, bat);
    const temp = num(/temperature:\s*(\d+)/, bat);
    const volt = num(/voltage:\s*(\d+)/, bat);
    const memTotal = num(/MemTotal:\s*(\d+)/, mem);
    const memAvail = num(/MemAvailable:\s*(\d+)/, mem);
    const cores = parseInt(load[2] || '0', 10) || 1;
    const load1 = parseFloat((load[0] || '0').split(' ')[0]) || 0;
    const uptime = parseFloat((load[1] || '0').split(' ')[0]) || 0;
    const dfLine = (df.split('\n').map((l) => l.trim()).filter((l) => l.startsWith('/')).pop() || '').split(/\s+/);
    const dfTotal = dfLine.length >= 4 ? parseInt(dfLine[1], 10) * 1024 : null;
    const dfUsed = dfLine.length >= 4 ? parseInt(dfLine[2], 10) * 1024 : null;
    const ip = (wifi.match(/inet\s+([\d.]+)\//) || [])[1] || '';
    const rssi = num(/RSSI:\s*(-?\d+)/i, wifi);
    return {
      ok: res.ok,
      battery: { level, temperature: temp === null ? null : Math.round(temp) / 10, voltage: volt === null ? null : Math.round(volt) / 1000, health: (bat.match(/health:\s*(\d+)/) || [])[1], status: (bat.match(/status:\s*(\d+)/) || [])[1] },
      memory: { total: memTotal ? memTotal * 1024 : null, available: memAvail ? memAvail * 1024 : null },
      cpu: { load1, cores, usage: Math.min(100, Math.round((load1 / cores) * 100)) },
      storage: { total: dfTotal, used: dfUsed },
      uptime,
      network: { ip, rssi },
      firmware: { android: fw[0] || '', securityPatch: fw[1] || '', buildId: fw[2] || '', model: fw[3] || '' },
      message: res.ok ? '' : res.message,
    };
  }

  /** Прочитать файл с устройства в буфер (галерея, скачивание). */
  async readFile(serial, remote) {
    return await this.execOut(serial, ['cat', remote]);
  }

  async wifiIp(serial) {
    const res = await this.shell(serial, 'ip -4 -o addr show wlan0 2>/dev/null || ip route get 8.8.8.8 2>/dev/null');
    const m = (res.stdout || '').match(/inet\s+([\d.]+)/) || (res.stdout || '').match(/src\s+([\d.]+)/);
    return m ? m[1] : '';
  }
}

function shellQuoteStr(s) {
  return "'" + String(s).replace(/'/g, "'\\''") + "'";
}

function parseLs(lines) {
  const out = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (/^total\s+\d+/.test(line)) continue;
    const m = line.match(/^([bcdlps-][rwxstST-]{9}[+@.]?)\s+(\d+)\s+(\S+)\s+(\S+)\s+(\d+)\s+(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})\s+(.+)$/);
    if (!m) {
      const m2 = line.match(/^([bcdlps-][rwxstST-]{9}[+@.]?)\s+(\d+)\s+(\S+)\s+(\S+)\s+(\d+)\s+(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})\s+(.+)$/);
      if (!m2) continue;
    }
    const mm = m || line.match(/^([bcdlps-][rwxstST-]{9}[+@.]?)\s+(\d+)\s+(\S+)\s+(\S+)\s+(\d+)\s+(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})\s+(.+)$/);
    if (!mm) continue;
    const perms = mm[1];
    const size = parseInt(mm[5], 10) || 0;
    const date = mm[6] + ' ' + mm[7];
    let name = mm[8];
    let link = '';
    const lm = name.match(/^(.*?)\s+->\s+(.*)$/);
    if (lm) { name = lm[1]; link = lm[2]; }
    if (name === '.' || name === '..') continue;
    let type = 'file';
    if (perms.startsWith('d')) type = 'dir';
    else if (perms.startsWith('l')) type = 'link';
    out.push({ name, type, size, date, perms, link });
  }
  return out;
}

module.exports = { Adb, run, spawnStream, friendlyError, normalizeText, shellQuoteStr };
