// Renders video/src/film.html frame by frame to MP4, writes events.json for audio.py, muxes mix.wav if present.
// node video/src/render.mjs [--from 0 --to 112 --fps 30 --workers 4 --out video/coalmine-demo.mp4] [--stills 1,5.5,9]
import { chromium } from 'playwright';
import http from 'node:http';
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { join, dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const BUILD = join(ROOT, 'video', 'build');
const FF = process.env.FFMPEG || 'C:\\Program Files\\ffmpeg-7.1-full_build\\bin\\ffmpeg.exe';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const FPS = +arg('fps', 30), FROM = +arg('from', 0), TO = +arg('to', 112), WORKERS = +arg('workers', 4);
const OUT = resolve(ROOT, arg('out', 'video/coalmine-demo.mp4'));
mkdirSync(BUILD, { recursive: true });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = http.createServer((q, r) => {
  const p = join(ROOT, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !existsSync(p) || statSync(p).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); r.end(readFileSync(p));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const URL_ = `http://127.0.0.1:${server.address().port}/video/src/film.html`;
const browser = await chromium.launch();

async function openPage() {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  page.on('console', m => { if (m.type() === 'error') console.log('[film]', m.text()); });
  await page.goto(URL_); await page.evaluate(() => window.READY);
  return page;
}
const grab = page => page.evaluate(async t => { await window.frame(t); return document.getElementById('c').toDataURL('image/jpeg', .93).split(',')[1]; }, 0);

try {
  const first = await openPage();
  writeFileSync(join(BUILD, 'events.json'), JSON.stringify(await first.evaluate(() => window.EVENTS()), null, 1));
  const stills = arg('stills', null);
  if (stills) {
    const dir = join(ROOT, 'video', 'review', 'stills'); mkdirSync(dir, { recursive: true });
    for (const t of stills.split(',').map(Number)) {
      const b64 = await first.evaluate(async t => { await window.frame(t); return document.getElementById('c').toDataURL('image/jpeg', .9).split(',')[1]; }, t);
      writeFileSync(join(dir, `t${t.toFixed(2).padStart(6, '0')}.jpg`), Buffer.from(b64, 'base64'));
    }
    console.log('stills in', dir);
  } else {
    const n0 = Math.round(FROM * FPS), n1 = Math.round(TO * FPS), per = Math.ceil((n1 - n0) / WORKERS);
    const parts = [];
    await Promise.all([...Array(WORKERS)].map(async (_, w) => {
      const a = n0 + w * per, b = Math.min(n1, a + per); if (a >= b) return;
      const page = w === 0 ? first : await openPage();
      const part = join(BUILD, `part${w}.mp4`); parts[w] = part;
      const ff = spawn(FF, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
        '-vf', 'scale=in_range=pc:out_range=tv,format=yuv420p', '-c:v', 'h264_nvenc', '-preset', 'p7', '-rc', 'vbr', '-cq', '25', '-b:v', '2800k', '-maxrate', '3500k', '-bufsize', '7M', '-g', String(FPS * 2), part], { stdio: ['pipe', 'inherit', 'inherit'] });
      for (let n = a; n < b; n++) {
        const b64 = await page.evaluate(async t => { await window.frame(t); return document.getElementById('c').toDataURL('image/jpeg', .93).split(',')[1]; }, n / FPS);
        if (!ff.stdin.write(Buffer.from(b64, 'base64'))) await new Promise(r => ff.stdin.once('drain', r));
        if ((n - a) % 150 === 0) console.log(`worker ${w}: frame ${n}/${b}`);
      }
      ff.stdin.end(); await new Promise(r => ff.on('close', r));
    }));
    const list = join(BUILD, 'parts.txt'); writeFileSync(list, parts.filter(Boolean).map(p => `file '${p.replace(/\\/g, '/')}'`).join('\n'));
    const pic = join(BUILD, 'picture.mp4');
    spawnSync(FF, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', pic], { stdio: 'inherit' });
    const mix = join(BUILD, 'mix.wav');
    if (existsSync(mix) && FROM === 0) {
      spawnSync(FF, ['-y', '-loglevel', 'error', '-i', pic, '-i', mix, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-t', String(TO - FROM), '-movflags', '+faststart', OUT], { stdio: 'inherit' });
    } else {
      spawnSync(FF, ['-y', '-loglevel', 'error', '-i', pic, '-c', 'copy', '-movflags', '+faststart', OUT], { stdio: 'inherit' });
      console.log('no mix.wav muxed (run: python video/src/audio.py, then re-run render)');
    }
    console.log('wrote', OUT);
  }
} finally { await browser.close(); server.close(); }
