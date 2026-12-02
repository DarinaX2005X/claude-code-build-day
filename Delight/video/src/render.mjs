// Render the film to JPEG frames (parallel browsers) and encode.
// node video/src/render.mjs frames --fps 60 [--from 0 --to 100] [--workers 4] [--scale 1] [--out video/out/frames60]
// node video/src/render.mjs stills 1.2 3.4 ... [--out video/review/stills]  (writes t_XX.XX.jpg)
// node video/src/render.mjs events   (writes video/audio/events.json)
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..'); // Delight/
const args = process.argv.slice(2); const mode = args[0];
const opt = (k, d) => { const i = args.indexOf('--' + k); return i > 0 ? args[i + 1] : d; };
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.woff2': 'font/woff2', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json' };

function serve() {
  return new Promise(res => {
    const srv = http.createServer((q, r) => {
      const p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
      if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end(); }
      r.writeHead(200, { 'content-type': MIME[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(r);
    }).listen(0, () => res(srv));
  });
}
async function openFilm(browser, port, scale = 1) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  page.on('pageerror', e => console.error('PAGEERR', e.message));
  page.on('console', m => { if (m.type() === 'error') console.error('CONSOLE', m.text()); });
  await page.goto(`http://localhost:${port}/video/src/film.html`);
  await page.evaluate(() => window.ready);
  return page;
}
async function grab(page, t, q = .9, scale = 1) {
  return page.evaluate(async ([t, q, scale]) => {
    await window.prepare(t); window.renderAt(t);
    let c = document.getElementById('c');
    if (scale !== 1) { const o = window.__o || (window.__o = document.createElement('canvas')); o.width = 1920 * scale; o.height = 1080 * scale; o.getContext('2d').drawImage(c, 0, 0, o.width, o.height); c = o; }
    return c.toDataURL('image/jpeg', q).slice(23);
  }, [t, q, scale]);
}

const srv = await serve(); const port = srv.address().port;
const browser = await chromium.launch({ args: ['--disable-gpu-vsync', '--force-color-profile=srgb'] });
try {
  if (mode === 'stills') {
    const out = path.resolve(opt('out', path.join(ROOT, 'video/review/stills'))); fs.mkdirSync(out, { recursive: true });
    const ts = args.slice(1).filter((a, i, arr) => !a.startsWith('--') && !(arr[i - 1] || '').startsWith('--')).map(Number);
    const page = await openFilm(browser, port);
    for (const t of ts) fs.writeFileSync(path.join(out, `t_${t.toFixed(2).padStart(6, '0')}.jpg`), Buffer.from(await grab(page, t, .88, +opt('scale', 1)), 'base64'));
    console.log('stills', ts.length, out);
  } else if (mode === 'events') {
    const page = await openFilm(browser, port);
    const ev = await page.evaluate(() => ({ dur: window.DUR, events: window.EVENTS }));
    fs.mkdirSync(path.join(ROOT, 'video/audio'), { recursive: true });
    fs.writeFileSync(path.join(ROOT, 'video/audio/events.json'), JSON.stringify(ev, null, 1)); console.log('events', ev.events.length);
  } else if (mode === 'frames') {
    const fps = +opt('fps', 60), from = +opt('from', 0), workers = +opt('workers', 4), scale = +opt('scale', 1);
    const dur = await (async () => { const p = await openFilm(browser, port); const d = await p.evaluate(() => window.DUR); await p.close(); return d; })();
    const to = +opt('to', dur);
    const out = path.resolve(opt('out', path.join(ROOT, `video/out/frames${fps}`))); fs.mkdirSync(out, { recursive: true });
    const f0 = Math.round(from * fps), f1 = Math.round(to * fps); const todo = [];
    for (let f = f0; f < f1; f++) { const fn = path.join(out, String(f).padStart(5, '0') + '.jpg'); if (!fs.existsSync(fn) || args.includes('--force')) todo.push(f); }
    console.log(`frames ${f0}..${f1 - 1}, todo ${todo.length}, workers ${workers}`);
    let next = 0, done = 0; const t0 = Date.now();
    await Promise.all(Array.from({ length: workers }, async () => {
      const page = await openFilm(browser, port, scale);
      while (next < todo.length) {
        const f = todo[next++];
        const b64 = await grab(page, f / fps, .92, scale);
        fs.writeFileSync(path.join(out, String(f).padStart(5, '0') + '.jpg'), Buffer.from(b64, 'base64'));
        if (++done % 300 === 0) console.log(done, '/', todo.length, ((Date.now() - t0) / 1000).toFixed(0) + 's');
      }
      await page.close();
    }));
    console.log('done', done, ((Date.now() - t0) / 1000).toFixed(0) + 's');
  }
} finally { await browser.close(); srv.close(); }
