/* ADB Center — трейлер 1.6.0 «Neon Glass Ultra» (canvas 1920x1080, 30 fps, 48 c) */
(() => {
  const W = 1920, H = 1080, FPS = 30, D = 48, N = D * FPS;
  const canvas = document.getElementById('c');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { alpha: false });
  const IMG = {};
  const SRC = {
    hero: '/assets/screenshots/hero.png',
    devices: '/assets/screenshots/devices.png',
    apps: '/assets/screenshots/apps.png',
    debloat: '/assets/screenshots/debloat.png',
    monitor: '/assets/screenshots/monitor.png',
    gallery: '/assets/screenshots/gallery.png',
    palette: '/assets/screenshots/palette.png',
    settingsBlue: '/assets/screenshots/settings-blue.png',
    icon: '/assets/icon.png',
    icon256: '/assets/icon-256.png',
  };
  const ICON_PKGS = [
    'com.google.android.youtube', 'com.android.chrome', 'org.telegram.messenger', 'com.spotify.music',
    'com.instagram.android', 'com.google.android.gm', 'com.netflix.music', 'netflix', 'com.discord',
    'com.netflix.mediaclient', 'com.zhiliaoapp.musically', 'org.fdroid.fdroid', 'com.deepseek.chat',
    'com.whatsapp', 'com.apple.music',
  ];
  // только реально существующие файлы иконок
  const AVAILABLE_ICONS = [
    'com.google.android.youtube', 'com.android.chrome', 'org.telegram.messenger', 'com.spotify.music',
    'com.instagram.android', 'com.google.android.gm', 'com.netflix.mediaclient', 'com.zhiliaoapp.musically',
    'com.discord', 'org.fdroid.fdroid', 'com.deepseek.chat', 'com.google.android.apps.photos', 'com.duolingo',
    'com.alibaba.aliexpresshd', 'com.wildberries.ru', 'com.android.vending', 'com.shazam.android',
    'org.videolan.vlc', 'com.twitch.android.app', 'com.valvesoftware.android.steam.community',
    'com.google.android.apps.youtube.music', 'com.whatapps', 'me.zhanghai.android.files',
  ];
  const APP_ICONS = [];
  for (const p of AVAILABLE_ICONS) { IMG['icon:' + p] = null; }

  const C = { emerald: '#2ee6a8', blue: '#4f9bff', violet: '#b16cff', amber: '#ffb020', ink: '#05080d' };
  const SCENES = [
    { t: 0, key: 'intro' }, { t: 6, key: 'connect' }, { t: 12, key: 'apps' }, { t: 18, key: 'debloat' },
    { t: 24, key: 'design' }, { t: 30, key: 'data' }, { t: 36, key: 'privacy' }, { t: 40.5, key: 'outro' },
  ];
  const ACCENT_KEYS = [
    [0, C.emerald, C.blue], [5.7, C.emerald, C.blue], [6.3, C.blue, C.emerald], [11.7, C.blue, C.emerald],
    [12.3, C.emerald, C.blue], [17.7, C.emerald, C.blue], [18.3, C.violet, C.blue], [23.7, C.violet, C.blue],
    [24.3, C.blue, C.violet], [29.7, C.blue, C.violet], [30.3, C.emerald, C.blue], [35.7, C.emerald, C.blue],
    [36.3, C.emerald, '#8ad7ff'], [40.2, C.emerald, '#8ad7ff'], [40.8, C.emerald, C.blue], [48, C.emerald, C.blue],
  ];
  const BOUNDARIES = [6, 12, 18, 24, 30, 36, 40.5];

  // ── утилиты ──
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOut = (t) => 1 - Math.pow(1 - clamp(t), 3);
  const easeInOut = (t) => { t = clamp(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  const easeBack = (t) => { t = clamp(t); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
  const seg = (t, start, dur) => clamp((t - start) / dur);
  function hexToRgb(hex) {
    const h = String(hex).replace('#', '');
    const v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
    return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
  }
  function rgba(hex, a) { const c = hexToRgb(hex); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + clamp(a).toFixed(3) + ')'; }
  function mixHex(a, b, t) {
    const A = hexToRgb(a), B = hexToRgb(b); t = clamp(t);
    return '#' + [0, 1, 2].map((i) => Math.round(lerp(A[i], B[i], t)).toString(16).padStart(2, '0')).join('');
  }
  function pairAt(t) {
    let cur = ACCENT_KEYS[0];
    for (let i = 0; i < ACCENT_KEYS.length - 1; i++) {
      if (t >= ACCENT_KEYS[i][0] && t <= ACCENT_KEYS[i + 1][0]) {
        const a = ACCENT_KEYS[i], b = ACCENT_KEYS[i + 1];
        const p = easeInOut(clamp((t - a[0]) / Math.max(0.001, b[0] - a[0])));
        return [mixHex(a[1], b[1], p), mixHex(a[2], b[2], p)];
      }
    }
    return [cur[1], cur[2]];
  }
  function rrPath(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }
  function rrFill(c, x, y, w, h, r, fill) { rrPath(c, x, y, w, h, r); c.fillStyle = fill; c.fill(); }
  function rrStroke(c, x, y, w, h, r, stroke, lw = 2) { rrPath(c, x, y, w, h, r); c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); }
  const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const STARS = Array.from({ length: 170 }, (_, i) => ({
    x: rnd(i + 1) * W, y: rnd(i + 200) * H, r: rnd(i + 400) * 1.5 + 0.4,
    ph: rnd(i + 600) * 6.28, sp: rnd(i + 800) * 0.7 + 0.25, dx: rnd(i + 1000) * 0.3 + 0.05,
  }));

  // ── загрузка картинок ──
  function loadImg(src) {
    return new Promise((resolve) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => resolve(null);
      im.src = src;
    });
  }
  async function loadAll() {
    const keys = Object.keys(SRC);
    await Promise.all(keys.map(async (k) => { IMG[k] = await loadImg(SRC[k]); }));
    await Promise.all(AVAILABLE_ICONS.map(async (p) => { IMG['icon:' + p] = await loadImg('/icons/' + p + '.png'); }));
  }

  // ── фон ──
  function drawBG(t, A, B) {
    ctx.fillStyle = '#05080d'; ctx.fillRect(0, 0, W, H);
    // авроры
    const blobs = [
      { x: 0.18 + 0.05 * Math.sin(t * 0.21), y: 0.16, r: 0.62, c: A, a: 0.22 },
      { x: 0.84 + 0.04 * Math.cos(t * 0.17), y: 0.10, r: 0.55, c: B, a: 0.18 },
      { x: 0.52 + 0.08 * Math.sin(t * 0.13 + 1.4), y: 0.92, r: 0.5, c: A, a: 0.10 },
      { x: 0.48 + 0.10 * Math.cos(t * 0.11), y: 0.48, r: 0.42, c: B, a: 0.08 },
    ];
    for (const b of blobs) {
      const g = ctx.createRadialGradient(b.x * W, b.y * H, 0, b.x * W, b.y * H, b.r * H);
      g.addColorStop(0, rgba(b.c, b.a)); g.addColorStop(0.55, rgba(b.c, b.a * 0.4)); g.addColorStop(1, rgba(b.c, 0));
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    // звёзды
    for (const s of STARS) {
      const x = (s.x + t * s.dx * 14) % W;
      const y = s.y;
      const tw = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * s.sp + s.ph));
      const g = ctx.createRadialGradient(x, y, 0, x, y, s.r * 4);
      g.addColorStop(0, 'rgba(210,235,255,' + (0.65 * tw).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(210,235,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, s.r * 4, 0, 6.28); ctx.fill();
    }
    // падающая звезда
    const shPh = (t + 0.7) % 5.2;
    if (shPh < 0.7) {
      const p = shPh / 0.7;
      const x = lerp(160, 1180, p), y = lerp(80, 430, p);
      const g = ctx.createLinearGradient(x, y, x - 170, y - 62);
      g.addColorStop(0, 'rgba(215,250,255,' + (1 - p).toFixed(2) + ')'); g.addColorStop(1, 'rgba(215,250,255,0)');
      ctx.strokeStyle = g; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 170, y - 62); ctx.stroke();
    }
    // перспективный пол
    const horizon = H * 0.70;
    ctx.save();
    ctx.lineWidth = 1.4;
    for (let i = 0; i <= 16; i++) {
      const p = Math.pow(i / 16, 2.4);
      const y = horizon + (H - horizon) * p + ((t * 22) % 1) * 0;
      ctx.strokeStyle = rgba(A, 0.05 + 0.11 * p);
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    for (let k = -14; k <= 14; k++) {
      const xTop = W / 2 + k * 46, xBot = W / 2 + k * 190;
      ctx.strokeStyle = rgba(B, 0.07);
      ctx.beginPath(); ctx.moveTo(xTop, horizon); ctx.lineTo(xBot, H); ctx.stroke();
    }
    ctx.restore();
    // виньетка
    const vg = ctx.createRadialGradient(W / 2, H * 0.48, H * 0.2, W / 2, H * 0.5, H * 0.95);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.62)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    // лёгкое затемнение снизу для читаемости
    const bg = ctx.createLinearGradient(0, H * 0.62, 0, H);
    bg.addColorStop(0, 'rgba(3,6,10,0)'); bg.addColorStop(1, 'rgba(3,6,10,0.55)');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  }

  // ── карточка-скриншот ──
  function card(img, cx, cy, w, h, rot, A, B, alpha, scale, radius = 26) {
    if (!img) return;
    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.translate(cx, cy); ctx.rotate(rot || 0); ctx.scale(scale || 1, scale || 1);
    // тень
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 80; ctx.shadowOffsetY = 38;
    rrPath(ctx, -w / 2, -h / 2, w, h, radius); ctx.fillStyle = '#0a111a'; ctx.fill();
    ctx.restore();
    // изображение
    ctx.save(); rrPath(ctx, -w / 2, -h / 2, w, h, radius); ctx.clip();
    const s = Math.max(w / img.width, h / img.height);
    const dw = img.width * s, dh = img.height * s;
    ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();
    // градиентная рамка
    const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
    g.addColorStop(0, rgba(A, 0.85)); g.addColorStop(0.45, rgba(B, 0.4)); g.addColorStop(1, rgba(A, 0.2));
    rrStroke(ctx, -w / 2, -h / 2, w, h, radius, g, 2.5);
    // блик сверху
    const gg = ctx.createLinearGradient(0, -h / 2, 0, -h / 4);
    gg.addColorStop(0, 'rgba(255,255,255,0.10)'); gg.addColorStop(1, 'rgba(255,255,255,0)');
    rrFill(ctx, -w / 2 + 3, -h / 2 + 3, w - 6, h / 4, radius - 3, gg);
    ctx.restore();
  }

  // ── текст ──
  function kicker(txt, x, y, lt, t0, col, align) {
    const a = easeOut(seg(lt, t0, 0.5));
    if (a <= 0) return;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = '700 26px "Segoe UI", Arial, sans-serif';
    try { ctx.letterSpacing = '5px'; } catch (_) {}
    ctx.fillStyle = col;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.shadowColor = rgba(col, 0.5); ctx.shadowBlur = 18;
    ctx.fillText(txt, x, y + lerp(16, 0, a));
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = a;
    const lw = 120 * a;
    const g = ctx.createLinearGradient(align === 'center' ? x - lw / 2 : x, y + 16, align === 'center' ? x + lw / 2 : x + lw, y + 16);
    g.addColorStop(0, rgba(col, 0.95)); g.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = g;
    ctx.fillRect(align === 'center' ? x - lw / 2 : x, y + 18, lw, 3);
    ctx.restore();
  }
  function bigTitle(lines, x, y, size, lt, t0, col, align) {
    lines.forEach((line, i) => {
      const a = easeOut(seg(lt, t0 + i * 0.14, 0.55));
      if (a <= 0) return;
      const yy = y + i * size * 1.04 + lerp(44, 0, a);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = '800 ' + size + 'px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = align || 'left';
      ctx.textBaseline = 'alphabetic';
      const g = ctx.createLinearGradient(x - (align === 'center' ? 300 : 0), yy - size, x + (align === 'center' ? 300 : 700), yy);
      g.addColorStop(0, '#f6fbff'); g.addColorStop(0.6, '#e7f2ff'); g.addColorStop(1, '#bfe6ff');
      ctx.fillStyle = col || g;
      ctx.shadowColor = 'rgba(46,230,168,0.28)'; ctx.shadowBlur = 50;
      ctx.fillText(line, x, yy);
      ctx.restore();
    });
  }
  function bullets(list, x, y, lt, t0, col, size = 30, step = 58) {
    list.forEach((line, i) => {
      const a = easeOut(seg(lt, t0 + i * 0.16, 0.5));
      if (a <= 0) return;
      const yy = y + i * step + lerp(18, 0, a);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 16;
      ctx.beginPath(); ctx.arc(x + 8, yy - 9, 5.5, 0, 6.28); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.font = '500 ' + size + 'px "Segoe UI", Arial, sans-serif';
      ctx.fillStyle = '#cfdcee';
      ctx.fillText(line, x + 32, yy);
      ctx.restore();
    });
  }
  function centerText(txt, x, y, font, fill, alpha, shadow, blur) {
    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    if (shadow) { ctx.shadowColor = shadow; ctx.shadowBlur = blur || 30; }
    ctx.fillStyle = fill;
    ctx.fillText(txt, x, y);
    ctx.restore();
  }
  function pill(txt, cx, cy, size, A, alpha, filled) {
    if (alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.font = '700 ' + size + 'px "Segoe UI", Arial, sans-serif';
    const tw = ctx.measureText(txt).width;
    const w = tw + size * 1.5, h = size * 2.1;
    rrPath(ctx, cx - w / 2, cy - h / 2, w, h, h / 2);
    if (filled) { const g = ctx.createLinearGradient(cx - w / 2, cy, cx + w / 2, cy); g.addColorStop(0, A); g.addColorStop(1, '#7cd4ff'); ctx.fillStyle = g; ctx.fill(); }
    else { ctx.fillStyle = 'rgba(255,255,255,0.055)'; ctx.fill(); ctx.strokeStyle = rgba(A, 0.5); ctx.lineWidth = 2; ctx.stroke(); }
    ctx.fillStyle = filled ? '#04140e' : '#e8f2ff';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(txt, cx, cy + 2);
    ctx.restore();
  }
  function watermark(t, A) {
    const a = easeOut(seg(t, 5.6, 0.5)) * (1 - easeInOut(seg(t, 40.0, 0.5)));
    if (a <= 0) return;
    ctx.save();
    ctx.globalAlpha = a;
    if (IMG.icon) { ctx.save(); rrPath(ctx, 84, 62, 46, 46, 12); ctx.clip(); ctx.drawImage(IMG.icon, 84, 62, 46, 46); ctx.restore(); }
    ctx.font = '700 25px "Segoe UI", Arial'; ctx.fillStyle = '#eaf3ff'; ctx.fillText('ADB Center', 144, 94);
    ctx.font = '600 18px "Segoe UI", Arial'; ctx.fillStyle = rgba(A, 0.95); ctx.fillText('1.6.0', 320, 94);
    ctx.restore();
  }
  function sceneBadge(t, txt, A) {
    if (t < 5.8 || t > 40.2) return;
    const a = 0.55 * easeOut(seg(t, 6.2, 0.5)) * (1 - easeOut(seg(t, 39.8, 0.4)));
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = '600 21px "Segoe UI", Arial'; ctx.textAlign = 'right'; ctx.fillStyle = '#b9c9dd';
    ctx.fillText(txt, W - 84, H - 70);
    ctx.restore();
    ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = A; ctx.beginPath(); ctx.arc(W - 84 - ctx.measureText(txt).width - 18, H - 77, 4, 0, 6.28); ctx.fill(); ctx.restore();
  }

  // ── сцены ──
  function sceneIntro(t, A, B) {
    const logoA = easeOut(seg(t, 0.25, 1.0));
    const logoScale = lerp(0.62, 1, easeOut(seg(t, 0.25, 1.1)));
    const lx = 960, ly = 350;
    // свечение и орбиты
    const glow = ctx.createRadialGradient(lx, ly, 0, lx, ly, 380);
    glow.addColorStop(0, rgba(A, 0.30 * logoA)); glow.addColorStop(0.5, rgba(B, 0.12 * logoA)); glow.addColorStop(1, rgba(A, 0));
    ctx.fillStyle = glow; ctx.fillRect(lx - 400, ly - 400, 800, 800);
    for (let k = 0; k < 3; k++) {
      ctx.save();
      ctx.translate(lx, ly); ctx.rotate(t * (0.35 + k * 0.12) + k * 1.1);
      ctx.strokeStyle = rgba(k % 2 ? B : A, 0.35 - k * 0.07);
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(0, 0, 250 + k * 55, 120 + k * 26, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    if (IMG.icon) {
      ctx.save();
      ctx.globalAlpha = logoA;
      ctx.translate(lx, ly); ctx.scale(logoScale, logoScale); ctx.rotate(lerp(-0.09, 0, easeOut(seg(t, 0.25, 1.2))));
      ctx.shadowColor = rgba(A, 0.55); ctx.shadowBlur = 80;
      rrPath(ctx, -110, -110, 220, 220, 54); ctx.fillStyle = '#0d1622'; ctx.fill();
      ctx.shadowBlur = 0;
      ctx.save(); rrPath(ctx, -102, -102, 204, 204, 48); ctx.clip(); ctx.drawImage(IMG.icon, -102, -102, 204, 204); ctx.restore();
      rrStroke(ctx, -110, -110, 220, 220, 54, rgba(A, 0.8), 2.5);
      ctx.restore();
    }
    // заголовок
    const tA = easeOut(seg(t, 1.0, 0.7));
    if (tA > 0) {
      ctx.save();
      ctx.globalAlpha = tA;
      ctx.font = '800 128px "Segoe UI", Arial'; ctx.textAlign = 'center';
      const g = ctx.createLinearGradient(660, 0, 1260, 0);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#d9fff2'); g.addColorStop(1, '#bfe0ff');
      ctx.fillStyle = g; ctx.shadowColor = rgba(A, 0.4); ctx.shadowBlur = 60;
      ctx.fillText('ADB Center', 960, 620 + lerp(34, 0, tA));
      ctx.restore();
    }
    const sA = easeOut(seg(t, 1.5, 0.7));
    if (sA > 0) {
      ctx.save();
      ctx.globalAlpha = sA;
      ctx.font = '600 27px "Segoe UI", Arial'; ctx.textAlign = 'center';
      try { ctx.letterSpacing = '7px'; } catch (_) {}
      ctx.fillStyle = '#95a9c2';
      ctx.fillText('УПРАВЛЕНИЕ ANDROID-УСТРОЙСТВАМИ ПО ADB', 960, 688);
      ctx.restore();
    }
    const vA = easeOut(seg(t, 1.95, 0.6));
    if (vA > 0) {
      ctx.save(); ctx.globalAlpha = vA;
      ctx.font = '700 24px "Segoe UI", Arial'; ctx.textAlign = 'center';
      const txt = 'v1.6.0  ·  NEON GLASS ULTRA';
      const tw = ctx.measureText(txt).width;
      rrPath(ctx, 960 - tw / 2 - 30, 722, tw + 60, 54, 27);
      ctx.fillStyle = 'rgba(46,230,168,0.09)'; ctx.fill();
      ctx.strokeStyle = rgba(A, 0.5); ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = '#c8ffe9'; ctx.textBaseline = 'middle'; ctx.fillText(txt, 960, 751);
      ctx.restore();
    }
    const fA = easeOut(seg(t, 2.5, 0.7));
    if (fA > 0) {
      ctx.save(); ctx.globalAlpha = fA;
      ctx.font = '500 26px "Segoe UI", Arial'; ctx.textAlign = 'center';
      ctx.fillStyle = '#8ea2bb';
      ctx.fillText('USB  ·  Wi-Fi  ·  QR  ·  scrcpy  ·  XAPK  ·  debloat  ·  3D-дизайн', 960, 850);
      ctx.restore();
    }
  }

  function sceneConnect(t, A, B) {
    const lt = t;
    kicker('01 — ПОДКЛЮЧЕНИЕ', 130, 300, lt, 0.2, A);
    bigTitle(['Любое устройство.', 'Один клик.'], 126, 440, 68, lt, 0.4);
    bullets(['USB · Wi-Fi · QR-сопряжение', 'Android 11+ — QR прямо в приложении', 'Автопереподключение после перезагрузки'], 134, 630, lt, 0.95, A, 29);
    const p = easeOut(seg(lt, 0.15, 0.8));
    card(IMG.devices, 1330 + (1 - p) * 160, 560, 1050, 529, -0.022, A, B, p, lerp(0.93, 1, p) + 0.03 * (lt / 6));
  }

  function sceneApps(t, A, B) {
    const lt = t;
    kicker('02 — ПРИЛОЖЕНИЯ', 1100, 300, lt, 0.2, A);
    bigTitle(['Иконки', 'и имена.'], 1096, 440, 70, lt, 0.4);
    bullets(['Настоящие названия вместо пакетов', 'Поиск по имени и по пакету', 'Пакетный экспорт APK в два клика'], 1104, 630, lt, 0.95, A, 29);
    const p = easeOut(seg(lt, 0.15, 0.8));
    card(IMG.apps, 560 - (1 - p) * 160, 560, 1000, 504, 0.02, A, B, p, lerp(0.93, 1, p) + 0.03 * (lt / 6));
    // парящие иконки приложений
    const pos = [
      [130, 250, 92], [300, 175, 78], [520, 145, 86], [760, 145, 90],
      [960, 235, 76], [960, 930, 84], [600, 910, 80], [280, 920, 88], [120, 900, 74],
    ];
    const picks = [
      'com.google.android.youtube', 'org.telegram.messenger', 'com.spotify.music', 'com.android.chrome',
      'com.instagram.android', 'com.netflix.mediaclient', 'com.discord', 'com.zhiliaoapp.musically', 'com.google.android.gm',
    ];
    pos.forEach(([x, y, sz], i) => {
      const img = IMG['icon:' + picks[i]];
      if (!img) return;
      const a = easeOut(seg(lt, 0.55 + i * 0.11, 0.5));
      if (a <= 0) return;
      const s = lerp(0.3, 1, easeBack(seg(lt, 0.55 + i * 0.11, 0.55)));
      const bob = Math.sin(lt * 1.3 + i * 1.7) * 7;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(x, y + bob); ctx.scale(s, s);
      ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 12;
      rrPath(ctx, -sz / 2, -sz / 2, sz, sz, sz * 0.26); ctx.fillStyle = '#101a26'; ctx.fill();
      ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      ctx.save(); rrPath(ctx, -sz / 2 + 3, -sz / 2 + 3, sz - 6, sz - 6, sz * 0.23); ctx.clip(); ctx.drawImage(img, -sz / 2 + 3, -sz / 2 + 3, sz - 6, sz - 6); ctx.restore();
      rrStroke(ctx, -sz / 2, -sz / 2, sz, sz, sz * 0.26, rgba(A, 0.45), 2);
      ctx.restore();
    });
  }

  function sceneDebloat(t, A, B) {
    const lt = t;
    kicker('03 — ЧИСТКА', 130, 300, lt, 0.2, A);
    bigTitle(['Debloat-', 'пресеты.'], 126, 440, 72, lt, 0.4);
    bullets(['Samsung · Xiaomi · Google · Android TV', 'safe / risky — рискованные выключены', 'Всё обратимо кнопкой «Включить»'], 134, 630, lt, 0.95, A, 29);
    const p = easeOut(seg(lt, 0.15, 0.8));
    card(IMG.debloat, 1330 + (1 - p) * 160, 560, 1050, 529, -0.018, A, B, p, lerp(0.93, 1, p) + 0.03 * (lt / 6));
  }

  function sceneDesign(t, A, B) {
    const lt = t;
    kicker('04 — ДИЗАЙН', 130, 300, lt, 0.2, A);
    bigTitle(['Ctrl+K.', 'Любое действие.'], 126, 440, 68, lt, 0.4);
    bullets(['Командная палитра с живым поиском', '4 акцента: Изумруд · Электрик · Неон · Закат', 'Стекло, неон и 3D-сцена'], 134, 630, lt, 0.95, A, 29);
    // палитра акцентов
    const sw = [C.emerald, C.blue, C.violet, C.amber];
    sw.forEach((c, i) => {
      const a = easeOut(seg(lt, 1.35 + i * 0.12, 0.45));
      if (a <= 0) return;
      const x = 156 + i * 74, y = 806;
      ctx.save(); ctx.globalAlpha = a;
      ctx.beginPath(); ctx.arc(x, y, 22 * lerp(0.4, 1, easeBack(seg(lt, 1.35 + i * 0.12, 0.5))), 0, 6.28);
      ctx.fillStyle = c; ctx.shadowColor = c; ctx.shadowBlur = 30; ctx.fill();
      ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.restore();
    });
    const p = easeOut(seg(lt, 0.15, 0.8));
    card(IMG.palette, 1330 + (1 - p) * 150, 550, 1050, 529, -0.015, A, B, p, lerp(0.93, 1, p));
    const p2 = easeOut(seg(lt, 0.8, 0.7));
    card(IMG.settingsBlue, 1460 + (1 - p2) * 140, 820, 430, 217, 0.07, A, B, p2 * 0.98, lerp(0.9, 1, p2));
  }

  function sceneData(t, A, B) {
    const lt = t;
    kicker('05 — ДАННЫЕ', 130, 248, lt, 0.2, A);
    bigTitle(['Всё под', 'контролем.'], 126, 385, 66, lt, 0.4);
    bullets(['Мониторинг в реальном времени', 'Файлы, галерея и скриншоты', 'XAPK / APKS со сплитами и OBB'], 134, 560, lt, 0.95, A, 28, 54);
    const p = easeOut(seg(lt, 0.15, 0.8));
    card(IMG.monitor, 1410 + (1 - p) * 160, 440, 900, 453, -0.02, A, B, p, lerp(0.93, 1, p) + 0.03 * (lt / 6));
    const p2 = easeOut(seg(lt, 0.7, 0.8));
    card(IMG.gallery, 520, 860 + (1 - p2) * 90, 590, 297, 0.035, A, B, p2, lerp(0.92, 1, p2));
  }

  function scenePrivacy(t, A, B) {
    const lt = t;
    const a = easeOut(seg(lt, 0.1, 0.6));
    ctx.save();
    ctx.globalAlpha = a;
    rrPath(ctx, 300, 230, 1320, 620, 34);
    const g = ctx.createLinearGradient(300, 230, 1620, 850);
    g.addColorStop(0, 'rgba(13,21,32,0.86)'); g.addColorStop(1, 'rgba(8,13,20,0.82)');
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = rgba(A, 0.45); ctx.lineWidth = 2.2; ctx.stroke();
    ctx.restore();
    kicker('06 — ПРИВАТНОСТЬ', 960, 330, lt, 0.3, A, 'center');
    bigTitle(['Только ваш компьютер.'], 960, 470, 76, lt, 0.5, null, 'center');
    const items = ['Локальный сервер 127.0.0.1 + токен', 'Без телеметрии, облаков и аккаунтов', 'Открытый исходный код · MIT'];
    items.forEach((txt, i) => {
      const p = easeOut(seg(lt, 1.05 + i * 0.22, 0.5));
      if (p <= 0) return;
      const y = 600 + i * 74 + lerp(18, 0, p);
      ctx.save(); ctx.globalAlpha = p;
      ctx.font = '600 34px "Segoe UI", Arial'; ctx.textAlign = 'center';
      const tw = ctx.measureText(txt).width;
      const cx = 960 - tw / 2 - 38;
      ctx.fillStyle = rgba(A, 0.16); ctx.beginPath(); ctx.arc(cx, y - 11, 20, 0, 6.28); ctx.fill();
      ctx.strokeStyle = rgba(A, 0.8); ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = A; ctx.lineWidth = 3.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(cx - 8, y - 11); ctx.lineTo(cx - 2, y - 5); ctx.lineTo(cx + 9, y - 18); ctx.stroke();
      ctx.fillStyle = '#dbe7f5'; ctx.fillText(txt, 960, y);
      ctx.restore();
    });
    const pa = easeOut(seg(lt, 2.0, 0.5));
    if (pa > 0) {
      pill('0 телеметрии', 770, 790, 24, A, pa, false);
      pill('Windows · Linux', 960, 790, 24, A, pa, false);
      pill('MIT', 1120, 790, 24, A, pa, false);
    }
  }

  function sceneOutro(t, A, B) {
    const lt = t - 40.5;
    // свечение
    const g0 = ctx.createRadialGradient(960, 300, 0, 960, 300, 700);
    g0.addColorStop(0, rgba(A, 0.22)); g0.addColorStop(0.6, rgba(B, 0.08)); g0.addColorStop(1, rgba(A, 0));
    ctx.fillStyle = g0; ctx.fillRect(0, 0, W, H);
    const ta = easeOut(seg(lt, 0.1, 0.7));
    if (IMG.icon) {
      const s = lerp(0.7, 1, easeBack(seg(lt, 0.1, 0.8)));
      ctx.save(); ctx.globalAlpha = ta;
      ctx.translate(960, 220); ctx.scale(s, s);
      ctx.shadowColor = rgba(A, 0.6); ctx.shadowBlur = 70;
      rrPath(ctx, -80, -80, 160, 160, 40); ctx.fillStyle = '#0d1622'; ctx.fill();
      ctx.shadowBlur = 0;
      ctx.save(); rrPath(ctx, -74, -74, 148, 148, 34); ctx.clip(); ctx.drawImage(IMG.icon, -74, -74, 148, 148); ctx.restore();
      rrStroke(ctx, -80, -80, 160, 160, 40, rgba(A, 0.8), 2.2);
      ctx.restore();
      // пульс
      const pulse = (Math.sin(lt * 2.4) + 1) / 2;
      ctx.save(); ctx.globalAlpha = ta * (0.25 + 0.25 * pulse);
      ctx.strokeStyle = rgba(A, 0.6); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(960, 220, 110 + pulse * 26, 0, 6.28); ctx.stroke();
      ctx.restore();
    }
    // заголовок
    const tA = easeOut(seg(lt, 0.35, 0.7));
    if (tA > 0) {
      ctx.save(); ctx.globalAlpha = tA;
      ctx.font = '800 116px "Segoe UI", Arial'; ctx.textAlign = 'center';
      const g = ctx.createLinearGradient(620, 0, 1300, 0);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#d9fff2'); g.addColorStop(1, '#bfe0ff');
      ctx.fillStyle = g; ctx.shadowColor = rgba(A, 0.4); ctx.shadowBlur = 60;
      ctx.fillText('ADB Center', 960, 410 + lerp(26, 0, tA));
      ctx.restore();
    }
    const sA = easeOut(seg(lt, 0.6, 0.7));
    centerText('Управляй Android с ПК — красиво.', 960, 485 + lerp(18, 0, sA), '500 36px "Segoe UI", Arial', '#b9c9dd', sA, null, 0);
    // пилюли
    const pA = easeOut(seg(lt, 0.85, 0.6));
    if (pA > 0) {
      pill('Windows 10/11', 780, 570, 22, A, pA, false);
      pill('Linux', 950, 570, 22, A, pA, false);
      pill('MIT', 1060, 570, 22, A, pA, false);
      pill('v1.6.0', 1180, 570, 22, A, pA, false);
    }
    // CTA
    const cA = easeOut(seg(lt, 1.15, 0.6));
    if (cA > 0) {
      const pulse = 0.5 + 0.5 * Math.sin(lt * 2.6);
      const bw = 560, bh = 96, bx = 960 - bw / 2, by = 660 + lerp(26, 0, cA);
      ctx.save(); ctx.globalAlpha = cA;
      ctx.shadowColor = rgba(A, 0.55); ctx.shadowBlur = 50 + pulse * 30; ctx.shadowOffsetY = 14;
      rrPath(ctx, bx, by, bw, bh, bh / 2);
      const g = ctx.createLinearGradient(bx, by, bx + bw, by);
      g.addColorStop(0, A); g.addColorStop(1, '#7cd4ff');
      ctx.fillStyle = g; ctx.fill();
      ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      ctx.fillStyle = '#04140e'; ctx.font = '800 38px "Segoe UI", Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('Скачать бесплатно', 960, by + bh / 2 + 2);
      ctx.restore();
    }
    centerText('Windows 10/11 · Linux · открытый код · без регистрации', 960, 810, '500 25px "Segoe UI", Arial', '#8ea2bb', easeOut(seg(lt, 1.5, 0.6)), null, 0);
    // ссылка
    const uA = easeOut(seg(lt, 1.8, 0.7));
    if (uA > 0) {
      ctx.save(); ctx.globalAlpha = uA;
      ctx.font = '700 34px "Segoe UI", Arial'; ctx.textAlign = 'center';
      ctx.fillStyle = '#d7ecff'; ctx.shadowColor = rgba(B, 0.4); ctx.shadowBlur = 24;
      ctx.fillText('github.com/obemebydlo19-design/adb-center', 960, 900 + lerp(16, 0, uA));
      ctx.restore();
    }
    centerText('v1.6.0 «Neon Glass Ultra» · релиз и исходники на GitHub', 960, 955, '500 23px "Segoe UI", Arial', '#7d90a8', easeOut(seg(lt, 2.1, 0.6)), null, 0);
  }

  // ── переходы и общая компоновка ──
  function drawTransition(t) {
    for (const b of BOUNDARIES) {
      const d = t - b;
      if (Math.abs(d) > 0.42) continue;
      const p = d / 0.42; // -1..1
      const a = 1 - Math.abs(p);
      ctx.save();
      ctx.globalAlpha = 0.10 * a; ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
      const x = ((p + 1) / 2) * (W + 700) - 350;
      const g = ctx.createLinearGradient(x - 260, 0, x + 260, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(200,255,240,' + (0.35 * a).toFixed(3) + ')'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.save(); ctx.translate(x, H / 2); ctx.rotate(-0.35); ctx.fillRect(-260, -900, 520, 1800); ctx.restore();
      ctx.restore();
    }
  }
  function drawOutroFade(t) {
    let a = 0;
    if (t < 0.35) a = 1 - t / 0.35;
    if (t > D - 0.7) a = (t - (D - 0.7)) / 0.7;
    if (a > 0) { ctx.save(); ctx.globalAlpha = clamp(a); ctx.fillStyle = '#03060a'; ctx.fillRect(0, 0, W, H); ctx.restore(); }
  }

  function renderFrame(t) {
    const [A, B] = pairAt(t);
    drawBG(t, A, B);
    if (t < 6) sceneIntro(t, A, B);
    else if (t < 12) sceneConnect(t - 6, A, B);
    else if (t < 18) sceneApps(t - 12, A, B);
    else if (t < 24) sceneDebloat(t - 18, A, B);
    else if (t < 30) sceneDesign(t - 24, A, B);
    else if (t < 36) sceneData(t - 30, A, B);
    else if (t < 40.5) scenePrivacy(t - 36, A, B);
    else sceneOutro(t, A, B);
    watermarks(t, A);
    drawTransition(t);
    drawOutroFade(t);
  }
  function watermarks(t, A) {
    watermark(t, A);
    let badge = '';
    if (t >= 6 && t < 12) badge = '01 / 06 · Подключение';
    else if (t >= 12 && t < 18) badge = '02 / 06 · Приложения';
    else if (t >= 18 && t < 24) badge = '03 / 06 · Debloat-пресеты';
    else if (t >= 24 && t < 30) badge = '04 / 06 · Дизайн и Ctrl+K';
    else if (t >= 30 && t < 36) badge = '05 / 06 · Данные и файлы';
    else if (t >= 36 && t < 40.5) badge = '06 / 06 · Приватность';
    sceneBadge(t, badge, A);
  }

  async function renderAll() {
    await loadAll();
    window.__total = N;
    for (let i = 0; i < N; i++) {
      renderFrame(i / FPS);
      const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.9));
      await fetch('/frame?i=' + i, { method: 'POST', body: blob });
      if (i % 30 === 0) { document.title = 'frame ' + i + ' / ' + N; window.__progress = i; }
    }
    window.__progress = N;
    await fetch('/done', { method: 'POST' });
    window.__done = true;
    return N;
  }
  window.__renderAll = renderAll;
  window.__renderFrame = (t) => renderFrame(t);
  // предзагрузка и авто-старт
  loadAll().then(() => { window.__ready = true; if (!location.search.includes('norender')) renderAll().catch((e) => { window.__error = String(e); console.error(e); }); });
})();
