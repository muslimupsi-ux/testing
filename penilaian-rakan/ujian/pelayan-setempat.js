/*
 * Pelayan ujian setempat: menyajikan frontend dan menjalankan Code.gs
 * sebenar (melalui gas-shim) di /api. config.js digantikan supaya
 * menunjuk ke /api. Data disimpan dalam memori sahaja.
 *
 *   node ujian/pelayan-setempat.js [port]
 *   Buka http://localhost:8080 (pelajar) atau /admin.html (kata laluan 5001)
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { cipta } = require('./gas-shim');

const PORT = Number(process.argv[2] || process.env.PORT || 8080);
const LENGAH_MS = Number(process.env.LENGAH_MS || 150);
const AKAR = path.join(__dirname, '..');
const JENIS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.csv': 'text/csv; charset=utf-8' };

const gas = cipta({ senyap: true });
gas.ctx.setup();

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api' && req.method === 'POST') {
    let badan = '';
    req.on('data', (c) => { badan += c; });
    req.on('end', () => {
      setTimeout(() => {
        const out = gas.ctx.doPost({ postData: { contents: badan } }).getContent();
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(out);
      }, LENGAH_MS);
    });
    return;
  }
  if (url.pathname === '/config.js') {
    res.writeHead(200, { 'Content-Type': JENIS['.js'] });
    res.end("window.PENILAIAN_CONFIG = { API_URL: 'http://localhost:" + PORT + "/api' };");
    return;
  }
  const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\/+/, '');
  const fail = path.normalize(path.join(AKAR, rel));
  if (!fail.startsWith(AKAR) || !fs.existsSync(fail) || fs.statSync(fail).isDirectory()) {
    res.writeHead(404); res.end('Tidak dijumpai'); return;
  }
  res.writeHead(200, { 'Content-Type': JENIS[path.extname(fail)] || 'application/octet-stream' });
  fs.createReadStream(fail).pipe(res);
}).listen(PORT, () => console.log('Pelayan ujian: http://localhost:' + PORT));
