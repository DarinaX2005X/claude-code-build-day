// Capture real product footage from the running Thaw server as JPEG frame sequences.
// node video/src/capture.mjs <shot> [--base http://localhost:5317]
// shots: landing | build | article | fail     -> video/footage/<shot>/00000.jpg ... + meta.json {n,fps}
// Real-time shots are screenshot loops resampled to a fixed fps by nearest timestamp.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(HERE, '..', 'footage');
const args = process.argv.slice(2); const shot = args[0];
const opt = (k, d) => { const i = args.indexOf('--' + k); return i > 0 ? args[i + 1] : d; };
const BASE = opt('base', 'http://localhost:5317');

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, colorScheme: 'light', reducedMotion: 'no-preference' });
page.on('pageerror', e => console.error('PAGEERR', e.message));
const raw = []; // {t, buf, m}
let mouse = null; let down = 0; const mv = async (x, y) => { mouse = [Math.round(x), Math.round(y)]; await page.mouse.move(x, y); };
const t0 = () => performance.now();
async function snap(t) { raw.push({ t, m: mouse, d: down, buf: await page.screenshot({ type: 'jpeg', quality: 90 }) }); }
async function loop(seconds, start = t0(), act) { const end = start + seconds * 1000; while (t0() < end) { if (act) await act((t0() - start) / 1000); await snap((t0() - start) / 1000); } }
function write(name, fps, { stepped = false } = {}) {
  const dir = path.join(OUT, name); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  let n = 0;
  if (stepped) { raw.forEach((r, i) => fs.writeFileSync(path.join(dir, String(i).padStart(5, '0') + '.jpg'), r.buf)); n = raw.length; }
  else {
    const dur = raw[raw.length - 1].t; n = Math.floor(dur * fps) + 1; let j = 0;
    for (let i = 0; i < n; i++) { const t = i / fps; while (j < raw.length - 1 && Math.abs(raw[j + 1].t - t) <= Math.abs(raw[j].t - t)) j++; fs.writeFileSync(path.join(dir, String(i).padStart(5, '0') + '.jpg'), raw[j].buf); }
  }
  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ mouse: stepped ? raw.map(r => r.m) : null, down: stepped ? raw.map(r => r.d || 0) : null, n, fps, raw: raw.length, rawDur: raw.length ? raw[raw.length - 1].t : 0 }));
  console.log(name, 'frames', n, 'raw', raw.length, 'dur', raw.length ? raw[raw.length - 1].t.toFixed(1) : 0);
}

try {
  if (shot === 'landing') {
    if (!args.includes('--motion')) await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(BASE + '/', { waitUntil: 'networkidle' }); await page.waitForTimeout(1200);
    const input = page.locator('input[type="url"], input[type="text"], input[name*="arxiv" i], input').first();
    const ib = await input.boundingBox(); mouse = [Math.round(ib.x + ib.width * .3), Math.round(ib.y + ib.height / 2)];
    const id = 'https://arxiv.org/abs/2609.21904';
    for (let i = 0; i < 12; i++) await snap(0);
    await input.click(); for (let i = 0; i < 4; i++) await snap(0);
    for (let i = 1; i <= id.length; i++) { await input.fill(id.slice(0, i)); const b = await page.screenshot({ type: 'jpeg', quality: 90 }); raw.push({ t: 0, m: mouse, d: 0, buf: b }); raw.push({ t: 0, m: mouse, d: 0, buf: b }); }
    const btn = page.locator('button').filter({ hasText: /build/i }).first(); const bb = await btn.boundingBox().catch(() => null);
    if (bb) { mouse = [Math.round(bb.x + bb.width / 2), Math.round(bb.y + bb.height / 2)]; await page.mouse.move(mouse[0], mouse[1]); }
    for (let i = 0; i < 24; i++) await snap(0);
    write('landing', 30, { stepped: true });
  } else if (shot === 'build') {
    const slug = opt('slug', 'kuramoto-3d-2021');
    await page.goto(`${BASE}/build/replay?replay=${slug}`, { waitUntil: 'domcontentloaded' });
    const s = t0(); const max = +opt('max', 80);
    // keep the newest part of the proof in view, as a reader would
    await loop(max, s, async (t) => { if (Math.floor(t * 4) % 2 === 0) await page.evaluate(() => { const h = document.documentElement.scrollHeight; if (h > innerHeight + 40) window.scrollTo({ top: h - innerHeight, behavior: 'instant' }); }).catch(() => {}); });
    write('build', 15);
  } else if (shot === 'article' || shot === 'article4') {
    await page.goto(`${BASE}/a/sir-epidemic-2026`, { waitUntil: 'networkidle' }); await page.waitForTimeout(800);
    const figIdx = shot === 'article' ? 1 : 0;
    const fig = page.locator('.fig').nth(figIdx); await fig.scrollIntoViewIfNeeded();
    const box0 = await fig.boundingBox(); await page.evaluate(y => window.scrollBy(0, y), box0.y - 40); await page.waitForTimeout(500);
    const slider = fig.locator('input[type="range"]').first(); const sb = await slider.boundingBox();
    // stepped capture: 25 frames hold, then drag the beta thumb from the paper value leftwards
    const val = await slider.evaluate(e => ({ v: +e.value, min: +e.min, max: +e.max }));
    const xOf = v => sb.x + 10 + (sb.width - 20) * (v - val.min) / (val.max - val.min);
    const y = sb.y + sb.height / 2;
    for (let i = 0; i < 30; i++) await snap(i / 30);
    await mv(xOf(val.v) + 300, y + 200); for (let i = 0; i < 12; i++) { const u = (i + 1) / 12; await mv(xOf(val.v) + 300 * (1 - u), y + 200 * (1 - u)); await snap(0); }
    await page.mouse.down(); down = 1; for (let i = 0; i < 4; i++) await snap(0);
    const target = +opt('to', 0.45); const steps = 70;
    for (let i = 1; i <= steps; i++) { const u = i / steps; const e = u < .5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2; await mv(xOf(val.v + (target - val.v) * e), y); await snap(0); }
    for (let i = 0; i < 20; i++) await snap(0);
    // and back up past the paper value
    const t2 = +opt('to2', 2.6);
    for (let i = 1; i <= 60; i++) { const u = i / 60; const e = u < .5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2; await mv(xOf(target + (t2 - target) * e), y); await snap(0); }
    await page.mouse.up(); down = 0; for (let i = 0; i < 25; i++) await snap(0);
    write(shot, 30, { stepped: true });
  } else if (shot === 'fail') {
    await page.goto(`${BASE}/a/opinion-clusters-2001`, { waitUntil: 'networkidle' }); await page.waitForTimeout(800);
    const fig = page.locator('.fig').first(); const b = await fig.boundingBox(); await page.evaluate(y => window.scrollBy(0, y), b.y - 60); await page.waitForTimeout(500);
    for (let i = 0; i < 10; i++) await snap(i);
    write('fail', 30, { stepped: true });
  } else if (shot === 'page') { // full-page still: --url
    await page.goto(BASE + opt('url', '/'), { waitUntil: 'networkidle' }); await page.waitForTimeout(1500);
    raw.push({ t: 0, buf: await page.screenshot({ type: 'jpeg', quality: 90, fullPage: true }) }); write(opt('name', 'page'), 1, { stepped: true });
  }
} finally { await browser.close(); }
