'use strict';

/* ============================================================
   ADB Center — логика интерфейса
   ============================================================ */

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const api = window.api;

/* Настройка «загружать иконки и названия» хранится в браузере, а не на сервере. */
const APP_META_AUTO_KEY = 'adbcenter.appmeta.auto';
function readAppMetaAuto() {
  try { return localStorage.getItem(APP_META_AUTO_KEY) !== '0'; } catch (_) { return true; }
}
function saveAppMetaAuto(on) {
  try { localStorage.setItem(APP_META_AUTO_KEY, on ? '1' : '0'); } catch (_) {}
}

const S = {
  app: null,
  settings: null,
  devices: [],
  infoBySerial: {},
  infoTs: {},
  selected: null,
  view: 'devices',
  refreshing: false,
  pollTimer: null,
  serverOk: false,
  logsOpen: false,
  unreadLogs: 0,
  recording: new Set(),
  lastSignature: '',
  install: { modal: null, logEl: null, barEl: null },
  termHistory: [],
  termIndex: -1,
  files: { path: '/sdcard', entries: [] },
  drawerTab: 'overview',
  apps: {
    serial: null, list: [], filter: 'all', query: '', selected: new Set(), loaded: false, loading: false,
    byPkg: new Map(), filtered: [],
    meta: new Map(),        // pkg → {loading, loaded, label, hasIcon, iconUrl, versionName, versionCode, error}
    metaQueue: [], metaPumping: false, metaGoal: new Set(), metaAuto: readAppMetaAuto(),
    metaProgressVisible: false,
    debloat: { serial: null, presets: [], loaded: false },
  },
  gallery: { serial: null, path: '/sdcard/DCIM', items: [], visible: 60 },
  monitor: { serial: null, timer: null },
  qr: { timer: null, drawn: false },
};

/* ─── Утилиты ─── */
const esc = (s) => String(s === undefined || s === null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function fmtBytes(n) {
  if (!n && n !== 0) return '—';
  if (n < 1024) return n + ' Б';
  const u = ['КБ', 'МБ', 'ГБ', 'ТБ'];
  let i = -1;
  let v = n;
  do { v /= 1024; i++; } while (v >= 1024 && i < u.length - 1);
  return v.toFixed(v >= 100 ? 0 : 1) + ' ' + u[i];
}

function fmtTime(ts) {
  const d = new Date(ts);
  const p = (x) => String(x).padStart(2, '0');
  return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
}

function platformName() {
  const map = { win32: 'Windows', linux: 'Linux', darwin: 'macOS' };
  return map[S.app?.platform] || S.app?.platform || '—';
}

function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

function saveSettings(patch) {
  S.settings = Object.assign({}, S.settings, patch);
  api.setSettings(patch);
}

/* ─── Тема ─── */
function applyTheme(theme, persist = true) {
  const t = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  if (S.settings) S.settings.theme = t;
  const themeBtn = $('#btnTheme');
  if (themeBtn) themeBtn.innerHTML = `<svg class="icon"><use href="#i-${t === 'dark' ? 'sun' : 'moon'}"/></svg>`;
  $$('#themeSeg button').forEach((b) => b.classList.toggle('active', b.dataset.themeValue === t));
  if (persist) saveSettings({ theme: t });
}

/* ─── Тосты ─── */
function toast(opts) {
  const kind = opts.kind || 'info';
  const icons = { ok: 'i-check', err: 'i-close', warn: 'i-warn', info: 'i-info' };
  const node = document.createElement('div');
  node.className = 'toast ' + kind;
  node.innerHTML = `
    <svg class="icon"><use href="#${icons[kind] || 'i-info'}"/></svg>
    <div class="t-text">${esc(opts.text || '')}${opts.sub ? `<small>${esc(opts.sub)}</small>` : ''}</div>
    <button class="t-close"><svg class="icon" style="width:13px;height:13px"><use href="#i-close"/></svg></button>`;
  $('#toasts').appendChild(node);
  const remove = () => {
    node.classList.add('out');
    setTimeout(() => node.remove(), 260);
  };
  $('.t-close', node).addEventListener('click', remove);
  const ttl = opts.timeout === undefined ? 4200 : opts.timeout;
  if (ttl) setTimeout(remove, ttl);
  // Не больше четырёх одновременно
  const all = $$('#toasts .toast');
  if (all.length > 4) all.slice(0, all.length - 4).forEach((n) => n.remove());
}

/* ─── Журнал ─── */
function appendLog(entry) {
  const body = $('#logsBody');
  const line = document.createElement('div');
  line.className = 'log-line ' + (entry.level || 'info');
  line.innerHTML = `<span class="lt">${fmtTime(entry.t)}</span><span class="lx">${esc(entry.text)}</span>`;
  const nearBottom = body.scrollHeight - body.scrollTop - body.clientHeight < 60;
  body.appendChild(line);
  while (body.childElementCount > 900) body.firstElementChild.remove();
  if (nearBottom) body.scrollTop = body.scrollHeight;
  if (!S.logsOpen) {
    S.unreadLogs++;
    const badge = $('#logBadge');
    badge.textContent = Math.min(99, S.unreadLogs);
    badge.classList.remove('hidden');
  }
}

function setLogsOpen(open) {
  S.logsOpen = open;
  $('#logsPanel').classList.toggle('open', open);
  saveSettings({ logsOpen: open });
  if (open) {
    S.unreadLogs = 0;
    $('#logBadge').classList.add('hidden');
    const body = $('#logsBody');
    body.scrollTop = body.scrollHeight;
  }
}

/* ─── Статус сервера / инструментов ─── */
function setServerState(ok, message) {
  S.serverOk = ok;
  const dot = $('#sbDot');
  dot.className = 'dot ' + (ok ? 'ok pulse' : 'err');
  $('#sbText').textContent = ok ? (message || 'ADB-сервер работает') : (message || 'ADB недоступен');
}

function setToolState(name, ok, version, path) {
  const dot = name === 'adb' ? $('#toolAdbDot') : $('#toolScrcpyDot');
  const ver = name === 'adb' ? $('#toolAdbVer') : $('#toolScrcpyVer');
  const sDot = name === 'adb' ? $('#setAdbDot') : $('#setScrcpyDot');
  const sStatus = name === 'adb' ? $('#setAdbStatus') : $('#setScrcpyStatus');
  const cls = 'dot ' + (ok ? 'ok' : 'err');
  if (dot) dot.className = cls;
  if (sDot) sDot.className = cls;
  if (ver) ver.textContent = ok ? (version || 'ок') : 'нет';
  if (sStatus) sStatus.innerHTML = ok
    ? `<span><em class="tver">${esc(version || 'доступен')}</em> <span class="tpath">${esc(path || '')}</span></span>`
    : '<span>не найден — укажите путь или установите</span>';
}

async function checkTools(showToast = false) {
  const res = await api.checkTools();
  const adbOk = !!(res.adb && res.adb.ok);
  setToolState('adb', adbOk, res.adb?.version || '', S.app?.adbPath || '');
  const scrOk = !!(res.scrcpy && res.scrcpy.ok);
  setToolState('scrcpy', scrOk, res.scrcpy?.version || '', res.scrcpy?.path || '');
  if (showToast) {
    if (adbOk && scrOk) toast({ kind: 'ok', text: 'Инструменты готовы', sub: `adb ${res.adb.version} · scrcpy ${res.scrcpy.version}` });
    else toast({ kind: 'warn', text: 'Не все инструменты найдены', sub: 'Проверьте пути в настройках', timeout: 6000 });
  }
  return res;
}

/* ─── Опрос устройств ─── */
function startPolling() {
  stopPolling();
  const ms = Math.max(1200, Number(S.settings?.refreshMs) || 2500);
  S.pollTimer = setInterval(() => refreshDevices(false), ms);
  refreshDevices(true);
}

function stopPolling() {
  if (S.pollTimer) clearInterval(S.pollTimer);
  S.pollTimer = null;
}

async function refreshDevices(manual) {
  if (S.refreshing) return;
  S.refreshing = true;
  if (manual && S.devices.length === 0) renderSkeleton();
  try {
    const res = await api.listDevices();
    if (!res.ok) {
      setServerState(false, res.message);
      S.devices = [];
      renderDevices();
    } else {
      setServerState(true, 'ADB-сервер работает' + (res.devices.length ? ' · ' + res.devices.length + ' устр.' : ''));
      handleDevices(res.devices);
    }
  } catch (e) {
    setServerState(false, 'Ошибка связи: ' + e.message);
  } finally {
    S.refreshing = false;
  }
}

function handleDevices(list) {
  S.devices = list;
  $('#navCount').textContent = list.length;
  $('#sbDevices').textContent = list.length ? plural(list.length, 'устройство', 'устройства', 'устройств') : 'нет устройств';
  const okCount = list.filter((d) => d.state === 'device').length;
  const sub = $('#devicesSub');
  if (!list.length) {
    sub.textContent = 'Поиск по USB и Wi-Fi · ADB работает, подключите устройство';
  } else {
    const parts = [];
    parts.push(plural(list.length, 'устройство', 'устройства', 'устройств'));
    if (okCount !== list.length) parts.push(okCount + ' активно');
    parts.push('обновлено ' + fmtTime(Date.now()));
    sub.textContent = parts.join(' · ');
  }
  renderDevices();
  // Подгрузка подробностей
  for (const d of list) {
    if (d.state !== 'device') continue;
    const ts = S.infoTs[d.serial] || 0;
    if (!S.infoBySerial[d.serial] || Date.now() - ts > 45000) {
      loadDeviceInfo(d.serial, false);
    }
  }
  if (S.selected) {
    const dev = list.find((d) => d.serial === S.selected);
    if (!dev) closeDrawer();
    else {
      updateDrawerHead(dev);
      const dot = $('#dhDot');
      dot.className = 'dot ' + (dev.state === 'device' ? 'ok' : dev.state === 'unauthorized' ? 'warn' : 'err');
    }
  }
}

function plural(n, one, few, many) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return n + ' ' + one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return n + ' ' + few;
  return n + ' ' + many;
}

async function loadDeviceInfo(serial, force) {
  S.infoTs[serial] = Date.now();
  const res = await api.deviceInfo(serial, !!force);
  if (res.ok) {
    S.infoBySerial[serial] = res.info;
    const card = $(`.device-card[data-serial="${cssEscape(serial)}"]`);
    if (card) updateCardMetrics(card, serial);
    if (S.selected === serial) renderDrawerOverview();
  }
}

function cssEscape(s) {
  return String(s).replace(/["\\]/g, '\\$&');
}

/* ─── Отрисовка карточек ─── */
function renderSkeleton() {
  const grid = $('#devicesGrid');
  grid.innerHTML = Array.from({ length: 3 }, () => '<div class="skeleton"></div>').join('');
}

function deviceLabel(d) {
  const info = S.infoBySerial[d.serial];
  if (d.state === 'unauthorized') return 'Требуется разрешение';
  if (d.state === 'offline') return 'Не в сети';
  if (d.state !== 'device') return 'Недоступно';
  return info?.name || info?.model || d.model || d.serial;
}

function deviceSub(d) {
  const info = S.infoBySerial[d.serial];
  const bits = [];
  if (info?.brand) bits.push(info.brand);
  else if (d.model) bits.push(d.model);
  if (info?.android) bits.push('Android ' + info.android);
  bits.push(d.isWifi ? d.serial : 'USB');
  return bits.filter(Boolean).join(' · ');
}

function stateBadge(d) {
  if (d.state === 'unauthorized') return '<span class="dc-badge unauth">нет доступа</span>';
  if (d.state === 'offline') return '<span class="dc-badge off">offline</span>';
  if (d.state !== 'device') return `<span class="dc-badge off">${esc(d.state)}</span>`;
  if (d.isWifi) return `<span class="dc-badge wifi"><svg class="icon" style="width:11px;height:11px"><use href="#i-wifi"/></svg>Wi-Fi</span>`;
  return `<span class="dc-badge usb"><svg class="icon" style="width:11px;height:11px"><use href="#i-usb"/></svg>USB</span>`;
}

function cardMetricsHtml(d) {
  const info = S.infoBySerial[d.serial];
  const chips = [];
  if (info?.battery && (info.battery.level > 0 || /Заряжа/.test(info.battery.status || ''))) {
    const lvl = info.battery.level;
    chips.push(`<span class="metric ${lvl <= 15 ? 'low' : ''}"><svg class="icon"><use href="#i-battery"/></svg>${lvl}%${info.battery.status === 'Заряжается' ? ' ⚡' : ''}</span>`);
  }
  if (info?.storage) {
    chips.push(`<span class="metric"><svg class="icon"><use href="#i-storage"/></svg>${fmtBytes(info.storage.free)} своб.</span>`);
  }
  if (info?.resolution) chips.push(`<span class="metric">${esc(info.resolution)}</span>`);
  if (info?.abi) chips.push(`<span class="metric">${esc(info.abi)}</span>`);
  if (!chips.length) chips.push('<span class="metric"><svg class="icon"><use href="#i-info"/></svg>загрузка…</span>');
  return chips.join('');
}

function cardActionsHtml(d) {
  if (d.state === 'device') {
    return `<button class="btn primary sm" data-act="mirror"><svg class="icon"><use href="#i-mirror"/></svg>Зеркало</button>
      <button class="btn ghost sm" data-act="open">Подробнее</button>
      <button class="icon-btn" data-act="menu" title="Ещё"><svg class="icon"><use href="#i-dots"/></svg></button>`;
  }
  if (d.state === 'unauthorized') {
    return `<button class="btn ghost sm" data-act="allow">Как разрешить?</button>
      <button class="btn ghost sm" data-act="open">Подробнее</button>`;
  }
  return `<button class="btn ghost sm" data-act="reconnect"><svg class="icon"><use href="#i-refresh"/></svg>Переподключить</button>
    <button class="icon-btn" data-act="menu" title="Ещё"><svg class="icon"><use href="#i-dots"/></svg></button>`;
}

function renderDevices() {
  const grid = $('#devicesGrid');
  const empty = $('#emptyState');
  if (!S.devices.length) {
    grid.innerHTML = '';
    empty.classList.remove('hidden');
    return;
  }
  empty.classList.add('hidden');
  const signature = S.devices.map((d) => d.serial + '|' + d.state).join(';');
  if (signature === S.lastSignature) return;
  S.lastSignature = signature;

  grid.innerHTML = S.devices.map((d, i) => `
    <article class="device-card ${d.state !== 'device' ? 'offline' : ''} ${S.selected === d.serial ? 'selected' : ''}"
             data-serial="${esc(d.serial)}" style="animation-delay:${Math.min(i * 40, 240)}ms">
      <div class="dc-head">
        <span class="dot ${d.state === 'device' ? 'ok pulse' : d.state === 'unauthorized' ? 'warn' : 'err'}"></span>
        <div class="dc-name">${esc(deviceLabel(d))}</div>
        ${stateBadge(d)}
      </div>
      <div class="dc-model">${esc(deviceSub(d))}</div>
      <div class="dc-metrics">${cardMetricsHtml(d)}</div>
      <div class="dc-actions">${cardActionsHtml(d)}</div>
    </article>`).join('');

  grid.querySelectorAll('.device-card').forEach((card) => {
    card.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-act]');
      const serial = card.dataset.serial;
      if (btn) {
        e.stopPropagation();
        handleCardAction(serial, btn.dataset.act, btn);
        return;
      }
      openDrawer(serial);
    });
  });
}

function updateCardMetrics(card, serial) {
  const d = S.devices.find((x) => x.serial === serial);
  if (!d) return;
  const metrics = $('.dc-metrics', card);
  if (metrics) metrics.innerHTML = cardMetricsHtml(d);
  const name = $('.dc-name', card);
  if (name) name.textContent = deviceLabel(d);
  const sub = $('.dc-model', card);
  if (sub) sub.textContent = deviceSub(d);
  const actions = $('.dc-actions', card);
  if (actions) actions.innerHTML = cardActionsHtml(d);
}

async function handleCardAction(serial, act) {
  const d = S.devices.find((x) => x.serial === serial);
  switch (act) {
    case 'mirror':
      await startMirror(serial);
      break;
    case 'open':
      openDrawer(serial);
      break;
    case 'allow':
      showAllowModal();
      break;
    case 'reconnect': {
      const res = await api.connect(serial);
      if (res.ok) { toast({ kind: 'ok', text: 'Подключено', sub: serial }); refreshDevices(true); }
      else toast({ kind: 'err', text: 'Не удалось подключиться', sub: res.message, timeout: 7000 });
      break;
    }
    case 'menu':
      openCardMenu(serial);
      break;
    default:
      break;
  }
}

function openCardMenu(serial) {
  const d = S.devices.find((x) => x.serial === serial);
  closeMenu();
  const menu = document.createElement('div');
  menu.className = 'menu';
  menu.dataset.menu = '1';
  const items = [];
  items.push(`<button data-menu-act="open"><svg class="icon"><use href="#i-info"/></svg>Подробнее</button>`);
  if (d && d.state === 'device') {
    items.push(`<button data-menu-act="mirror"><svg class="icon"><use href="#i-mirror"/></svg>Открыть зеркало</button>`);
    items.push(`<button data-menu-act="apps"><svg class="icon"><use href="#i-apps"/></svg>Приложения</button>`);
    items.push(`<button data-menu-act="gallery"><svg class="icon"><use href="#i-camera"/></svg>Галерея</button>`);
    items.push(`<button data-menu-act="monitor"><svg class="icon"><use href="#i-zap"/></svg>Мониторинг</button>`);
    items.push(`<button data-menu-act="terminal"><svg class="icon"><use href="#i-terminal"/></svg>Терминал</button>`);
  }
  items.push('<div class="menu-sep"></div>');
  if (d && d.isWifi) items.push(`<button data-menu-act="disconnect"><svg class="icon"><use href="#i-link"/></svg>Отключить</button>`);
  items.push(`<button data-menu-act="restart"><svg class="icon"><use href="#i-zap"/></svg>Перезапустить ADB</button>`);
  menu.innerHTML = items.join('');
  document.body.appendChild(menu);

  // Позиция: у правого края карточки
  const card = $(`.device-card[data-serial="${cssEscape(serial)}"]`);
  const r = card ? card.getBoundingClientRect() : { right: window.innerWidth - 200, bottom: 100, top: 100 };
  menu.style.left = Math.min(r.right - 190, window.innerWidth - 210) + 'px';
  menu.style.top = Math.max(54, r.bottom - 10) + 'px';
  if (r.bottom + menu.offsetHeight > window.innerHeight - 40) {
    menu.style.top = Math.max(54, r.top - menu.offsetHeight + 10) + 'px';
  }

  menu.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-menu-act]');
    if (!b) return;
    closeMenu();
    const act = b.dataset.menuAct;
    if (act === 'open') openDrawer(serial);
    else if (act === 'mirror') startMirror(serial);
    else if (act === 'apps') { openDrawer(serial); switchDrawerTab('apps'); }
    else if (act === 'gallery') { openDrawer(serial); switchDrawerTab('gallery'); }
    else if (act === 'monitor') { openDrawer(serial); switchDrawerTab('monitor'); }
    else if (act === 'terminal') { openDrawer(serial); switchDrawerTab('terminal'); }
    else if (act === 'disconnect') {
      const res = await api.disconnect(serial);
      toast({ kind: res.ok ? 'ok' : 'err', text: res.ok ? 'Отключено' : 'Ошибка', sub: serial });
      refreshDevices(true);
    } else if (act === 'restart') {
      const res = await api.restartServer();
      toast({ kind: res.ok ? 'ok' : 'err', text: res.message });
      refreshDevices(true);
    }
  });
}

function closeMenu() {
  $$('[data-menu]').forEach((m) => m.remove());
}

/* ─── Drawer ─── */
function openDrawer(serial) {
  S.selected = serial;
  const d = S.devices.find((x) => x.serial === serial);
  if (!d) return;
  $('#drawer').classList.add('open');
  $('#drawer').setAttribute('aria-hidden', 'false');
  $('#drawerBackdrop').classList.add('show');
  $$('.device-card').forEach((c) => c.classList.toggle('selected', c.dataset.serial === serial));
  updateDrawerHead(d);
  $('#dhDot').className = 'dot ' + (d.state === 'device' ? 'ok' : d.state === 'unauthorized' ? 'warn' : 'err');
  $('#dhMirror').style.display = d.state === 'device' ? '' : 'none';
  renderDrawerOverview();
  switchDrawerTab(S.drawerTab || 'overview');
  if (!S.infoBySerial[serial]) loadDeviceInfo(serial, false);
  if (S.drawerTab === 'files') loadFiles(S.files.path || '/sdcard');
}

function updateDrawerHead(d) {
  const info = S.infoBySerial[d.serial];
  $('#dhName').textContent = info?.name || info?.model || d.model || d.serial;
  const modelBits = [];
  if (info?.brand) modelBits.push(info.brand);
  if (info?.model && info.model !== $('#dhName').textContent) modelBits.push(info.model);
  modelBits.push(d.serial);
  $('#dhModel').textContent = modelBits.join(' · ');
}

function closeDrawer() {
  stopMonitor();
  S.selected = null;
  $('#drawer').classList.remove('open');
  $('#drawer').setAttribute('aria-hidden', 'true');
  $('#drawerBackdrop').classList.remove('show');
  $$('.device-card').forEach((c) => c.classList.remove('selected'));
}

function switchDrawerTab(tab) {
  S.drawerTab = tab;
  $$('#drawerTabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  $$('.pane').forEach((p) => p.classList.toggle('hidden', p.dataset.pane !== tab));
  if (!S.selected) return;
  if (tab === 'files') loadFiles(S.files.path || '/sdcard');
  else if (tab === 'apps') loadApps(false);
  else if (tab === 'gallery') loadGallery(S.gallery.path);
  else if (tab === 'tweaks') loadTweaks();
  if (tab === 'monitor') startMonitor(); else stopMonitor();
}

function renderDrawerOverview() {
  const serial = S.selected;
  if (!serial) return;
  const info = S.infoBySerial[serial];
  const grid = $('#infoGrid');
  if (!info) {
    grid.innerHTML = '<div class="info-item wide"><span class="k">Загрузка</span><span class="v">Получаю данные с устройства…</span></div>';
    return;
  }
  const items = [];
  items.push(['Android', info.android ? info.android + (info.sdk ? ` (SDK ${info.sdk})` : '') : '—']);
  items.push(['Архитектура', info.abi || '—']);
  items.push(['Разрешение', info.resolution || '—']);
  items.push(['Плотность', info.density ? info.density + ' dpi' : '—']);
  if (info.battery && (info.battery.level > 0 || /Заряжа/.test(info.battery.status || ''))) {
    items.push(['Батарея', `${info.battery.level}%${info.battery.status ? ' · ' + info.battery.status : ''}`]);
  }
  items.push(['Модель', info.model || '—']);
  if (info.storage) {
    const usedPct = info.storage.total ? Math.round((info.storage.used / info.storage.total) * 100) : 0;
    items.push(['Память', `${fmtBytes(info.storage.free)} свободно из ${fmtBytes(info.storage.total)}`, usedPct]);
  }
  items.push(['IP-адрес', info.ip || '—']);
  items.push(['Серийный номер', info.serialNo || serial]);
  items.push(['Тип подключения', serial.includes(':') ? 'Wi-Fi' : 'USB']);
  grid.innerHTML = items.map(([k, v, bar]) => `
    <div class="info-item">
      <span class="k">${esc(k)}</span>
      <span class="v">${esc(v)}</span>
      ${bar !== undefined ? `<div class="bar"><i style="width:${bar}%"></i></div>` : ''}
    </div>`).join('');
  updateDrawerHead(S.devices.find((d) => d.serial === serial) || { serial });
}

/* ─── Зеркало ─── */
async function startMirror(serial) {
  const device = S.devices.find((d) => d.serial === serial);
  if (!device || device.state !== 'device') {
    toast({ kind: 'warn', text: 'Устройство не готово', sub: 'Дождитесь подключения или разрешения отладки' });
    return;
  }
  const res = await api.mirrorStart(serial);
  if (res.ok) toast({ kind: 'ok', text: res.message || 'Зеркало запущено' });
  else toast({ kind: 'err', text: 'Зеркало не запустилось', sub: res.message, timeout: 9000 });
}

/* ─── Действия с устройством ─── */
async function runAction(action, payload) {
  if (!S.selected) return;
  const serial = S.selected;
  const res = await api.action(serial, action, payload || {});
  if (res && res.message) {
    toast({ kind: res.ok ? 'ok' : 'err', text: res.message, timeout: res.ok ? 3200 : 7000 });
  }
  if (res && res.output) printTerminal('dim', res.output.slice(0, 8000));
  if (action === 'reboot' || action === 'poweroff') refreshDevices(true);
  if (res && res.ok && (action === 'wifi-adb')) {
    S.settings = await api.getSettings();
    renderKnownDevices();
    refreshDevices(true);
  }
  return res;
}

async function screenshot() {
  if (!S.selected) return;
  const res = await api.screenshot(S.selected);
  if (!res.ok) toast({ kind: 'err', text: res.message });
}

async function toggleRecording(serial) {
  if (S.recording.has(serial)) {
    const res = await api.recordStop(serial);
    S.recording.delete(serial);
    updateRecordButtons();
    toast({ kind: res.ok ? 'ok' : 'err', text: res.message, sub: res.path || '' });
  } else {
    const res = await api.recordStart(serial, { bitrate: 8, timeLimit: 180 });
    if (res.ok) {
      S.recording.add(serial);
      updateRecordButtons();
    }
    toast({ kind: res.ok ? 'ok' : 'err', text: res.message });
  }
}

function updateRecordButtons() {
  $$('[data-quick="record"]').forEach((b) => b.classList.toggle('recording', S.recording.has(S.selected)));
  $$('[data-action="record"] b').forEach((b) => {
    b.textContent = S.recording.has(S.selected) ? 'Остановить запись' : 'Записать видео экрана';
  });
}

async function installApk(serial) {
  const files = await pickFiles('.apk,.xapk,.apks,.apkm,.zip', false);
  if (!files.length) return;
  openInstallModal();
  const up = await api.upload(files[0]);
  if (!up.ok) {
    toast({ kind: 'err', text: 'Не удалось передать APK', sub: up.message, timeout: 8000 });
    closeModal();
    return;
  }
  const res = await api.installApk(serial, up.path);
  if (res.ok) {
    S.apps.loaded = false;
    S.infoTs[serial] = 0;
    if (S.selected === serial) loadDeviceInfo(serial, true);
  } else {
    toast({ kind: 'err', text: 'Установка не удалась', sub: res.message, timeout: 9000 });
  }
}

/* Выбор файлов с компьютера (работает и в оболочке, и в браузере) */
function pickFiles(accept, multiple) {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    if (accept) inp.accept = accept;
    if (multiple) inp.multiple = true;
    inp.style.display = 'none';
    document.body.appendChild(inp);
    let done = false;
    inp.addEventListener('change', () => {
      done = true;
      resolve(Array.from(inp.files || []));
      setTimeout(() => inp.remove(), 100);
    });
    window.addEventListener('focus', function onFocus() {
      setTimeout(() => {
        if (!done) { done = true; resolve([]); inp.remove(); }
      }, 700);
      window.removeEventListener('focus', onFocus);
    }, { once: true });
    inp.click();
  });
}

/* ─── Модальные окна ─── */
let modalStack = 0;

function showModal(opts) {
  const layer = $('#modalLayer');
  layer.classList.add('active');
  layer.innerHTML = '';
  const modal = document.createElement('div');
  modal.className = 'modal ' + (opts.wide ? 'wide' : '');
  modal.innerHTML = `
    <div class="modal-head">
      <div>
        ${opts.iconUrl ? `<div class="modal-icon app-media"><img src="${esc(opts.iconUrl)}" alt="" /></div>` : (opts.icon ? `<div class="modal-icon"><svg class="icon"><use href="#${opts.icon}"/></svg></div>` : '')}
        <h3>${esc(opts.title || '')}</h3>
        ${opts.subtitle ? `<p>${esc(opts.subtitle)}</p>` : ''}
      </div>
      <button class="icon-btn" data-modal-close><svg class="icon"><use href="#i-close"/></svg></button>
    </div>
    <div class="modal-body">${opts.body || ''}</div>
    <div class="modal-foot">
      ${(opts.actions || [{ label: 'Закрыть' }]).map((a, i) => `
        <button class="btn ${a.primary ? 'primary' : 'ghost'} ${a.danger ? 'danger' : ''}" data-modal-action="${i}">${esc(a.label)}</button>`).join('')}
    </div>`;
  layer.appendChild(modal);
  modalStack++;

  const close = () => {
    layer.classList.remove('active');
    layer.innerHTML = '';
    modalStack = Math.max(0, modalStack - 1);
    if (opts.onClose) opts.onClose();
  };
  modal.querySelector('[data-modal-close]').addEventListener('click', close);
  layer.addEventListener('click', (e) => {
    if (e.target === layer) close();
  }, { once: true });
  modal.querySelectorAll('[data-modal-action]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const idx = Number(btn.dataset.modalAction);
      const action = (opts.actions || [])[idx];
      if (!action) { close(); return; }
      if (action.onClick) {
        const keep = await action.onClick(modal, close);
        if (keep !== true) close();
      } else close();
    });
  });
  if (opts.onMount) opts.onMount(modal, close);
  setTimeout(() => {
    const inp = modal.querySelector('input[autofocus], input');
    if (inp) inp.focus();
  }, 60);
  return { modal, close };
}

function closeModal() {
  const layer = $('#modalLayer');
  layer.classList.remove('active');
  layer.innerHTML = '';
  modalStack = 0;
}

/* ─── Модалка: подключение по IP ─── */
function showConnectModal() {
  showModal({
    title: 'Подключить по IP',
    subtitle: 'Android 11+: включите «Отладка по Wi-Fi» и подключитесь по IP:порту из строки «IP-адрес и порт».',
    icon: 'i-link',
    body: `
      <div class="field">
        <label>Адрес устройства</label>
        <input type="text" id="connectAddr" placeholder="192.168.1.50:5555" spellcheck="false" autofocus />
      </div>
      <div class="hint"><svg class="icon"><use href="#i-info"/></svg>
        <span>Порт для подключения — <b>не</b> порт сопряжения. Обычно он указан отдельной строкой в меню отладки по Wi-Fi. При включении «Wi-Fi ADB» порт 5555.</span></div>
      <div id="connectSuggest"></div>`,
    actions: [
      { label: 'Отмена' },
      {
        label: 'Подключить', primary: true, onClick: async (modal) => {
          const addr = modal.querySelector('#connectAddr').value.trim();
          if (!addr) { toast({ kind: 'warn', text: 'Укажите адрес' }); return true; }
          const res = await api.connect(addr.includes(':') ? addr : addr + ':5555');
          if (res.ok) {
            toast({ kind: 'ok', text: 'Подключено', sub: addr });
            S.settings = await api.getSettings();
            renderKnownDevices();
            setTimeout(() => refreshDevices(true), 400);
            return false;
          }
          toast({ kind: 'err', text: 'Не удалось подключиться', sub: res.message, timeout: 8000 });
          return true;
        },
      },
    ],
    onMount: async (modal) => {
      const box = modal.querySelector('#connectSuggest');
      box.innerHTML = '<div class="mdns-empty">Поиск устройств рядом…</div>';
      const res = await api.mdns();
      const list = (res.connect || []);
      if (!list.length) {
        box.innerHTML = '<div class="mdns-empty">В сети ничего не найдено. Введите адрес вручную.</div>';
        return;
      }
      box.innerHTML = `<div class="subsection-title" style="margin-top:6px">Найдено в сети</div>
        <div class="mdns-list">${list.map((x) => `
          <div class="mdns-item"><svg class="icon"><use href="#i-wifi"/></svg><b>${esc(x.hostPort)}</b>
          <button class="btn ghost sm" data-connect="${esc(x.hostPort)}">Подключить</button></div>`).join('')}</div>`;
      box.querySelectorAll('[data-connect]').forEach((b) => {
        b.addEventListener('click', async () => {
          const res2 = await api.connect(b.dataset.connect);
          toast({ kind: res2.ok ? 'ok' : 'err', text: res2.ok ? 'Подключено' : res2.message, sub: b.dataset.connect, timeout: 7000 });
          if (res2.ok) {
            S.settings = await api.getSettings();
            renderKnownDevices();
            setTimeout(() => refreshDevices(true), 400);
            closeModal();
          }
        });
      });
    },
  });
}

/* ─── Модалка: сопряжение по коду ─── */
function showPairModal(prefillAddr) {
  showModal({
    title: 'Сопряжение по Wi-Fi',
    subtitle: 'На устройстве: «Для разработчиков» → «Отладка по Wi-Fi» → «Сопряжение с устройством по коду». Введите показанные адрес и 6-значный код.',
    icon: 'i-wifi',
    wide: false,
    body: `
      <div class="field">
        <label>Адрес сопряжения (IP:порт)</label>
        <input type="text" id="pairAddr" placeholder="192.168.1.50:37123" value="${esc(prefillAddr || '')}" spellcheck="false" autofocus />
      </div>
      <div class="field">
        <label>Код сопряжения</label>
        <input type="text" id="pairCode" placeholder="123456" maxlength="6" inputmode="numeric" spellcheck="false" style="font-family:var(--mono);letter-spacing:3px" />
      </div>
      <div class="hint"><svg class="icon"><use href="#i-info"/></svg>
        <span>Порт сопряжения показывается на экране устройства и меняется каждый раз. После сопряжения подключитесь по другому адресу — «IP-адрес и порт».</span></div>
      <div id="pairSuggest"></div>`,
    actions: [
      { label: 'Отмена' },
      {
        label: 'Сопрячь', primary: true, onClick: async (modal) => {
          const addr = modal.querySelector('#pairAddr').value.trim();
          const code = modal.querySelector('#pairCode').value.trim();
          const res = await api.pair(addr, code);
          if (res.ok) {
            toast({ kind: 'ok', text: 'Сопряжение выполнено', sub: 'Теперь подключитесь по IP:порту', timeout: 7000 });
            return false;
          }
          toast({ kind: 'err', text: 'Сопряжение не удалось', sub: res.message, timeout: 8000 });
          return true;
        },
      },
    ],
    onMount: async (modal) => {
      const box = modal.querySelector('#pairSuggest');
      const res = await api.mdns();
      const list = res.pairing || [];
      if (!list.length) return;
      box.innerHTML = `<div class="subsection-title" style="margin-top:6px">Устройства в режиме сопряжения</div>
        <div class="mdns-list">${list.map((x) => `
          <div class="mdns-item"><svg class="icon"><use href="#i-wifi"/></svg><b>${esc(x.hostPort)}</b>
          <button class="btn ghost sm" data-pair="${esc(x.hostPort)}">Подставить</button></div>`).join('')}</div>`;
      box.querySelectorAll('[data-pair]').forEach((b) => {
        b.addEventListener('click', () => {
          modal.querySelector('#pairAddr').value = b.dataset.pair;
          modal.querySelector('#pairCode').focus();
        });
      });
    },
  });
}

/* ─── Модалка: разрешение отладки ─── */
function showAllowModal() {
  showModal({
    title: 'Разрешите отладку на устройстве',
    subtitle: 'ADB уже видит устройство, но ему нужно разрешение.',
    icon: 'i-warn',
    body: `
      <div class="action-list">
        <div class="action-row" style="cursor:default"><svg class="icon"><use href="#i-check"/></svg><span><b>1. Посмотрите на экран устройства</b><small>Должен появиться диалог «Разрешить отладку по USB?»</small></span></div>
        <div class="action-row" style="cursor:default"><svg class="icon"><use href="#i-check"/></svg><span><b>2. Нажмите «Разрешить»</b><small>Рекомендуется галочка «Всегда разрешать с этого компьютера»</small></span></div>
        <div class="action-row" style="cursor:default"><svg class="icon"><use href="#i-check"/></svg><span><b>3. Если диалога нет</b><small>Отключите и подключите кабель, проверьте «Отладка по USB» в настройках разработчика</small></span></div>
      </div>
      <div class="hint"><svg class="icon"><use href="#i-info"/></svg><span>На некоторых ТВ и приставках диалог не показывается — включите «Отладка по USB» и перезагрузите устройство, либо используйте отладку по Wi-Fi с сопряжением.</span></div>`,
    actions: [
      { label: 'Перезапустить ADB', onClick: async () => { const r = await api.restartServer(); toast({ kind: r.ok ? 'ok' : 'err', text: r.message }); refreshDevices(true); } },
      { label: 'Понятно', primary: true },
    ],
  });
}

function showMdnsModal(onlyPairing) {
  showModal({
    title: 'Поиск по Wi-Fi',
    subtitle: 'Служба mDNS ADB обнаруживает устройства в локальной сети. Для новых устройств сначала нужно сопряжение по коду.',
    icon: 'i-wifi',
    wide: true,
    body: `<div id="mdnsBox"><div class="mdns-empty">Сканирую сеть…</div></div>`,
    actions: [{ label: 'Обновить', onClick: (m, close) => { close(); showMdnsModal(onlyPairing); return true; } }, { label: 'Закрыть', primary: true }],
    onMount: async (modal) => {
      const box = modal.querySelector('#mdnsBox');
      const res = await api.mdns();
      const conn = res.connect || [];
      const pair = res.pairing || [];
      if (!conn.length && !pair.length) {
        box.innerHTML = '<div class="mdns-empty">Ничего не найдено. Убедитесь, что на устройстве включена «Отладка по Wi-Fi» и оба устройства в одной сети.</div>';
        return;
      }
      box.innerHTML = `
        ${conn.length ? `<div class="subsection-title">Готовы к подключению</div>
        <div class="mdns-list">${conn.map((x) => `<div class="mdns-item"><svg class="icon"><use href="#i-wifi"/></svg><b>${esc(x.hostPort)}</b>
          <button class="btn primary sm" data-c="${esc(x.hostPort)}">Подключить</button></div>`).join('')}</div>` : ''}
        ${pair.length ? `<div class="subsection-title" style="margin-top:10px">Ждут сопряжения</div>
        <div class="mdns-list">${pair.map((x) => `<div class="mdns-item"><svg class="icon"><use href="#i-link"/></svg><b>${esc(x.hostPort)}</b>
          <button class="btn ghost sm" data-p="${esc(x.hostPort)}">Сопрячь</button></div>`).join('')}</div>` : ''}
        <div class="hint" style="margin-top:10px"><svg class="icon"><use href="#i-info"/></svg><span>Если устройство не появляется — введите адрес вручную: «Подключить по IP».</span></div>`;
      box.querySelectorAll('[data-c]').forEach((b) => b.addEventListener('click', async () => {
        const r = await api.connect(b.dataset.c);
        toast({ kind: r.ok ? 'ok' : 'err', text: r.ok ? 'Подключено' : r.message, sub: b.dataset.c, timeout: 7000 });
        if (r.ok) { S.settings = await api.getSettings(); renderKnownDevices(); refreshDevices(true); closeModal(); }
      }));
      box.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => { closeModal(); showPairModal(b.dataset.p); }));
    },
  });
}

/* ─── Модалка: приложения ─── */
async function showAppsModal(serial) {
  const box = showModal({
    title: 'Приложения',
    subtitle: 'Сторонние приложения на устройстве',
    icon: 'i-apps',
    wide: true,
    body: `<div class="apps-search"><svg class="icon"><use href="#i-search"/></svg><input type="text" id="appsFilter" placeholder="Поиск по пакету…" /></div>
      <div class="apps-list" id="appsList"><div class="mdns-empty">Загружаю список…</div></div>`,
    actions: [{ label: 'Закрыть', primary: true }],
  });
  const res = await api.packages(serial, true);
  const listEl = box.modal.querySelector('#appsList');
  const filterEl = box.modal.querySelector('#appsFilter');
  const all = res.packages || [];
  if (!all.length) {
    listEl.innerHTML = '<div class="mdns-empty">Сторонних приложений не найдено.</div>';
    return;
  }
  const paint = (q) => {
    const items = all.filter((p) => p.toLowerCase().includes(q.toLowerCase())).slice(0, 200);
    listEl.innerHTML = items.length ? items.map((p) => `
      <div class="app-row"><svg class="icon"><use href="#i-apps"/></svg><span class="pkg">${esc(p)}</span>
        <button class="btn ghost" data-run="${esc(p)}">Запустить</button>
        <button class="btn ghost danger" data-del="${esc(p)}">Удалить</button></div>`).join('')
      : '<div class="mdns-empty">Ничего не найдено</div>';
    listEl.querySelectorAll('[data-run]').forEach((b) => b.addEventListener('click', async () => {
      const r = await api.action(serial, 'open-app', { pkg: b.dataset.run });
      toast({ kind: r.ok ? 'ok' : 'err', text: r.message });
    }));
    listEl.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      const pkg = b.dataset.del;
      showModal({
        title: 'Удалить приложение?',
        subtitle: pkg,
        icon: 'i-trash',
        body: '<p style="margin:0;color:var(--muted);font-size:13px">Пакет будет удалён с устройства. Для системных приложений может потребоваться ADB с правами root.</p>',
        actions: [
          { label: 'Отмена' },
          { label: 'Удалить', danger: true, onClick: async () => {
            const r = await api.uninstall(serial, pkg);
            toast({ kind: r.ok ? 'ok' : 'err', text: r.message, timeout: 6000 });
            closeModal();
            setTimeout(() => showAppsModal(serial), 350);
          } },
        ],
      });
      return false;
    }));
  };
  paint('');
  filterEl.addEventListener('input', () => paint(filterEl.value));
}

/* ─── Модалка: установка APK ─── */
function openInstallModal() {
  const box = showModal({
    title: 'Установка APK',
    subtitle: 'APK / XAPK / APKS / APKM — сплиты под устройство и OBB раскладываются автоматически',
    icon: 'i-upload',
    body: `<div class="progress-wrap"><div class="progress-bar"><i id="installBar"></i></div>
      <div class="progress-log" id="installLog"></div></div>`,
    actions: [],
    onClose: () => { S.install.modal = null; },
  });
  S.install.modal = box.modal;
  S.install.logEl = box.modal.querySelector('#installLog');
  S.install.barEl = box.modal.querySelector('#installBar');
}

/* ─── Терминал ─── */
function printTerminal(kind, text) {
  const out = $('#termOutput');
  const line = document.createElement('div');
  line.className = 'term-line ' + kind;
  line.textContent = text;
  out.appendChild(line);
  out.scrollTop = out.scrollHeight;
}

async function runTerminalCommand(cmd) {
  if (!S.selected || !cmd.trim()) return;
  printTerminal('cmd', '$ ' + cmd);
  const res = await api.shellCmd(S.selected, cmd);
  const text = (res.stdout || '').trim();
  if (text) printTerminal('ok', text);
  if (!res.ok) printTerminal('err', res.message || res.stderr || 'Ошибка');
  if (!text && res.ok) printTerminal('dim', '(пустой вывод)');
}

/* ─── Файлы ─── */
async function loadFiles(path) {
  if (!S.selected) return;
  const serial = S.selected;
  S.files.path = path || '/sdcard';
  $('#filesPath').value = S.files.path;
  const list = $('#filesList');
  list.innerHTML = '<div class="files-empty">Загрузка…</div>';
  const res = await api.files(serial, S.files.path);
  if (!res.ok) {
    list.innerHTML = '<div class="files-empty">Не удалось получить список файлов</div>';
    return;
  }
  const entries = res.entries || [];
  if (!entries.length) {
    list.innerHTML = '<div class="files-empty">Папка пуста</div>';
    return;
  }
  list.innerHTML = entries.map((e) => `
    <div class="file-row ${e.type === 'dir' ? 'dir' : ''}" data-name="${esc(e.name)}" data-type="${esc(e.type)}" title="${esc(e.name)}">
      <span class="ficon"><svg class="icon"><use href="#${e.type === 'dir' ? 'i-folder' : 'i-file'}"/></svg></span>
      <span class="fname">${esc(e.name)}${e.link ? ' → ' + esc(e.link) : ''}</span>
      <span class="fmeta">${e.type === 'dir' ? '' : fmtBytes(e.size)}</span>
      <span class="fmeta">${esc(e.date || '')}</span>
      <span class="frow-actions">
        <button class="icon-btn sm" data-fren="${esc(e.name)}" title="Переименовать"><svg class="icon"><use href="#i-terminal"/></svg></button>
        <button class="icon-btn sm danger" data-fdel="${esc(e.name)}" title="Удалить"><svg class="icon"><use href="#i-trash"/></svg></button>
      </span>
    </div>`).join('');
  list.querySelectorAll('[data-fren], [data-fdel]').forEach((btn) => {
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (btn.dataset.fren) filesRename(btn.dataset.fren);
      else filesDelete(btn.dataset.fdel);
    });
  });
  list.querySelectorAll('.file-row').forEach((row) => {
    row.addEventListener('click', () => {
      const name = row.dataset.name;
      if (row.dataset.type === 'dir') {
        loadFiles(joinPath(S.files.path, name));
      } else {
        downloadRemote(joinPath(S.files.path, name));
      }
    });
  });
}

function joinPath(base, name) {
  if (!base || base === '/') return '/' + name;
  return base.replace(/\/+$/, '') + '/' + name;
}

function parentPath(p) {
  const clean = (p || '/sdcard').replace(/\/+$/, '');
  const idx = clean.lastIndexOf('/');
  if (idx <= 0) return '/';
  return clean.slice(0, idx);
}

async function downloadRemote(remote) {
  if (!S.selected) return;
  const res = await api.pull(S.selected, remote);
  if (!res.ok && res.message) toast({ kind: 'err', text: 'Не удалось скачать', sub: res.message, timeout: 7000 });
}

/* ─── Настройки ─── */
function renderSettings() {
  const s = S.settings || {};
  const setVal = (id, v) => { const el = $(id); if (el) el.value = v === undefined || v === null ? '' : v; };
  const setCheck = (id, v) => { const el = $(id); if (el) el.checked = !!v; };
  setVal('#setAdbPath', s.adbPath);
  setVal('#setScrcpyPath', s.scrcpyPath);
  setVal('#setMirrorSize', s.mirror?.maxSize);
  setVal('#setMirrorBitrate', s.mirror?.bitrate);
  setVal('#setMirrorFps', s.mirror?.fps);
  setVal('#setRefreshMs', s.refreshMs);
  setVal('#setShotDir', s.screenshotDir);
  const inputSel = $('#setMirrorInput');
  if (inputSel) inputSel.value = s.mirror?.keyboard || 'uhid';
  const hwSel = $('#setMirrorHwdec');
  if (hwSel) hwSel.value = s.mirror?.hwdec || 'auto';
  setCheck('#setMirrorNoAudio', s.mirror?.noAudio);
  setCheck('#setMirrorAlwaysOnTop', s.mirror?.alwaysOnTop);
  setCheck('#setMirrorStayAwake', s.mirror?.stayAwake);
  setCheck('#setMirrorTurnOff', s.mirror?.turnScreenOff);
  setCheck('#setAutoReconnect', s.autoReconnect);
  setCheck('#setLogsOpen', s.logsOpen);
  renderKnownDevices();
  if (S.app) {
    $('#aboutVersion').textContent = S.app.version;
    $('#aboutElectron').textContent = 'WebView2 · Node ' + (S.app.node || '');
    $('#aboutPlatform').textContent = platformName() + ' · ' + S.app.arch;
    $('#aboutUserData').textContent = S.app.userData || '';
  }
}

function renderKnownDevices() {
  const box = $('#knownList');
  if (!box) return;
  const list = S.settings?.knownDevices || [];
  if (!list.length) {
    box.innerHTML = '<div class="mdns-empty">Пока пусто. Подключите устройство по Wi-Fi — адрес сохранится для автоподключения.</div>';
    return;
  }
  box.innerHTML = list.map((addr) => `
    <div class="known-item"><svg class="icon"><use href="#i-wifi"/></svg><span>${esc(addr)}</span>
      <button class="icon-btn" data-remove="${esc(addr)}" title="Убрать"><svg class="icon" style="width:13px;height:13px"><use href="#i-close"/></svg></button></div>`).join('');
  box.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', () => {
    const addr = b.dataset.remove;
    S.settings.knownDevices = (S.settings.knownDevices || []).filter((x) => x !== addr);
    saveSettings({ knownDevices: S.settings.knownDevices });
    renderKnownDevices();
  }));
}

function syncSettingsFields() {
  const num = (sel, fallback) => {
    const v = Number($(sel).value);
    return isNaN(v) ? fallback : v;
  };
  saveSettings({
    adbPath: $('#setAdbPath').value.trim(),
    scrcpyPath: $('#setScrcpyPath').value.trim(),
    screenshotDir: $('#setShotDir').value.trim(),
    refreshMs: Math.min(15000, Math.max(1000, num('#setRefreshMs', 2500))),
    autoReconnect: $('#setAutoReconnect').checked,
    mirror: {
      maxSize: num('#setMirrorSize', 1280),
      bitrate: num('#setMirrorBitrate', 8),
      fps: num('#setMirrorFps', 30),
      keyboard: $('#setMirrorInput').value,
      mouse: $('#setMirrorInput').value,
      hwdec: $('#setMirrorHwdec').value,
      noAudio: $('#setMirrorNoAudio').checked,
      alwaysOnTop: $('#setMirrorAlwaysOnTop').checked,
      stayAwake: $('#setMirrorStayAwake').checked,
      turnScreenOff: $('#setMirrorTurnOff').checked,
    },
  });
  appInfoRefresh();
  startPolling();
  checkTools(true);
}

async function appInfoRefresh() {
  const info = await api.appInfo();
  S.app = info;
  setToolState('adb', info.adbAvailable, '', info.adbPath);
  setToolState('scrcpy', info.scrcpyAvailable, '', info.scrcpyPath);
  $('#appVer').textContent = info.version;
  $('#platformName').textContent = platformName();
}

/* ─── Переключение представлений ─── */
function switchView(view) {
  S.view = view;
  $$('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  $('#view-devices').classList.toggle('hidden', view !== 'devices');
  $('#view-settings').classList.toggle('hidden', view !== 'settings');
  if (view === 'settings') renderSettings();
}

/* ─── События ─── */
function bindEvents() {
  // Окно
  if (api.shell) {
    document.body.classList.add('shell');
    const tb = $('#titlebar');
    tb.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (e.target.closest('button')) return;
      api.windowAction('drag');
    });
    tb.addEventListener('dblclick', (e) => {
      if (!e.target.closest('button')) api.windowAction('maximize');
    });
    $('#btnMin').addEventListener('click', () => api.windowAction('minimize'));
    $('#btnMax').addEventListener('click', () => api.windowAction('maximize'));
    $('#btnClose').addEventListener('click', () => api.windowAction('close'));
  } else {
    document.body.classList.add('no-shell');
    ['#btnMin', '#btnMax', '#btnClose'].forEach((sel) => {
      const el = $(sel);
      if (el) el.style.display = 'none';
    });
    $('#btnTheme').style.marginRight = '10px';
  }
  $('#btnTheme').addEventListener('click', () => {
    applyTheme(S.settings?.theme === 'dark' ? 'light' : 'dark');
    toast({ kind: 'info', text: 'Тема: ' + (S.settings.theme === 'dark' ? 'тёмная' : 'светлая'), timeout: 1400 });
  });
  $('#themeSeg').addEventListener('click', (e) => {
    const b = e.target.closest('[data-theme-value]');
    if (!b) return;
    applyTheme(b.dataset.themeValue);
  });

  // Навигация
  $$('.nav-item').forEach((b) => b.addEventListener('click', () => switchView(b.dataset.view)));

  // Устройства
  $('#btnRefresh').addEventListener('click', () => refreshDevices(true));
  $('#btnConnect').addEventListener('click', showConnectModal);
  $('#btnEmptyConnect').addEventListener('click', showConnectModal);
  $('#btnPair').addEventListener('click', () => showPairModal());
  $('#btnEmptyPair').addEventListener('click', () => showPairModal());
  const qrBtn = $('#btnQr');
  if (qrBtn) qrBtn.addEventListener('click', showQrModal);
  $('#btnMdns').addEventListener('click', () => showMdnsModal(false));
  $('#btnEmptyMdns').addEventListener('click', () => showMdnsModal(false));

  // Drawer
  $('#dhClose').addEventListener('click', closeDrawer);
  $('#drawerBackdrop').addEventListener('click', closeDrawer);
  $('#dhMirror').addEventListener('click', () => S.selected && startMirror(S.selected));
  $('#drawerTabs').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-tab]');
    if (b) switchDrawerTab(b.dataset.tab);
  });

  // Быстрые действия
  $('.quick-actions').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-quick]');
    if (!b || !S.selected) return;
    const q = b.dataset.quick;
    if (q === 'apps') { switchDrawerTab('apps'); return; }
    if (q === 'gallery') { switchDrawerTab('gallery'); return; }
    if (q === 'screenshot') await screenshot();
    else if (q === 'record') await toggleRecording(S.selected);
    else if (q === 'install') await installApk(S.selected);
    else if (q === 'wifi-adb') await runAction('wifi-adb');
    else if (q === 'reboot') {
      showModal({
        title: 'Перезагрузить устройство?',
        subtitle: S.selected,
        icon: 'i-refresh',
        body: '<p style="margin:0;color:var(--muted);font-size:13px">Устройство перезагрузится. После загрузки ADB может переподключиться автоматически (по Wi-Fi — не всегда, порт может измениться).</p>',
        actions: [
          { label: 'Отмена' },
          { label: 'Перезагрузить', primary: true, onClick: async () => { await runAction('reboot'); } },
        ],
      });
    } else if (q === 'screen') await runAction('lock');
  });

  // Клавиши
  $('.key-grid').addEventListener('click', (e) => {
    const b = e.target.closest('[data-key]');
    if (!b || !S.selected) return;
    api.shellCmd(S.selected, 'input keyevent ' + b.dataset.key).then((res) => {
      if (!res.ok) toast({ kind: 'err', text: res.message });
    });
  });

  // Текст и ссылки
  $('#btnQuickText').addEventListener('click', async () => {
    const inp = $('#quickTextInput');
    if (!inp.value.trim() || !S.selected) return;
    const res = await api.action(S.selected, 'input-text', { text: inp.value });
    toast({ kind: res.ok ? 'ok' : 'err', text: res.message });
  });
  $('#quickTextInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#btnQuickText').click(); });
  $('#btnQuickUrl').addEventListener('click', async () => {
    const inp = $('#quickUrlInput');
    if (!inp.value.trim() || !S.selected) return;
    const res = await api.action(S.selected, 'open-url', { url: inp.value.trim() });
    toast({ kind: res.ok ? 'ok' : 'err', text: res.message });
  });
  $('#quickUrlInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#btnQuickUrl').click(); });

  // Список действий
  $('.pane[data-pane="actions"]').addEventListener('click', async (e) => {
    const row = e.target.closest('[data-action]');
    if (!row || !S.selected) return;
    const action = row.dataset.action;
    const serial = S.selected;
    if (action === 'screenshot') return screenshot();
    if (action === 'record') return toggleRecording(serial);
    if (action === 'install') return installApk(serial);
    if (action === 'apps') return showAppsModal(serial);
    if (action === 'reboot') {
      showModal({
        title: 'Перезагрузить устройство?', subtitle: serial, icon: 'i-refresh',
        body: '<p style="margin:0;color:var(--muted);font-size:13px">Устройство перезагрузится.</p>',
        actions: [{ label: 'Отмена' }, { label: 'Перезагрузить', primary: true, onClick: async () => { await runAction('reboot'); } }],
      });
      return;
    }
    if (action === 'poweroff') {
      showModal({
        title: 'Выключить устройство?', subtitle: serial, icon: 'i-power',
        body: '<p style="margin:0;color:var(--muted);font-size:13px">Питание будет отключено. Включить можно только физически.</p>',
        actions: [{ label: 'Отмена' }, { label: 'Выключить', danger: true, onClick: async () => { await runAction('poweroff'); } }],
      });
      return;
    }
    if (action === 'rotate') {
      S.rotateDeg = ((S.rotateDeg || 0) + 1) % 4;
      return void runAction('rotate', { degrees: S.rotateDeg });
    }
    if (action === 'brightness') {
      showModal({
        title: 'Яркость экрана', subtitle: 'Уровень 0–255', icon: 'i-sun2',
        body: '<div class="field"><input type="number" id="brightVal" min="0" max="255" value="128" autofocus /></div>',
        actions: [{ label: 'Отмена' }, { label: 'Применить', primary: true, onClick: async (m) => {
          const v = Number(m.querySelector('#brightVal').value);
          await runAction('brightness', { level: v });
        } }],
      });
      return;
    }
    if (action === 'open-app-prompt') {
      showModal({
        title: 'Запустить приложение', subtitle: 'Укажите пакет', icon: 'i-play',
        body: '<div class="field"><input type="text" id="pkgVal" placeholder="com.android.settings" spellcheck="false" autofocus /></div>',
        actions: [{ label: 'Отмена' }, { label: 'Запустить', primary: true, onClick: async (m) => {
          const pkg = m.querySelector('#pkgVal').value.trim();
          if (!pkg) return true;
          const r = await api.action(serial, 'open-app', { pkg });
          toast({ kind: r.ok ? 'ok' : 'err', text: r.message });
        } }],
      });
      return;
    }
    await runAction(action);
  });

  // Терминал
  $('#termForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const inp = $('#termInput');
    const cmd = inp.value;
    if (!cmd.trim()) return;
    S.termHistory.unshift(cmd);
    S.termHistory = S.termHistory.slice(0, 50);
    S.termIndex = -1;
    inp.value = '';
    await runTerminalCommand(cmd);
  });
  $('#termInput').addEventListener('keydown', (e) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (S.termIndex < S.termHistory.length - 1) S.termIndex++;
      e.target.value = S.termHistory[S.termIndex] || '';
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (S.termIndex > 0) S.termIndex--;
      else S.termIndex = -1;
      e.target.value = S.termIndex >= 0 ? (S.termHistory[S.termIndex] || '') : '';
    }
  });
  $('#termPresets').addEventListener('change', (e) => {
    if (!e.target.value) return;
    $('#termInput').value = e.target.value;
    e.target.value = '';
    $('#termInput').focus();
  });

  // Файлы
  $('#filesUp').addEventListener('click', () => loadFiles(parentPath(S.files.path)));
  $('#filesHome').addEventListener('click', () => loadFiles('/sdcard'));
  $('#filesPath').addEventListener('keydown', (e) => { if (e.key === 'Enter') loadFiles(e.target.value.trim()); });
  $('#filesRefresh').addEventListener('click', () => loadFiles(S.files.path));
  const mkdirBtn = $('#filesMkdir');
  if (mkdirBtn) mkdirBtn.addEventListener('click', filesMkdir);
  $('#filesPush').addEventListener('click', async () => {
    if (!S.selected) return;
    const files = await pickFiles('', true);
    if (!files.length) return;
    toast({ kind: 'info', text: 'Отправляю файлов: ' + files.length, timeout: 2200 });
    const paths = [];
    for (const f of files) {
      const up = await api.upload(f);
      if (up.ok) paths.push(up.path);
      else toast({ kind: 'err', text: 'Не удалось передать ' + f.name, sub: up.message, timeout: 6000 });
    }
    if (!paths.length) return;
    const res = await api.push(S.selected, paths, S.files.path);
    toast({ kind: res.ok ? 'ok' : 'err', text: res.ok ? 'Файлы отправлены' : 'Ошибка отправки', sub: res.message, timeout: 6000 });
    if (res.ok) loadFiles(S.files.path);
  });
  $('#filesPullDir').addEventListener('click', async () => {
    if (!S.selected) return;
    const res = await api.pull(S.selected, S.files.path);
    toast({ kind: res.ok ? 'ok' : 'err', text: res.ok ? 'Сохранено в Загрузки' : 'Ошибка', sub: res.ok ? (res.path || '') : res.message, timeout: 7000 });
  });

  // Журнал
  $('#btnLogs').addEventListener('click', () => setLogsOpen(!S.logsOpen));
  $('#btnLogsClose').addEventListener('click', () => setLogsOpen(false));
  $('#btnLogsClear').addEventListener('click', () => { $('#logsBody').innerHTML = ''; });
  $('#btnLogsCopy').addEventListener('click', () => {
    const text = $$('#logsBody .log-line').map((l) => l.textContent).join('\n');
    api.copyText(text).then(() => toast({ kind: 'ok', text: 'Журнал скопирован', timeout: 1600 }));
  });

  // ── Менеджер приложений ──
  const appsQuery = $('#appsQuery');
  if (appsQuery) {
    appsQuery.addEventListener('input', debounce(() => { S.apps.query = appsQuery.value.trim(); renderApps(); }, 200));
  }
  const appsFilter = $('#appsFilter');
  if (appsFilter) appsFilter.addEventListener('change', () => { S.apps.filter = appsFilter.value; renderApps(); });
  const appsRefresh = $('#appsRefresh');
  if (appsRefresh) appsRefresh.addEventListener('click', () => loadApps(true));
  const appsMetaLoad = $('#appsMetaLoad');
  if (appsMetaLoad) appsMetaLoad.addEventListener('click', () => loadAllAppsMeta());
  const appsMetaAuto = $('#appsMetaAuto');
  if (appsMetaAuto) {
    appsMetaAuto.checked = !!S.apps.metaAuto;
    appsMetaAuto.addEventListener('change', () => {
      S.apps.metaAuto = !!appsMetaAuto.checked;
      saveAppMetaAuto(S.apps.metaAuto);
      if (S.apps.metaAuto) scheduleVisibleAppsMeta();
    });
  }
  const appsClearSel = $('#appsClearSel');
  if (appsClearSel) appsClearSel.addEventListener('click', () => { S.apps.selected.clear(); renderApps(); });
  const appsBatch = $('#appsBatch');
  if (appsBatch) {
    appsBatch.addEventListener('click', (e) => {
      const b = e.target.closest('[data-batch]');
      if (!b) return;
      const action = b.dataset.batch;
      const pkgs = Array.from(S.apps.selected);
      if (!pkgs.length) return;
      if (action === 'export') { exportApps(pkgs); return; }
      const labels = { disable: 'Отключить выбранные приложения?', enable: 'Включить выбранные приложения?', clear: 'Очистить данные выбранных приложений?', uninstall: 'Удалить выбранные приложения?' };
      runAppAction(pkgs, action, labels[action] || '');
    });
  }
  const appsManager = $('#appsManager');
  if (appsManager) {
    appsManager.addEventListener('change', (e) => {
      const cb = e.target.closest('[data-check]');
      if (!cb) return;
      const pkg = cb.dataset.check;
      if (cb.checked) S.apps.selected.add(pkg); else S.apps.selected.delete(pkg);
      updateAppsBatch();
    });
    appsManager.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-app-act]');
      if (!btn) return;
      const item = btn.closest('.app-item');
      if (!item) return;
      const pkg = item.dataset.pkg;
      const act = btn.dataset.appAct;
      if (act === 'details') return showAppDetails(pkg);
      if (act === 'uninstall') return runAppAction([pkg], 'uninstall', 'Удалить приложение?');
      if (act === 'clear') return runAppAction([pkg], 'clear', 'Очистить данные приложения?');
      doAppAction([pkg], act);
    });
  }

  // ── Галерея ──
  const galleryGrid = $('#galleryGrid');
  if (galleryGrid) {
    const gp = $('#galleryPath');
    const up = $('#galleryUp');
    const rf = $('#galleryRefresh');
    if (gp) gp.addEventListener('keydown', (e) => { if (e.key === 'Enter') loadGallery(gp.value.trim()); });
    if (up) up.addEventListener('click', () => loadGallery(parentPath(S.gallery.path || '/sdcard')));
    if (rf) rf.addEventListener('click', () => loadGallery(S.gallery.path));
    $$('.gchip').forEach((b) => b.addEventListener('click', () => loadGallery(b.dataset.gpath)));
  }

  // ── Твики ──
  const tweaksPane = $('.pane[data-pane="tweaks"]');
  if (tweaksPane) {
    tweaksPane.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-tweak]');
      if (btn) {
        const key = btn.dataset.tweak;
        let value = null;
        if (key === 'size') value = ($('#twSize').value || '').trim();
        else if (key === 'density') value = ($('#twDensity').value || '').trim();
        else if (key === 'refresh') value = ($('#twRefresh').value || '').trim();
        else if (key === 'timeout') value = ($('#twTimeout').value || '').trim();
        if ((key === 'size' || key === 'density' || key === 'refresh' || key === 'timeout') && !value) {
          toast({ kind: 'warn', text: 'Введите значение' });
          return;
        }
        applyTweak(key, value);
        return;
      }
      const anim = e.target.closest('[data-anim]');
      if (anim) {
        $$('#twAnim button').forEach((b) => b.classList.toggle('active', b === anim));
        applyTweak('anim', anim.dataset.anim);
        return;
      }
      const boot = e.target.closest('[data-tweak-action]');
      if (boot) {
        const action = boot.dataset.tweakAction;
        const names = { reboot: 'Перезагрузить устройство?', 'reboot-recovery': 'Перезагрузка в Recovery?', 'reboot-bootloader': 'Перезагрузка в Bootloader/Fastboot?' };
        showModal({
          title: names[action] || action,
          subtitle: S.selected,
          icon: 'i-refresh',
          body: '<p style="margin:0;color:var(--muted);font-size:13px">Устройство перезагрузится. Для режима Bootloader может потребоваться разблокированный загрузчик.</p>',
          actions: [{ label: 'Отмена' }, { label: 'Продолжить', danger: action !== 'reboot', onClick: async () => { applyTweak(action, null); } }],
        });
      }
    });
    tweaksPane.addEventListener('change', (e) => {
      const sw = e.target.closest('[data-tweakkey]');
      if (!sw) return;
      applyTweak(sw.dataset.tweakkey, sw.checked ? 1 : 0);
    });
  }

  // ── Мониторинг ──
  const monitorRefresh = $('#monitorRefresh');
  if (monitorRefresh) monitorRefresh.addEventListener('click', loadMonitor);

  // Настройки: изменения
  const autoSave = debounce(() => syncSettingsFields(), 500);
  ['#setAdbPath', '#setScrcpyPath', '#setMirrorSize', '#setMirrorBitrate', '#setMirrorFps', '#setRefreshMs', '#setShotDir'].forEach((sel) => {
    $(sel).addEventListener('change', autoSave);
  });
  ['#setMirrorNoAudio', '#setMirrorAlwaysOnTop', '#setMirrorStayAwake', '#setMirrorTurnOff', '#setAutoReconnect'].forEach((sel) => {
    $(sel).addEventListener('change', autoSave);
  });
  $('#setMirrorInput').addEventListener('change', autoSave);
  $('#setMirrorHwdec').addEventListener('change', autoSave);
  $('#setLogsOpen').addEventListener('change', (e) => setLogsOpen(e.target.checked));

  $('#btnCheckTools').addEventListener('click', () => checkTools(true));
  $('#btnCheckTools2').addEventListener('click', () => checkTools(true));
  $('#btnRestartAdb').addEventListener('click', async () => {
    const r = await api.restartServer();
    toast({ kind: r.ok ? 'ok' : 'err', text: r.message });
    refreshDevices(true);
  });
  $('#btnToolsHint').addEventListener('click', async () => {
    const hint = await api.toolsHint();
    showModal({
      title: 'Инструменты на Linux',
      subtitle: 'Приложение работает на Linux, но adb и scrcpy должны быть установлены в системе.',
      icon: 'i-terminal',
      body: `<div class="hint"><svg class="icon"><use href="#i-info"/></svg><span>${esc(hint.text)}</span></div>
        ${hint.cmd ? `<div class="field"><label>Команда</label><input type="text" value="${esc(hint.cmd)}" readonly style="font-family:var(--mono)" /></div>` : ''}`,
      actions: [
        { label: 'Копировать', onClick: async () => { if (hint.cmd) { await api.copyText(hint.cmd); toast({ kind: 'ok', text: 'Команда скопирована', timeout: 1500 }); } return true; } },
        { label: 'Понятно', primary: true },
      ],
    });
  });
  $('#btnOpenUserData').addEventListener('click', () => api.openPath(S.app.userData));
  const privacyDir = $('#privacyDataDir');
  if (privacyDir) privacyDir.textContent = S.app.userData || '';
  const btnPrivacyOpen = $('#btnPrivacyOpen');
  if (btnPrivacyOpen) btnPrivacyOpen.addEventListener('click', () => api.openPath(S.app.userData));
  const btnPrivacyClear = $('#btnPrivacyClear');
  if (btnPrivacyClear) btnPrivacyClear.addEventListener('click', () => { $('#logsBody').innerHTML = ''; S.unreadLogs = 0; $('#logBadge').classList.add('hidden'); toast({ kind: 'ok', text: 'Журнал очищен', timeout: 2000 }); });
  $('#btnOpenShots').addEventListener('click', () => api.openPath(S.app.screenshotDir));

  // Глобальные клавиши
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeMenu();
      if (modalStack > 0) closeModal();
      else if ($('#drawer').classList.contains('open')) closeDrawer();
    }
    if (e.key === 'F5') { e.preventDefault(); refreshDevices(true); }
    if (e.key === 'F1') { e.preventDefault(); setLogsOpen(!S.logsOpen); }
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.menu') && !e.target.closest('[data-act="menu"]')) closeMenu();
  });
  window.addEventListener('resize', () => closeMenu());
}

/* ═══════════ Менеджер приложений (как ADB AppControl) ═══════════ */

async function loadApps(force) {
  const serial = S.selected;
  if (!serial) return;
  if (!force && S.apps.serial === serial && S.apps.loaded) { renderApps(); return; }
  if (S.apps.serial !== serial) {
    // Сменилось устройство — названия, иконки и пресеты прошлого устройства неактуальны.
    S.apps.meta.clear();
    S.apps.metaQueue = [];
    S.apps.metaGoal.clear();
    S.apps.metaPumping = false;
    S.apps.metaProgressVisible = false;
    S.apps.debloat = { serial: null, presets: [], loaded: false };
    const prog = $('#appsMetaProgress');
    if (prog) prog.textContent = '';
    renderDebloatPanel();
  }
  S.apps.serial = serial;
  S.apps.loaded = false;
  S.apps.loading = true;
  S.apps.selected.clear();
  $('#appsManager').innerHTML = '<div class="mdns-empty">Загружаю список приложений…</div>';
  const res = await api.apps(serial);
  S.apps.loading = false;
  if (S.apps.serial !== serial) return;
  if (!res.ok) {
    $('#appsManager').innerHTML = '<div class="mdns-empty">Не удалось получить список: ' + esc(res.message || '') + '</div>';
    return;
  }
  S.apps.list = res.apps || [];
  S.apps.loaded = true;
  renderApps();
  loadDebloat(serial);
}

/* ─── Названия и иконки приложений (src/appmeta.js через API) ─── */
const APP_META_AUTO_COUNT = 60;   // сколько видимых строк догружаем автоматически
const APP_META_ALL_LIMIT = 500;   // предел кнопки «Загрузить названия»
const APP_META_BATCH = 5;         // пакетов в одной порции
const APP_META_CONCURRENCY = 2;   // одновременных запросов к серверу

function appMetaInfo(pkg) {
  return S.apps.meta.get(pkg) || null;
}

function appDisplayName(a) {
  const m = appMetaInfo(a.pkg);
  return (m && m.label) || a.pkg;
}

function appInitial(name) {
  const t = String(name || '?').trim();
  return (t.charAt(0) || '?').toUpperCase();
}

function appIconMarkup(a) {
  const m = appMetaInfo(a.pkg);
  const display = appDisplayName(a);
  const img = m && m.hasIcon && m.iconUrl
    ? `<img class="app-icon-img" src="${esc(m.iconUrl)}" alt="" loading="lazy" />`
    : '';
  return `<span class="app-icon"><span class="app-icon-letter">${esc(appInitial(display))}</span>${img}</span>`;
}

function appRowHtml(a) {
  const m = appMetaInfo(a.pkg);
  const label = (m && m.label) || '';
  const version = (m && m.versionName) || '';
  return `
    <div class="app-item ${S.apps.selected.has(a.pkg) ? 'selected' : ''}" data-pkg="${esc(a.pkg)}">
      <input type="checkbox" class="app-check" data-check="${esc(a.pkg)}" ${S.apps.selected.has(a.pkg) ? 'checked' : ''} />
      ${appIconMarkup(a)}
      <div class="app-info">
        <div class="app-label" title="${esc(label || a.pkg)}">${esc(label || a.pkg)}</div>
        <div class="app-pkg" title="${esc(a.pkg)}">${esc(a.pkg)}</div>
        <div class="app-meta">
          <span class="app-badge ${a.system ? 'sys' : 'user'}">${a.system ? 'системное' : 'пользовательское'}</span>
          ${a.enabled ? '' : '<span class="app-badge off">отключено</span>'}
          ${version ? `<span class="app-badge ver">v${esc(version)}</span>` : ''}
          ${m && m.loading ? '<span class="app-badge load" title="Загружаю название…">…</span>' : ''}
          ${m && m.error ? `<span class="app-badge load" title="${esc(m.error)}">без названия</span>` : ''}
        </div>
      </div>
      <div class="app-actions">
        <button class="icon-btn" data-app-act="run" title="Запустить"><svg class="icon"><use href="#i-play"/></svg></button>
        <button class="icon-btn" data-app-act="stop" title="Остановить"><svg class="icon"><use href="#i-stop"/></svg></button>
        <button class="icon-btn" data-app-act="${a.enabled ? 'disable' : 'enable'}" title="${a.enabled ? 'Отключить' : 'Включить'}"><svg class="icon"><use href="#${a.enabled ? 'i-power' : 'i-zap'}"/></svg></button>
        <button class="icon-btn" data-app-act="details" title="Подробнее"><svg class="icon"><use href="#i-info"/></svg></button>
      </div>
    </div>`;
}

/* CSP запрещает inline-обработчики — ошибку загрузки иконки гасим слушателем. */
function wireAppIcon(img) {
  if (!img || img.dataset.wired) return;
  img.dataset.wired = '1';
  img.addEventListener('error', () => { try { img.remove(); } catch (_) {} });
}

function updateAppRow(pkg) {
  const a = S.apps.byPkg.get(pkg);
  const box = $('#appsManager');
  if (!a || !box) return;
  const el = box.querySelector('.app-item[data-pkg="' + cssEscape(pkg) + '"]');
  if (!el) return;
  const holder = document.createElement('div');
  holder.innerHTML = appRowHtml(a).trim();
  const next = holder.firstElementChild;
  if (!next) return;
  el.replaceWith(next);
  next.querySelectorAll('img.app-icon-img').forEach(wireAppIcon);
}

function appsFilteredList() {
  const q = (S.apps.query || '').toLowerCase();
  const decorated = [];
  S.apps.list.forEach((a, index) => {
    const m = appMetaInfo(a.pkg);
    const label = (m && m.label) || '';
    if (q && !a.pkg.toLowerCase().includes(q) && !label.toLowerCase().includes(q)) return;
    if (S.apps.filter === 'user' && a.system) return;
    if (S.apps.filter === 'system' && !a.system) return;
    if (S.apps.filter === 'disabled' && a.enabled) return;
    if (S.apps.filter === 'enabled' && !a.enabled) return;
    decorated.push({ a, index, key: (label || a.pkg).toLocaleLowerCase('ru') });
  });
  // Сортировка по человеческому имени (иначе по пакету), стабильно по исходному порядку.
  decorated.sort((x, y) => {
    const c = x.key.localeCompare(y.key, 'ru');
    return c !== 0 ? c : x.index - y.index;
  });
  return decorated.map((d) => d.a);
}

function renderApps() {
  S.apps.byPkg = new Map(S.apps.list.map((a) => [a.pkg, a]));
  const list = appsFilteredList();
  S.apps.filtered = list;
  $('#appsCount').textContent = list.length + ' из ' + S.apps.list.length;
  const box = $('#appsManager');
  if (!list.length) {
    box.innerHTML = '<div class="mdns-empty">Ничего не найдено</div>';
    updateAppsBatch();
    return;
  }
  box.innerHTML = list.slice(0, APP_META_ALL_LIMIT).map(appRowHtml).join('');
  box.querySelectorAll('img.app-icon-img').forEach(wireAppIcon);
  updateAppsBatch();
  if (S.apps.metaAuto) scheduleVisibleAppsMeta();
}

function scheduleVisibleAppsMeta() {
  const shown = (S.apps.filtered || []).slice(0, APP_META_AUTO_COUNT);
  if (shown.length) queueAppsMeta(shown.map((a) => a.pkg));
}

function queueAppsMeta(pkgs, opts = {}) {
  if (!S.apps.serial || !pkgs || !pkgs.length) return;
  let added = 0;
  for (const pkg of pkgs) {
    if (!pkg) continue;
    const have = S.apps.meta.get(pkg);
    if (have && !(opts.force && have.error)) continue;
    S.apps.meta.set(pkg, { loading: true, loaded: false, label: '', hasIcon: false });
    S.apps.metaGoal.add(pkg);
    S.apps.metaQueue.push(pkg);
    added++;
  }
  if (added) pumpAppsMeta();
}

async function pumpAppsMeta() {
  if (S.apps.metaPumping) return;
  S.apps.metaPumping = true;
  try {
    while (S.apps.metaQueue.length) {
      const batch = [];
      while (batch.length < APP_META_BATCH && S.apps.metaQueue.length) {
        const pkg = S.apps.metaQueue.shift();
        const entry = S.apps.meta.get(pkg);
        if (!entry || !entry.loading) continue;
        batch.push(pkg);
      }
      if (!batch.length) break;
      await runAppMetaPool(batch, APP_META_CONCURRENCY);
      updateAppsMetaProgress();
    }
  } finally {
    S.apps.metaPumping = false;
    updateAppsMetaProgress();
  }
}

async function runAppMetaPool(pkgs, limit) {
  const queue = pkgs.slice();
  const worker = async () => {
    while (queue.length) await loadOneAppMeta(queue.shift());
  };
  const count = Math.min(limit, queue.length);
  const workers = [];
  for (let i = 0; i < count; i++) workers.push(worker());
  await Promise.all(workers);
}

async function loadOneAppMeta(pkg) {
  const serial = S.apps.serial;
  if (!serial) return;
  let res;
  try { res = await api.appMeta(serial, pkg); } catch (e) { res = { ok: false, message: String((e && e.message) || e) }; }
  if (S.apps.serial !== serial) return;
  if (!res || !res.ok) {
    S.apps.meta.set(pkg, {
      loading: false, loaded: false, label: '', hasIcon: false,
      error: (res && res.message) || 'Не удалось получить название',
    });
  } else {
    const versionCode = res.versionCode || '';
    S.apps.meta.set(pkg, {
      loading: false, loaded: true,
      label: res.label || '',
      versionName: res.versionName || '',
      versionCode,
      hasIcon: !!res.hasIcon,
      iconUrl: res.hasIcon ? api.appIconUrl(serial, pkg, versionCode || '1') : '',
      cached: !!res.cached,
    });
  }
  updateAppRow(pkg);
  updateAppsMetaProgress();
}

function updateAppsMetaProgress() {
  const el = $('#appsMetaProgress');
  if (!el) return;
  if (!S.apps.metaProgressVisible) { el.textContent = ''; return; }
  const goal = S.apps.metaGoal;
  let done = 0;
  for (const pkg of goal) {
    const m = S.apps.meta.get(pkg);
    if (m && (m.loaded || m.error)) done++;
  }
  el.textContent = done + '/' + goal.size + (goal.size && done >= goal.size ? ' · готово' : '');
}

function loadAllAppsMeta() {
  if (!S.apps.serial || !S.apps.list.length) {
    toast({ kind: 'warn', text: 'Сначала откройте список приложений устройства' });
    return;
  }
  const source = (S.apps.filtered && S.apps.filtered.length ? S.apps.filtered : S.apps.list)
    .slice(0, APP_META_ALL_LIMIT);
  S.apps.metaProgressVisible = true;
  queueAppsMeta(source.map((a) => a.pkg), { force: true });
  updateAppsMetaProgress();
  if (!S.apps.metaQueue.length && !S.apps.metaPumping) {
    toast({ kind: 'ok', text: 'Названия уже загружены', timeout: 2200 });
  } else {
    toast({ kind: 'info', text: 'Загружаю названия: ' + source.length, timeout: 2200 });
  }
}

function updateAppsBatch() {
  const n = S.apps.selected.size;
  const batch = $('#appsBatch');
  if (batch) batch.classList.toggle('hidden', n === 0);
  const cnt = $('#appsSelectedCount');
  if (cnt) cnt.textContent = n + ' выбрано';
  $$('#appsManager .app-item').forEach((el) => {
    el.classList.toggle('selected', S.apps.selected.has(el.dataset.pkg));
  });
}

async function runAppAction(packages, action, confirmText) {
  const serial = S.selected;
  if (!serial || !packages.length) return;
  if (confirmText) {
    showModal({
      title: confirmText,
      subtitle: packages.length + ' приложени' + (packages.length === 1 ? 'е' : 'й'),
      icon: 'i-warn',
      body: '<p style="margin:0;color:var(--muted);font-size:13px">Действие выполняется на устройстве. Для системных приложений отключение или удаление может повлиять на работу прошивки.</p>',
      actions: [
        { label: 'Отмена' },
        { label: 'Продолжить', danger: action !== 'enable', onClick: async () => { await doAppAction(packages, action); } },
      ],
    });
    return;
  }
  await doAppAction(packages, action);
}

async function doAppAction(packages, action) {
  const serial = S.selected;
  toast({ kind: 'info', text: 'Выполняю: ' + action + '…', timeout: 1800 });
  const res = await api.appAction(serial, packages, action);
  const okCount = (res.results || []).filter((r) => r.ok).length;
  const fail = (res.results || []).filter((r) => !r.ok);
  toast({
    kind: res.ok ? 'ok' : 'warn',
    text: 'Готово: ' + okCount + ' из ' + packages.length,
    sub: fail.length ? fail.slice(0, 2).map((r) => r.pkg + ': ' + r.message).join('; ') : '',
    timeout: 6000,
  });
  S.apps.selected.clear();
  await loadApps(true);
}

/* ─── Экспорт APK (base + splits) ─── */
async function exportApps(pkgs) {
  const serial = S.selected;
  const list = (pkgs || []).filter(Boolean);
  if (!serial || !list.length) return;
  toast({ kind: 'info', text: 'Экспортирую APK: ' + list.length + '…', timeout: 2200 });
  let res;
  try { res = await api.appExport(serial, list); } catch (e) { res = { ok: false, message: String((e && e.message) || e) }; }
  if (res && res.ok) {
    toast({ kind: 'ok', text: 'APK сохранены: ' + list.length, sub: res.dir || '', timeout: 9000 });
    return;
  }
  const failed = ((res && res.items) || []).filter((i) => !(i.files && i.files.length));
  const reason = (res && res.message) || (failed[0] ? failed[0].pkg + ': ' + (failed[0].error || 'ошибка') : '');
  toast({ kind: 'warn', text: 'Не удалось сохранить APK', sub: reason, timeout: 9000 });
}

function showAppDetails(pkg) {
  const serial = S.selected;
  if (!serial) return;
  (async () => {
    let m = S.apps.meta.get(pkg);
    if (!m || !m.loaded) {
      try {
        const r = await api.appMeta(serial, pkg);
        if (r && r.ok) {
          m = {
            loading: false, loaded: true, label: r.label || '', versionName: r.versionName || '',
            versionCode: r.versionCode || '', hasIcon: !!r.hasIcon,
            iconUrl: r.hasIcon ? api.appIconUrl(serial, pkg, r.versionCode || '1') : '',
          };
          S.apps.meta.set(pkg, m);
          updateAppRow(pkg);
        }
      } catch (_) {}
    }
    let d = {};
    try { d = (await api.appDetails(serial, pkg)) || {}; } catch (_) { d = {}; }
    const label = (m && m.label) || pkg;
    const iconUrl = (m && m.hasIcon && m.iconUrl) ? m.iconUrl : '';
    const versionName = d.versionName || (m && m.versionName) || '';
    const versionCode = d.versionCode || (m && m.versionCode) || '';
    const rows = [
      ['Пакет', pkg],
      ['Название', label !== pkg ? label : ''],
      ['Версия', (versionName || '—') + (versionCode ? ' (' + versionCode + ')' : '')],
      ['SDK', (d.minSdk ? 'min ' + d.minSdk : '') + (d.targetSdk ? ' · target ' + d.targetSdk : '')],
      ['Путь', d.codePath || '—'],
      ['Данные', d.dataDir || '—'],
      ['Установлено', d.firstInstallTime || '—'],
      ['Обновлено', d.lastUpdateTime || '—'],
      ['Разрешения', String(d.permissions || 0)],
      ['Флаги', d.flags || '—'],
    ].filter((r) => r[1]);
    showModal({
      title: label,
      subtitle: label !== pkg ? pkg + ' · информация о приложении' : 'Информация о приложении',
      icon: 'i-apps',
      iconUrl,
      wide: true,
      body: rows.map(([k, v]) => `<div class="about-row"><span>${esc(k)}</span><b class="path" style="max-width:70%">${esc(v)}</b></div>`).join('') +
        `<div class="hint" style="margin-top:6px"><svg class="icon"><use href="#i-info"/></svg><span>«Экспорт APK» сохранит установочный файл (base и сплиты) в «Загрузки/ADB Center/APK/&lt;модель&gt;-&lt;дата&gt;/&lt;пакет&gt;».</span></div>`,
      actions: [
        { label: 'Экспорт APK', onClick: async () => { await exportApps([pkg]); return false; } },
        { label: 'Очистить данные', onClick: async () => { await doAppAction([pkg], 'clear'); return false; } },
        { label: 'Удалить', danger: true, onClick: async () => { await doAppAction([pkg], 'uninstall'); return false; } },
        { label: 'Закрыть', primary: true },
      ],
    });
  })();
}

/* ═══════════ Debloat: пресеты отключаемых приложений ═══════════ */

async function loadDebloat(serial) {
  if (!serial) return;
  if (S.apps.debloat.serial === serial && S.apps.debloat.loaded) { renderDebloatPanel(); return; }
  S.apps.debloat.serial = serial;
  S.apps.debloat.loaded = false;
  let res = { ok: false, presets: [] };
  try { res = await api.debloat(serial); } catch (_) {}
  if (S.apps.debloat.serial !== serial) return;
  S.apps.debloat.presets = (res && res.ok && Array.isArray(res.presets)) ? res.presets : [];
  S.apps.debloat.loaded = true;
  renderDebloatPanel();
}

function renderDebloatPanel() {
  const panel = $('#debloatPanel');
  const chips = $('#debloatChips');
  if (!panel || !chips) return;
  // Показываем только пресеты, часть пакетов которых реально установлена на устройстве.
  const presets = (S.apps.debloat.presets || []).filter((p) => p && p.installedCount > 0);
  if (!presets.length) {
    panel.classList.add('hidden');
    chips.innerHTML = '';
    return;
  }
  panel.classList.remove('hidden');
  chips.innerHTML = presets.map((p) => `
    <button class="debloat-chip ${p.level === 'risky' ? 'risky' : ''}" data-preset="${esc(p.id)}" title="${esc(p.description || '')}">
      <span class="debloat-chip-title">${esc(p.title)}</span>
      <span class="debloat-chip-count">${p.installedCount}</span>
    </button>`).join('');
  chips.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = presets.find((p) => p.id === btn.dataset.preset);
      if (preset) showDebloatModal(preset);
    });
  });
}

function showDebloatModal(preset) {
  const serial = S.selected;
  if (!serial) return;
  const installed = (preset.installed || []).slice().sort((a, b) => {
    const ra = a.risky ? 1 : 0;
    const rb = b.risky ? 1 : 0;
    if (ra !== rb) return ra - rb;
    return String(a.title || a.pkg).localeCompare(String(b.title || b.pkg), 'ru');
  });
  const rows = installed.map((it) => `
    <label class="debloat-item">
      <input type="checkbox" class="debloat-check" data-pkg="${esc(it.pkg)}" ${it.risky ? '' : 'checked'} />
      <span class="debloat-item-text">
        <b>${esc(it.title || it.pkg)}</b>
        <small>${esc(it.pkg)}${it.action === 'uninstall' ? ' · можно удалить' : ''}</small>
      </span>
      ${it.risky ? '<span class="app-badge off">рискованно</span>' : ''}
    </label>`).join('');
  showModal({
    title: preset.title || 'Оптимизация',
    subtitle: (preset.installedCount || installed.length) + ' из ' + (preset.totalCount || installed.length) + ' приложений установлено',
    icon: 'i-zap',
    wide: true,
    body: `${preset.description ? `<p class="debloat-desc">${esc(preset.description)}</p>` : ''}
      <div class="hint"><svg class="icon"><use href="#i-info"/></svg><span>Для системных приложений доступно только <b>отключение</b> — это обратимо: включить обратно можно на этой же вкладке. Рискованные пункты не отмечены по умолчанию.</span></div>
      <div class="debloat-list">${rows || '<div class="mdns-empty">Нет установленных пакетов из этого пресета</div>'}</div>`,
    actions: [
      { label: 'Отмена' },
      {
        label: 'Отключить выбранные', primary: true, onClick: async (modal) => {
          const picks = $$('.debloat-check', modal).filter((cb) => cb.checked).map((cb) => cb.dataset.pkg);
          if (!picks.length) {
            toast({ kind: 'warn', text: 'Не выбрано ни одного приложения' });
            return true;
          }
          toast({ kind: 'info', text: 'Отключаю: ' + picks.length + '…', timeout: 2000 });
          let res;
          try { res = await api.appAction(serial, picks, 'disable'); } catch (e) { res = { ok: false, results: [], message: String((e && e.message) || e) }; }
          const results = (res && res.results) || [];
          const okCount = results.filter((r) => r.ok).length;
          const fail = results.filter((r) => !r.ok);
          toast({
            kind: res && res.ok ? 'ok' : 'warn',
            text: 'Отключено: ' + okCount + ' из ' + picks.length,
            sub: fail.length ? fail.slice(0, 2).map((r) => r.pkg + ': ' + r.message).join('; ') : '',
            timeout: 7000,
          });
          S.apps.selected.clear();
          await loadApps(true);
          return false;
        },
      },
    ],
  });
}

/* ═══════════ Галерея ═══════════ */

async function loadGallery(path) {
  const serial = S.selected;
  if (!serial) return;
  S.gallery.serial = serial;
  if (path) S.gallery.path = path;
  if (!S.gallery.path) S.gallery.path = '/sdcard/DCIM';
  $('#galleryPath').value = S.gallery.path;
  $('#galleryGrid').innerHTML = '<div class="mdns-empty gallery-empty">Загрузка…</div>';
  const res = await api.files(serial, S.gallery.path);
  if (!res.ok) {
    $('#galleryGrid').innerHTML = '<div class="mdns-empty gallery-empty">Не удалось открыть папку</div>';
    return;
  }
  const images = (res.entries || []).filter((e) => e.type === 'file' && /\.(jpe?g|png|webp|gif|bmp)$/i.test(e.name));
  S.gallery.items = images;
  S.gallery.visible = 60;
  renderGallery();
}

function renderGallery() {
  const grid = $('#galleryGrid');
  if (!S.gallery.items.length) {
    grid.innerHTML = '<div class="mdns-empty gallery-empty">В этой папке нет изображений. Выберите другую папку.</div>';
    return;
  }
  const serial = S.selected;
  const shown = Math.min(S.gallery.visible || 60, S.gallery.items.length);
  grid.innerHTML = S.gallery.items.slice(0, shown).map((e, i) => {
    const remote = joinPath(S.gallery.path, e.name);
    return `<div class="gallery-item" data-gi="${i}" title="${esc(e.name)}">
      <img loading="lazy" src="${esc(api.fileUrl(serial, remote))}" alt="${esc(e.name)}" />
      <span class="gname">${esc(e.name)}</span>
    </div>`;
  }).join('');
  grid.querySelectorAll('[data-gi]').forEach((el) => {
    el.addEventListener('click', () => openImageViewer(S.gallery.items[Number(el.dataset.gi)]));
  });
  renderGalleryMore();
}

function openImageViewer(entry) {
  if (!entry) return;
  const serial = S.selected;
  const remote = joinPath(S.gallery.path, entry.name);
  showModal({
    title: entry.name,
    subtitle: fmtBytes(entry.size) + ' · ' + S.gallery.path,
    icon: 'i-camera',
    wide: true,
    body: `<div class="image-viewer"><img src="${esc(api.fileUrl(serial, remote))}" alt="${esc(entry.name)}" /></div>`,
    actions: [
      {
        label: 'Скачать на ПК',
        onClick: async () => {
          const r = await api.pull(serial, remote);
          toast({ kind: r.ok ? 'ok' : 'err', text: r.ok ? 'Сохранено на ПК' : 'Не удалось скачать', sub: r.path || r.message || '', timeout: 6000 });
          return false;
        },
      },
      { label: 'Закрыть', primary: true },
    ],
  });
}

/* ═══════════ Твики устройства ═══════════ */

async function loadTweaks() {
  if (!S.selected) return;
  const res = await api.shellCmd(S.selected, [
    'echo @@D', 'wm density',
    'echo @@S', 'wm size',
    'echo @@AN', 'settings get global window_animation_scale',
    'echo @@TO', 'settings get system screen_off_timeout',
    'echo @@RF', 'settings get system peak_refresh_rate',
    'echo @@WF', 'settings get global wifi_on',
    'echo @@BT', 'settings get global bluetooth_on',
    'echo @@AP', 'settings get global airplane_mode_on',
    'echo @@NT', 'cmd uimode night 2>/dev/null',
    'echo @@END',
  ].join('; '), 20000);
  const body = res.stdout || '';
  const pick = (key) => {
    const m = body.match(new RegExp('@@' + key + '\\s*\\n([\\s\\S]*?)(?=\\n@@|$)'));
    return m ? m[1].trim() : '';
  };
  const dens = pick('D').match(/(?:Override|Physical) density:\s*(\d+)/);
  const size = pick('S').match(/(?:Override|Physical) size:\s*(\d+x\d+)/);
  const anim = pick('AN').trim();
  const timeout = pick('TO').trim();
  const refresh = pick('RF').trim();
  if (dens) $('#twDensity').value = dens[1];
  if (size) $('#twSize').value = size[1];
  if (timeout && timeout !== 'null') $('#twTimeout').value = Math.round(parseInt(timeout, 10) / 1000);
  if (refresh && refresh !== 'null') $('#twRefresh').value = refresh;
  $$('#twAnim button').forEach((b) => b.classList.toggle('active', b.dataset.anim === anim));
  const onOff = (val) => val === '1' || /yes|enabled/i.test(val);
  const setSwitch = (key, val) => {
    const el = $(`[data-tweakkey="${key}"]`);
    if (el) el.checked = val;
  };
  setSwitch('wifi', onOff(pick('WF')));
  setSwitch('bt', onOff(pick('BT')));
  setSwitch('airplane', onOff(pick('AP')));
  setSwitch('dark', /yes|enabled/i.test(pick('NT')));
}

async function applyTweak(key, value) {
  if (!S.selected) return;
  const res = await api.tweak(S.selected, key, value);
  toast({ kind: res.ok ? 'ok' : 'err', text: res.ok ? 'Применено: ' + key : 'Не удалось: ' + (res.message || key), timeout: 3500 });
  if (key === 'density' || key === 'size' || key === 'density-reset' || key === 'size-reset' || key === 'refresh' || key === 'timeout') {
    setTimeout(loadTweaks, 700);
  }
  if (key.indexOf('reboot') === 0) refreshDevices(true);
}

/* ═══════════ Мониторинг ═══════════ */

function startMonitor() {
  stopMonitor();
  loadMonitor();
  S.monitor.timer = setInterval(loadMonitor, 3000);
}

function stopMonitor() {
  if (S.monitor.timer) clearInterval(S.monitor.timer);
  S.monitor.timer = null;
}

function fmtUptime(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const parts = [];
  if (d) parts.push(d + ' д');
  if (h) parts.push(h + ' ч');
  parts.push(m + ' мин');
  return parts.join(' ');
}

async function loadMonitor() {
  if (!S.selected) return;
  const serial = S.selected;
  S.monitor.serial = serial;
  const res = await api.stats(serial);
  if (!res.ok) {
    $('#monitorGrid').innerHTML = '<div class="mdns-empty">Нет данных: ' + esc(res.message || '') + '</div>';
    return;
  }
  renderMonitor(res);
}

function monitorCard(kind, title, value, sub, bar, wide) {
  return '<div class="monitor-card' + (wide ? ' wide' : '') + '">' +
    '<div class="mk"><svg class="icon"><use href="#i-' + kind + '"/></svg>' + esc(title) + '</div>' +
    '<div class="mv">' + esc(value) + '</div>' +
    (sub ? '<div class="ms">' + esc(sub) + '</div>' : '') +
    (bar !== null && bar !== undefined ? '<div class="bar"><i style="width:' + Math.max(2, Math.min(100, bar)) + '%"></i></div>' : '') +
    '</div>';
}

function renderMonitor(st) {
  const cards = [];
  const bat = st.battery || {};
  const batStatus = { 1: 'не заряжается', 2: 'заряжается', 3: 'разряжается', 4: 'не заряжается', 5: 'полный' }[String(bat.status)] || '';
  const mem = st.memory || {};
  const stg = st.storage || {};
  const cpu = st.cpu || {};
  const net = st.network || {};
  const fw = st.firmware || {};
  cards.push(monitorCard('battery', 'Батарея', (bat.level || 0) + '%', [batStatus, bat.temperature ? bat.temperature + ' °C' : '', bat.voltage ? bat.voltage + ' В' : ''].filter(Boolean).join(' · '), bat.level || 0));
  if (mem.total) {
    const used = mem.total - mem.available;
    cards.push(monitorCard('storage', 'Оперативная память', fmtBytes(used) + ' / ' + fmtBytes(mem.total), Math.round((used / mem.total) * 100) + '% занято', Math.round((used / mem.total) * 100)));
  }
  if (stg.total) {
    cards.push(monitorCard('files', 'Хранилище', fmtBytes(stg.total - stg.used) + ' свободно', 'из ' + fmtBytes(stg.total), Math.round((stg.used / stg.total) * 100)));
  }
  cards.push(monitorCard('zap', 'Процессор', (cpu.usage || 0) + '%', (cpu.cores || 0) + ' ядер · load ' + (cpu.load1 || 0).toFixed(2), cpu.usage || 0));
  cards.push(monitorCard('wifi', 'Сеть', net.ip || '—', net.rssi ? 'RSSI ' + net.rssi + ' dBm' : '', null));
  cards.push(monitorCard('refresh', 'Время работы', fmtUptime(st.uptime), '', null));
  cards.push(monitorCard('info', 'Прошивка', 'Android ' + (fw.android || '—'), [fw.buildId, fw.securityPatch ? 'патч ' + fw.securityPatch : '', fw.model].filter(Boolean).join(' · '), null, true));
  $('#monitorGrid').innerHTML = cards.join('');
}

/* ═══════════ QR-сопряжение (adb pair --qr) ═══════════ */

function stopQrPolling() {
  if (S.qr.timer) clearInterval(S.qr.timer);
  S.qr.timer = null;
}

function drawQrMatrix(rows) {
  const canvas = $('#qrCanvas');
  if (!canvas || !rows || !rows.length) return;
  const size = rows.length;
  const quiet = 4;
  const total = size + quiet * 2;
  const scale = Math.max(2, Math.floor(300 / total));
  const dim = total * scale;
  canvas.width = dim;
  canvas.height = dim;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, dim, dim);
  ctx.fillStyle = '#000000';
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (rows[y][x] === '1') ctx.fillRect((x + quiet) * scale, (y + quiet) * scale, scale, scale);
    }
  }
}

async function showQrModal() {
  if (!api.qrStart) return;
  const start = await api.qrStart();
  if (!start.ok) {
    toast({ kind: 'err', text: 'QR-сопряжение не запустилось', sub: start.message || 'Проверьте, что установлен свежий adb', timeout: 8000 });
    return;
  }
  S.qr.drawn = false;
  showModal({
    title: 'Сопряжение по QR-коду',
    subtitle: 'На устройстве: «Для разработчиков» → «Отладка по Wi-Fi» → «Сопряжение с устройством по QR-коду». Наведите камеру телефона на код ниже.',
    icon: 'i-qr',
    wide: true,
    body: `<div class="qr-wrap">
        <div class="qr-canvas-wrap"><canvas id="qrCanvas" width="260" height="260"></canvas></div>
        <div class="qr-status" id="qrStatus">Готовлю QR-код…</div>
        <div class="qr-hint">Код действует, пока открыто это окно. Служебное имя и пароль adb создаёт автоматически — их видно только в QR.</div>
      </div>`,
    actions: [{ label: 'Отмена', onClick: async () => { await api.qrStop(); } }],
    onMount: () => startQrPolling(),
    onClose: async () => {
      stopQrPolling();
      await api.qrStop();
    },
  });
}

function startQrPolling() {
  stopQrPolling();
  const tick = async () => {
    if (!$('#qrCanvas')) { stopQrPolling(); return; }
    const st = await api.qrStatus();
    const statusEl = $('#qrStatus');
    if (st.state === 'waiting' || st.state === 'paired') {
      if (st.matrix && !S.qr.drawn) {
        drawQrMatrix(st.matrix);
        S.qr.drawn = true;
        if (statusEl) { statusEl.className = 'qr-status ok'; statusEl.textContent = 'QR готов — отсканируйте камерой телефона'; }
        return;
      }
      if (statusEl) {
        statusEl.className = 'qr-status';
        statusEl.textContent = st.message || 'Ожидаю сканирование…';
      }
    } else if (st.state === 'error') {
      if (statusEl) { statusEl.className = 'qr-status'; statusEl.textContent = 'Ошибка: ' + (st.error || 'adb завершился'); }
    } else if (st.state === 'starting') {
      if (statusEl) { statusEl.className = 'qr-status'; statusEl.textContent = 'Готовлю QR-код…'; }
    }
    if (st.state === 'paired') {
      stopQrPolling();
      if (statusEl) { statusEl.className = 'qr-status ok'; statusEl.textContent = 'Сопряжение выполнено: ' + (st.paired || ''); }
      toast({ kind: 'ok', text: 'Сопряжение по QR выполнено', sub: st.paired || '', timeout: 6000 });
      setTimeout(() => {
        closeModal();
        refreshDevices(true);
      }, 900);
    }
  };
  tick();
  S.qr.timer = setInterval(tick, 900);
}

/* ─── Дополнительные операции с файлами и галереей ─── */

function promptValue(title, label, initial, placeholder) {
  return new Promise((resolve) => {
    let settled = false;
    showModal({
      title,
      icon: 'i-folder',
      body: `<div class="field"><label>${esc(label)}</label>
        <input type="text" id="promptVal" value="${esc(initial || '')}" placeholder="${esc(placeholder || '')}" spellcheck="false" autofocus /></div>`,
      actions: [
        { label: 'Отмена', onClick: () => { settled = true; resolve(null); } },
        { label: 'OK', primary: true, onClick: (m) => { settled = true; const v = m.querySelector('#promptVal').value.trim(); resolve(v || null); } },
      ],
      onClose: () => { if (!settled) resolve(null); },
      onMount: (m) => {
        const inp = m.querySelector('#promptVal');
        inp.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { settled = true; resolve(inp.value.trim() || null); closeModal(); }
        });
      },
    });
  });
}

async function filesMkdir() {
  if (!S.selected) return;
  const name = await promptValue('Новая папка', 'Имя папки', '', 'например, my-backup');
  if (!name) return;
  const res = await api.fileOp(S.selected, 'mkdir', joinPath(S.files.path, name));
  toast({ kind: res.ok ? 'ok' : 'err', text: res.ok ? 'Папка создана' : 'Не удалось: ' + (res.message || ''), timeout: 4000 });
  if (res.ok) loadFiles(S.files.path);
}

async function filesRename(name) {
  if (!S.selected) return;
  const next = await promptValue('Переименовать', 'Новое имя', name, '');
  if (!next || next === name) return;
  const res = await api.fileOp(S.selected, 'rename', joinPath(S.files.path, name), joinPath(S.files.path, next));
  toast({ kind: res.ok ? 'ok' : 'err', text: res.ok ? 'Переименовано' : 'Не удалось: ' + (res.message || ''), timeout: 4000 });
  if (res.ok) loadFiles(S.files.path);
}

function filesDelete(name) {
  if (!S.selected) return;
  showModal({
    title: 'Удалить файл?',
    subtitle: joinPath(S.files.path, name),
    icon: 'i-trash',
    body: '<p style="margin:0;color:var(--muted);font-size:13px">Файл или папка будет удалена с устройства без возможности восстановления.</p>',
    actions: [
      { label: 'Отмена' },
      {
        label: 'Удалить', danger: true,
        onClick: async () => {
          const res = await api.fileOp(S.selected, 'rm', joinPath(S.files.path, name));
          toast({ kind: res.ok ? 'ok' : 'err', text: res.ok ? 'Удалено' : 'Не удалось: ' + (res.message || ''), timeout: 4000 });
          if (res.ok) loadFiles(S.files.path);
        },
      },
    ],
  });
}

function renderGalleryMore() {
  const grid = $('#galleryGrid');
  if (!grid) return;
  let more = $('#galleryMore');
  const total = S.gallery.items.length;
  const shown = Math.min(S.gallery.visible || 60, total);
  if (total > shown) {
    if (!more) {
      more = document.createElement('button');
      more.id = 'galleryMore';
      more.className = 'btn ghost sm';
      more.style.marginTop = '12px';
      more.textContent = 'Показать ещё (' + (total - shown) + ')';
      more.addEventListener('click', () => {
        S.gallery.visible = (S.gallery.visible || 60) + 60;
        renderGallery();
      });
      grid.parentElement.appendChild(more);
    } else {
      more.textContent = 'Показать ещё (' + (total - shown) + ')';
    }
  } else if (more) {
    more.remove();
  }
}

/* ─── Старт ─── */
async function init() {
  S.app = await api.appInfo();
  S.settings = S.app.settings || {};
  document.documentElement.dataset.theme = S.settings.theme === 'light' ? 'light' : 'dark';
  applyTheme(S.settings.theme || 'dark', false);
  $('#appVer').textContent = S.app.version;
  $('#platformName').textContent = platformName();
  S.termHistory = (S.settings.shellHistory || []).slice();
  bindEvents();
  renderSettings();
  if (S.settings.logsOpen) setLogsOpen(true);
  (S.app.logs || []).forEach(appendLog);
  setServerState(!!S.app.adbAvailable, S.app.adbAvailable ? 'Запускаю ADB…' : 'adb не найден — откройте настройки');
  checkTools(false);
  startPolling();

  api.onLog((entry) => appendLog(entry));
  api.onToast((t) => toast({ kind: t.kind || 'info', text: t.text, sub: t.path || '', timeout: t.kind === 'err' ? 7000 : 4200 }));
  api.onMirrorExit((payload) => {
    if (payload && payload.message) toast({ kind: 'warn', text: 'Зеркало закрыто', sub: payload.message, timeout: 6000 });
  });
  api.onInstallProgress((p) => {
    if (!S.install.modal) return;
    if (S.install.logEl && p.line) {
      S.install.logEl.textContent += (S.install.logEl.textContent ? '\n' : '') + p.line;
      S.install.logEl.scrollTop = S.install.logEl.scrollHeight;
    }
    if (S.install.barEl) {
      if (p.done) S.install.barEl.style.width = '100%';
      else S.install.barEl.style.width = p.progress ? Math.round(p.progress * 100) + '%' : '55%';
    }
    if (p.done) {
      const modal = S.install.modal;
      const icon = p.ok ? 'i-check' : 'i-close';
      setTimeout(() => {
        if (modal && modal.isConnected) {
          const head = modal.querySelector('.modal-head');
          if (head) head.insertAdjacentHTML('beforeend', `<div class="hint" style="margin-top:8px"><svg class="icon"><use href="#${icon}"/></svg><span>${esc(p.line || '')}</span></div>`);
        }
      }, 120);
      if (p.ok) setTimeout(() => closeModal(), 1500);
    }
  });
  api.onWindowState(() => {});
  api.onServerReady(() => { refreshDevices(true); });
}

init().catch((e) => {
  console.error(e);
  document.body.insertAdjacentHTML('beforeend',
    `<div style="position:fixed;inset:auto 20px 20px auto;padding:14px 16px;background:#2a1215;color:#ffb3bd;border:1px solid #7a2630;border-radius:12px;font:13px system-ui;z-index:999">Ошибка запуска интерфейса: ${esc(e.message)}</div>`);
});

/* ═══ v1.5 «Aurora 3D» — сцена, 3D-наклон карточек, переключение разделов ═══ */
(() => {
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Декоративная сцена: аврора, перспективный пол, парящий 3D-куб.
  try {
    if (!document.querySelector('.fx-aurora')) {
      const stage = document.createElement('div');
      stage.className = 'fx-aurora';
      stage.setAttribute('aria-hidden', 'true');
      stage.innerHTML = '<i></i><i></i><i></i><i></i><div class="fx-floor"></div><div class="fx-cube"><i></i><i></i><i></i><i></i><i></i><i></i></div>';
      document.body.insertBefore(stage, document.body.firstChild);
    }
  } catch (_) {}

  if (reduce) return;

  // 1) 3D-наклон карточек под курсором + «прожектор».
  const SELECTOR = '.device-card, .card, .app-item, .tool-card, .stat-card, .action-tile, .file-row';
  let current = null;
  const resetTilt = (el) => {
    if (!el) return;
    el.style.transform = '';
    el.style.removeProperty('--mx');
    el.style.removeProperty('--my');
  };
  document.addEventListener('pointermove', (e) => {
    if (document.documentElement.dataset.fx === 'off') { if (current) { resetTilt(current); current = null; } return; }
    const el = e.target && e.target.closest ? e.target.closest(SELECTOR) : null;
    if (current && current !== el) resetTilt(current);
    current = el;
    if (!el) return;
    // Не наклоняем строки, внутри которых открыт список/модалка — только карточки.
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const px = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const py = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    el.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
    el.style.setProperty('--my', (py * 100).toFixed(1) + '%');
    const max = el.classList.contains('app-item') || el.classList.contains('file-row') ? 1.2 : 4.2;
    el.style.transform =
      'perspective(900px) rotateX(' + ((0.5 - py) * max * 2).toFixed(2) + 'deg) rotateY(' +
      ((px - 0.5) * max * 2).toFixed(2) + 'deg) translateZ(0) translateY(-1px)';
  }, { passive: true });
  document.addEventListener('pointerleave', () => { if (current) { resetTilt(current); current = null; } }, { passive: true });
  document.addEventListener('pointercancel', () => { if (current) { resetTilt(current); current = null; } }, { passive: true });
  // При уходе из окна/смене фокуса сбрасываем наклон, чтобы карточка не «залипла».
  window.addEventListener('blur', () => { if (current) { resetTilt(current); current = null; } });

  // 2) Параллакс сцены за курсором (очень мягкий).
  const stage = document.querySelector('.fx-aurora');
  let raf = 0;
  document.addEventListener('pointermove', (e) => {
    if (!stage || raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const x = (e.clientX / window.innerWidth - 0.5);
      const y = (e.clientY / window.innerHeight - 0.5);
      stage.style.transform = 'translate3d(' + (-x * 10).toFixed(1) + 'px,' + (-y * 8).toFixed(1) + 'px,0)';
    });
  }, { passive: true });

  // 3) Смена раздела / вкладки — 3D-въезд контента.
  document.addEventListener('click', (e) => {
    const target = e.target && e.target.closest ? e.target.closest('.nav-item, .tabs button, [data-tab], [data-view]') : null;
    if (!target) return;
    const main = document.querySelector('.main');
    if (!main) return;
    main.classList.remove('fx-switch');
    // Перезапуск анимации.
    void main.offsetWidth;
    main.classList.add('fx-switch');
    setTimeout(() => main.classList.remove('fx-switch'), 520);
  }, true);

  // 4) Лёгкий «разлёт» при появлении новых элементов списка (каскад задаётся в CSS).
  //    Ничего не делаем — CSS nth-child достаточно.
})();

/* ═══ v1.6 «Neon Glass Ultra»: палитра команд, акценты, эффекты, звёзды, 3D-герой ═══ */
(() => {
  const doc = document;
  const root = doc.documentElement;
  const reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (_) { return d; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} },
  };
  const $ = (s, r) => (r || doc).querySelector(s);
  const clickSel = (s) => { const el = $(s); if (!el) return false; try { el.click(); return true; } catch (_) { return false; } };
  const notify = (text) => { try { if (typeof toast === 'function') toast({ kind: 'ok', text, timeout: 1500 }); } catch (_) {} };

  // ── Акценты ──
  const ACCENTS = [
    { id: 'emerald', title: 'Изумруд' },
    { id: 'blue', title: 'Электрик' },
    { id: 'violet', title: 'Неон' },
    { id: 'amber', title: 'Закат' },
  ];
  let accent = store.get('adbcenter.accent', 'emerald');
  if (!ACCENTS.some((a) => a.id === accent)) accent = 'emerald';
  function applyAccent(id, silent) {
    accent = ACCENTS.some((a) => a.id === id) ? id : 'emerald';
    if (accent === 'emerald') delete root.dataset.accent; else root.dataset.accent = accent;
    store.set('adbcenter.accent', accent);
    const title = (ACCENTS.find((a) => a.id === accent) || ACCENTS[0]).title;
    const b = $('#btnAccent'); if (b) b.title = 'Акцент: ' + title + ' (клик — сменить)';
    if (!silent) notify('Акцент: ' + title);
  }
  function cycleAccent() {
    const i = ACCENTS.findIndex((a) => a.id === accent);
    applyAccent(ACCENTS[(i + 1) % ACCENTS.length].id);
  }

  // ── Режим эффектов ──
  let fx = store.get('adbcenter.fx', reduceMotion ? 'off' : 'on');
  if (fx !== 'off') fx = 'on';
  function applyFx() {
    root.dataset.fx = fx === 'off' ? 'off' : 'on';
    if (fx === 'on' && !reduceMotion) startStars(); else stopStars();
    const b = $('#btnFx'); if (b) b.title = fx === 'on' ? 'Эффекты включены (клик — выключить)' : 'Эффекты выключены (клик — включить)';
  }
  function toggleFx() {
    fx = fx === 'on' ? 'off' : 'on';
    store.set('adbcenter.fx', fx);
    applyFx();
    notify(fx === 'on' ? 'Эффекты включены' : 'Эффекты выключены (режим экономии)');
  }

  // ── Кнопки в шапке ──
  try {
    const tbRight = $('.tb-right');
    if (tbRight && !$('#btnPalette')) {
      const clock = doc.createElement('span');
      clock.className = 'tb-clock'; clock.id = 'tbClock'; clock.title = 'Время';
      const mkBtn = (id, title, icon) => {
        const b = doc.createElement('button');
        b.className = 'tb-btn ultra'; b.id = id; b.title = title;
        b.innerHTML = '<svg class="icon"><use href="#i-' + icon + '"/></svg>';
        return b;
      };
      const themeBtn = $('#btnTheme');
      const nodes = [clock, mkBtn('btnPalette', 'Команды и поиск (Ctrl+K)', 'search'), mkBtn('btnAccent', 'Сменить акцент', 'zap'), mkBtn('btnFx', 'Эффекты', 'layers')];
      for (const n of nodes) tbRight.insertBefore(n, themeBtn || tbRight.firstChild);
      const bPal = $('#btnPalette'); if (bPal) bPal.addEventListener('click', () => togglePalette());
      const bAcc = $('#btnAccent'); if (bAcc) bAcc.addEventListener('click', cycleAccent);
      const bFx = $('#btnFx'); if (bFx) bFx.addEventListener('click', toggleFx);
    }
  } catch (_) {}

  // Часы
  function tickClock() {
    const el = $('#tbClock'); if (!el) return;
    const d = new Date();
    el.textContent = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }
  tickClock(); setInterval(tickClock, 15000);

  // Кнопка палитры в сайдбаре
  try {
    const side = $('.sidebar');
    if (side && !$('#sideCmd')) {
      const btn = doc.createElement('button');
      btn.id = 'sideCmd'; btn.className = 'side-cmd'; btn.type = 'button';
      btn.title = 'Команды и поиск (Ctrl+K)'; btn.innerHTML = '<svg class="icon"><use href="#i-search"/></svg><span>Команды</span><kbd>Ctrl K</kbd>';
      const nav = side.querySelector('.nav');
      if (nav) nav.insertBefore(btn, nav.firstChild); else side.insertBefore(btn, side.firstChild);
      btn.addEventListener('click', () => openPalette());
    }
  } catch (_) {}

  // ── Звёздное поле (canvas) ──
  let starsCanvas = null, starCtx = null, starRaf = 0, starRunning = false, stars = [], shooting = null;
  function resizeStars() {
    if (!starsCanvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    starsCanvas.width = Math.max(1, Math.floor(innerWidth * dpr));
    starsCanvas.height = Math.max(1, Math.floor(innerHeight * dpr));
    starsCanvas.style.width = innerWidth + 'px';
    starsCanvas.style.height = innerHeight + 'px';
    const n = Math.max(45, Math.min(150, Math.round(innerWidth * innerHeight / 21000)));
    stars = Array.from({ length: n }, () => ({
      x: Math.random() * innerWidth, y: Math.random() * innerHeight,
      r: Math.random() * 1.3 + 0.3, a: Math.random() * 0.55 + 0.15,
      s: Math.random() * 0.10 + 0.015, tw: Math.random() * Math.PI * 2, tws: Math.random() * 0.022 + 0.006,
    }));
  }
  function drawStars() {
    if (!starCtx || !starsCanvas) return;
    const w = innerWidth, h = innerHeight;
    const dpr = starsCanvas.width / Math.max(1, w);
    starCtx.setTransform(1, 0, 0, 1, 0, 0);
    starCtx.clearRect(0, 0, starsCanvas.width, starsCanvas.height);
    starCtx.scale(dpr, dpr);
    const light = root.dataset.theme === 'light';
    for (const s of stars) {
      s.y += s.s; if (s.y > h + 2) { s.y = -2; s.x = Math.random() * w; }
      s.tw += s.tws;
      const alpha = s.a * (0.55 + 0.45 * Math.sin(s.tw));
      starCtx.beginPath();
      starCtx.fillStyle = light ? 'rgba(30, 80, 140, ' + Math.max(0, alpha).toFixed(3) + ')' : 'rgba(170, 225, 255, ' + Math.max(0, alpha).toFixed(3) + ')';
      starCtx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      starCtx.fill();
    }
    if (!shooting && Math.random() < 0.0045) {
      shooting = { x: Math.random() * w * 0.7, y: Math.random() * h * 0.4, vx: 7 + Math.random() * 4, vy: 2.5 + Math.random() * 1.6, life: 1 };
    }
    if (shooting) {
      shooting.x += shooting.vx; shooting.y += shooting.vy; shooting.life -= 0.018;
      const g = starCtx.createLinearGradient(shooting.x, shooting.y, shooting.x - shooting.vx * 5, shooting.y - shooting.vy * 5);
      g.addColorStop(0, light ? 'rgba(37, 99, 235, .85)' : 'rgba(205, 255, 242, .95)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      starCtx.strokeStyle = g; starCtx.lineWidth = 1.6;
      starCtx.beginPath(); starCtx.moveTo(shooting.x, shooting.y); starCtx.lineTo(shooting.x - shooting.vx * 5, shooting.y - shooting.vy * 5); starCtx.stroke();
      if (shooting.life <= 0) shooting = null;
    }
  }
  function starLoop() {
    if (!starRunning) return;
    drawStars();
    starRaf = requestAnimationFrame(starLoop);
  }
  function startStars() {
    if (!starsCanvas) initStars();
    if (!starsCanvas || starRunning || reduceMotion) return;
    starRunning = true;
    starRaf = requestAnimationFrame(starLoop);
  }
  function stopStars() {
    starRunning = false;
    if (starRaf) cancelAnimationFrame(starRaf);
    starRaf = 0;
    if (starCtx && starsCanvas) starCtx.clearRect(0, 0, starsCanvas.width, starsCanvas.height);
  }
  function initStars() {
    if (starsCanvas) return;
    try {
      const c = doc.createElement('canvas');
      c.id = 'fx-stars'; c.setAttribute('aria-hidden', 'true');
      const app = $('.app');
      doc.body.insertBefore(c, app || doc.body.firstChild);
      starsCanvas = c; starCtx = c.getContext('2d');
      resizeStars();
      window.addEventListener('resize', () => { resizeStars(); }, { passive: true });
    } catch (_) { starsCanvas = null; starCtx = null; }
  }
  doc.addEventListener('visibilitychange', () => { if (doc.hidden) stopStars(); else if (fx === 'on') startStars(); });

  // ── Прожектор за курсором ──
  try {
    if (!doc.querySelector('.fx-spot')) {
      const spot = doc.createElement('div');
      spot.className = 'fx-spot'; spot.setAttribute('aria-hidden', 'true');
      doc.body.insertBefore(spot, $('.app') || doc.body.firstChild);
      window.addEventListener('pointermove', (e) => {
        spot.style.transform = 'translate3d(' + e.clientX + 'px,' + e.clientY + 'px,0)';
        if (!doc.body.classList.contains('fx-moved')) doc.body.classList.add('fx-moved');
      }, { passive: true });
    }
  } catch (_) {}

  // ── 3D-герой в пустом состоянии ──
  try {
    const art = $('.empty-art');
    if (art && !art.classList.contains('has-3d')) {
      art.classList.add('has-3d');
      art.innerHTML =
        '<div class="h3d" aria-hidden="true">' +
          '<div class="h3d-aura"></div>' +
          '<div class="h3d-ring r1"></div><div class="h3d-ring r2"></div><div class="h3d-ring r3"></div>' +
          '<div class="h3d-phone"><div class="h3d-screen">' +
            '<span class="hb w80"></span><span class="hb w55"></span>' +
            '<div class="h3d-tiles"><i></i><i></i><i></i><i></i></div>' +
            '<span class="hb w65"></span><span class="hb w40"></span>' +
          '</div><div class="h3d-notch"></div></div>' +
          '<div class="h3d-tv"><div class="h3d-tv-screen"><span class="h3d-play"></span><span class="hb w60 tv"></span></div><div class="h3d-tv-base"></div></div>' +
          '<span class="h3d-spark s1"></span><span class="h3d-spark s2"></span><span class="h3d-spark s3"></span><span class="h3d-spark s4"></span>' +
        '</div>';
    }
  } catch (_) {}

  // ── Круговые шкалы в мониторинге ──
  let ringRaf = 0;
  function decorateMonitor() {
    doc.querySelectorAll('#monitorGrid .monitor-card').forEach((card) => {
      const bar = card.querySelector('.bar i');
      if (!bar) return;
      const w = (bar.style.width || '0%').trim() || '0%';
      card.style.setProperty('--p', w);
      card.classList.add('has-ring');
    });
  }
  try {
    const mg = $('#monitorGrid');
    if (mg) {
      new MutationObserver(() => {
        if (ringRaf) cancelAnimationFrame(ringRaf);
        ringRaf = requestAnimationFrame(decorateMonitor);
      }).observe(mg, { childList: true, subtree: true });
      decorateMonitor();
    }
  } catch (_) {}

  // ── Командная палитра ──
  let cmdk = null, cmdkInput = null, cmdkList = null, cmdkIdx = 0, cmdkItems = [];
  function drawerOpen() { const d = $('#drawer'); return !!(d && d.classList.contains('open')); }
  function paletteActions() {
    const acts = [];
    const add = (id, label, icon, run, keys) => acts.push({ id, label, icon, run, keys: ((keys || '') + ' ' + label).toLowerCase() });
    add('nav-devices', 'Устройства', 'phone', () => clickSel('.nav-item[data-view="devices"]'), 'devices home main');
    add('nav-settings', 'Настройки', 'settings', () => clickSel('.nav-item[data-view="settings"]'), 'settings preferences');
    if (drawerOpen()) {
      const tabs = [
        ['overview', 'Обзор', 'info'], ['apps', 'Приложения', 'apps'], ['gallery', 'Галерея', 'camera'],
        ['actions', 'Действия', 'zap'], ['terminal', 'Терминал', 'terminal'], ['files', 'Файлы', 'folder'],
        ['tweaks', 'Твики', 'sliders'], ['monitor', 'Мониторинг', 'monitor'],
      ];
      for (const [tab, label, icon] of tabs) {
        add('tab-' + tab, 'Вкладка: ' + label, icon === 'sliders' ? 'settings' : icon, () => clickSel('#drawerTabs button[data-tab="' + tab + '"]'), 'tab ' + tab);
      }
    }
    add('refresh', 'Обновить список устройств', 'refresh', () => clickSel('#btnRefresh'), 'refresh reload devices f5');
    add('mdns', 'Найти устройства по Wi-Fi', 'wifi', () => clickSel('#btnMdns'), 'mdns wifi discover network');
    add('qr', 'QR-сопряжение', 'qr', () => clickSel('#btnQr'), 'qr pairing code pair');
    add('pair', 'Сопряжение по коду', 'link', () => clickSel('#btnPair'), 'pair code connect');
    add('connect', 'Подключить по IP', 'plus', () => clickSel('#btnConnect'), 'connect ip address');
    add('logs', 'Журнал команд', 'terminal', () => clickSel('#btnLogs'), 'logs journal console');
    add('theme', 'Сменить тему', 'moon', () => clickSel('#btnTheme'), 'theme dark light');
    add('accent', 'Сменить акцент', 'zap', cycleAccent, 'accent color theme');
    add('fx', fx === 'on' ? 'Выключить эффекты' : 'Включить эффекты', 'layers', toggleFx, 'effects animation 3d performance');
    add('tools', 'Проверить инструменты', 'settings', () => clickSel('#btnCheckTools'), 'tools adb scrcpy check');
    return acts;
  }
  function updateCmdkSel() {
    if (!cmdkList) return;
    cmdkList.querySelectorAll('.cmdk-item').forEach((el, i) => {
      el.classList.toggle('sel', i === cmdkIdx);
      if (i === cmdkIdx && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
    });
  }
  function renderCmdk(q) {
    if (!cmdkList) return;
    const ql = String(q || '').trim().toLowerCase();
    cmdkItems = paletteActions().filter((a) => !ql || a.keys.includes(ql));
    if (cmdkIdx >= cmdkItems.length) cmdkIdx = Math.max(0, cmdkItems.length - 1);
    if (!cmdkItems.length) {
      cmdkList.innerHTML = '<div class="cmdk-empty">Ничего не найдено. Попробуйте «QR», «тема», «приложения»…</div>';
      return;
    }
    cmdkList.innerHTML = cmdkItems.map((a, i) =>
      '<div class="cmdk-item' + (i === cmdkIdx ? ' sel' : '') + '" data-cmdk-i="' + i + '">' +
      '<svg class="icon"><use href="#i-' + a.icon + '"/></svg><span>' + a.label + '</span></div>'
    ).join('');
  }
  function runCmdk(i) {
    const a = cmdkItems[i];
    if (!a) return;
    closePalette();
    setTimeout(() => { try { a.run(); } catch (_) {} }, 40);
  }
  function buildCmdk() {
    cmdk = doc.createElement('div');
    cmdk.className = 'cmdk-layer'; cmdk.id = 'cmdk';
    cmdk.innerHTML =
      '<div class="cmdk" role="dialog" aria-modal="true" aria-label="Команды">' +
        '<div class="cmdk-input-row"><svg class="icon"><use href="#i-search"/></svg>' +
          '<input id="cmdkInput" type="text" placeholder="Команда, раздел или действие…" autocomplete="off" spellcheck="false"/>' +
          '<kbd>Esc</kbd></div>' +
        '<div class="cmdk-list" id="cmdkList"></div>' +
        '<div class="cmdk-hint"><span><kbd>↑</kbd><kbd>↓</kbd> выбор</span><span><kbd>Enter</kbd> выполнить</span><span><kbd>Ctrl</kbd>+<kbd>K</kbd> палитра</span></div>' +
      '</div>';
    doc.body.appendChild(cmdk);
    cmdkInput = $('#cmdkInput', cmdk); cmdkList = $('#cmdkList', cmdk);
    cmdkInput.addEventListener('input', () => { cmdkIdx = 0; renderCmdk(cmdkInput.value); });
    cmdk.addEventListener('click', (e) => {
      if (e.target === cmdk) { closePalette(); return; }
      const item = e.target.closest && e.target.closest('.cmdk-item');
      if (item) runCmdk(parseInt(item.dataset.cmdkI, 10));
    });
    cmdk.addEventListener('mousemove', (e) => {
      const item = e.target.closest && e.target.closest('.cmdk-item');
      if (!item) return;
      const i = parseInt(item.dataset.cmdkI, 10);
      if (i !== cmdkIdx) { cmdkIdx = i; updateCmdkSel(); }
    });
  }
  function openPalette() {
    if (!cmdk) buildCmdk();
    cmdk.classList.add('open');
    cmdkInput.value = ''; cmdkIdx = 0;
    renderCmdk('');
    setTimeout(() => { try { cmdkInput.focus(); } catch (_) {} }, 40);
  }
  function closePalette() { if (cmdk) cmdk.classList.remove('open'); }
  function togglePalette() { if (cmdk && cmdk.classList.contains('open')) closePalette(); else openPalette(); }

  doc.addEventListener('keydown', (e) => {
    const k = e.key;
    const isPal = (e.ctrlKey || e.metaKey) && (k === 'k' || k === 'K' || e.code === 'KeyK');
    if (isPal) { e.preventDefault(); e.stopPropagation(); togglePalette(); return; }
    if (!cmdk || !cmdk.classList.contains('open')) return;
    if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); closePalette(); }
    else if (k === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); cmdkIdx = Math.min(cmdkItems.length - 1, cmdkIdx + 1); updateCmdkSel(); }
    else if (k === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); cmdkIdx = Math.max(0, cmdkIdx - 1); updateCmdkSel(); }
    else if (k === 'Enter') { e.preventDefault(); e.stopPropagation(); runCmdk(cmdkIdx); }
  }, true);

  // ── Заставка ──
  try {
    if (fx === 'on' && !reduceMotion) {
      const s = doc.createElement('div');
      s.className = 'fx-splash'; s.setAttribute('aria-hidden', 'true');
      s.innerHTML = '<div class="fx-splash-in"><div class="fx-splash-orb">A</div><div class="fx-splash-name">ADB Center</div><div class="fx-splash-sub">Aurora 3D Ultra</div><div class="fx-splash-bar"><i></i></div></div>';
      doc.body.appendChild(s);
      setTimeout(() => s.classList.add('out'), 700);
      setTimeout(() => { try { s.remove(); } catch (_) {} }, 1500);
    }
  } catch (_) {}

  // ── Запуск ──
  applyAccent(accent, true);
  applyFx();
  initStars();
  if (fx === 'on') startStars();
})();
