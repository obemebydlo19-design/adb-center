// Локальный сервер для пересборки трейлера.
// Запуск: node server.js  (из папки media/trailer), затем открыть http://127.0.0.1:47100/ в Chromium/Edge.
// Кадры складываются в frames/, по завершении создаётся done.txt.
const http = require('http');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'); // корень репозитория (adb-center)
const HERE = __dirname;
const FRAMES = path.join(HERE, 'frames');
fs.mkdirSync(FRAMES, { recursive: true });
const PORT = 47100;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.wav': 'audio/wav', '.svg': 'image/svg+xml', '.json': 'application/json' };
function sendFile(res, p, type) {
  fs.readFile(p, (e, b) => {
    if (e) { res.writeHead(404); res.end('not found: ' + p); return; }
    res.writeHead(200, { 'Content-Type': type || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(b);
  });
}
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (req.method === 'POST' && u.pathname === '/frame') {
    const i = parseInt(u.searchParams.get('i'), 10);
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try { fs.writeFileSync(path.join(FRAMES, String(i).padStart(5, '0') + '.jpg'), Buffer.concat(chunks)); } catch (e) {}
      res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok');
    });
    return;
  }
  if (req.method === 'POST' && u.pathname === '/done') {
    fs.writeFileSync(path.join(HERE, 'done.txt'), String(Date.now()));
    res.writeHead(200); res.end('done'); return;
  }
  if (u.pathname === '/') return sendFile(res, path.join(HERE, 'trailer.html'), MIME['.html']);
  if (u.pathname.startsWith('/src/')) return sendFile(res, path.join(HERE, u.pathname.slice(5)), MIME[path.extname(u.pathname)]);
  if (u.pathname.startsWith('/assets/')) return sendFile(res, path.join(ROOT, 'assets', u.pathname.slice(8)), MIME[path.extname(u.pathname)]);
  if (u.pathname.startsWith('/icons/')) return sendFile(res, path.join(HERE, 'icons', u.pathname.slice(7)), MIME[path.extname(u.pathname)]);
  if (u.pathname === '/audio.wav') return sendFile(res, path.join(HERE, 'audio.wav'), 'audio/wav');
  sendFile(res, path.join(HERE, u.pathname.slice(1)), MIME[path.extname(u.pathname)]);
});
server.listen(PORT, '127.0.0.1', () => console.log('trailer server http://127.0.0.1:' + PORT));
