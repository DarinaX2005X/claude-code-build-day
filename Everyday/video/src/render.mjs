// Renders the film from renderAt(t) with Playwright and encodes with ffmpeg.
//   node src/render.mjs --stills 1.2,5.5 --out review/stills      stills as JPEG
//   node src/render.mjs --fps 30 --workers 4 --out out/preview.mp4  picture only
//   node src/render.mjs --fps 60 --workers 4 --out out/picture.mp4 [--from 0 --to 14]
// Always writes out/events.json (picture events for audio.py).
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VIDEO = path.join(HERE, '..');
const ROOT = path.join(VIDEO, '..'); // Everyday/
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const FPS = +arg('fps', 60), WORKERS = +arg('workers', 4);
const OUT = path.resolve(VIDEO, arg('out', 'out/picture.mp4'));
const STILLS = arg('stills', null);

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.png': 'image/png', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const URL0 = `http://127.0.0.1:${server.address().port}/video/src/film.html`;

const browser = await chromium.launch({ args: ['--disable-gpu-vsync'] });
async function openPage() {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('pageerror', e => console.error('pageerror', e.message));
  await page.goto(URL0);
  await page.waitForFunction(() => window.FILM_READY === true, null, { timeout: 60000 });
  return page;
}
const grab = page => page.evaluate(async t => { await window.renderAt(t); return document.querySelector('canvas').toDataURL('image/jpeg', 0.93).slice(23); }, 0);
async function frameAt(page, t) {
  const b64 = await page.evaluate(async t => { await window.renderAt(t); return document.querySelector('canvas').toDataURL('image/jpeg', 0.93).slice(23); }, t);
  return Buffer.from(b64, 'base64');
}

const first = await openPage();
const events = await first.evaluate(() => ({ duration: E.DURATION, events: window.EVENTS }));
fs.mkdirSync(path.join(VIDEO, 'out'), { recursive: true });
fs.writeFileSync(path.join(VIDEO, 'out', 'events.json'), JSON.stringify(events, null, 1));

if (STILLS) {
  fs.mkdirSync(OUT, { recursive: true });
  for (const t of STILLS.split(',').map(Number)) fs.writeFileSync(path.join(OUT, `t${t.toFixed(2).padStart(6, '0')}.jpg`), await frameAt(first, t));
  console.log('stills ->', OUT);
} else {
  const from = +arg('from', 0), to = +arg('to', events.duration);
  const f0 = Math.round(from * FPS), f1 = Math.round(to * FPS);
  const n = f1 - f0, per = Math.ceil(n / WORKERS);
  const t0 = Date.now();
  const parts = [];
  await Promise.all([...Array(WORKERS)].map(async (_, w) => {
    const a = f0 + w * per, b = Math.min(f1, a + per);
    if (a >= b) return;
    const page = w === 0 ? first : await openPage();
    const part = OUT.replace(/\.mp4$/, `.part${w}.mp4`);
    parts[w] = part;
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
      '-vf', 'scale=in_range=pc:out_range=tv,format=yuv420p', '-c:v', 'h264_nvenc', '-preset', 'p6', '-rc', 'vbr', '-cq', '21', '-b:v', '0', '-maxrate', '12M', '-bufsize', '24M', '-g', String(FPS * 2), '-pix_fmt', 'yuv420p', part], { stdio: ['pipe', 'inherit', 'inherit'] });
    for (let f = a; f < b; f++) {
      const buf = await frameAt(page, f / FPS);
      if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
      if (w === 0 && (f - a) % 300 === 0) console.log(`worker0 ${f - a}/${b - a}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    }
    ff.stdin.end();
    await new Promise(r => ff.on('close', r));
  }));
  const missing = parts.filter(p => p && (!fs.existsSync(p) || fs.statSync(p).size < 1000));
  if (missing.length) { console.error('missing parts (encoder failed):', missing.join(', ')); process.exit(2); }
  const list = OUT.replace(/\.mp4$/, '.txt');
  fs.writeFileSync(list, parts.filter(Boolean).map(p => `file '${p.replace(/\\/g, '/')}'`).join('\n'));
  await new Promise(r => spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', OUT], { stdio: 'inherit' }).on('close', r));
  for (const p of [...parts.filter(Boolean), list]) { try { fs.unlinkSync(p); } catch { /* still locked on Windows; harmless */ } }
  console.log(`picture -> ${OUT}  ${n} frames in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
}
await browser.close();
server.close();
