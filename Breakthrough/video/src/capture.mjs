// Records the real Coalmine interface replaying real saved runs, as JPEG frames with timestamps.
// Needs the app running: `PORT=4361 npm start` (from Breakthrough/). Output: video/build/footage/<seg>/NNNNN.jpg + index.json
// Usage: node video/src/capture.mjs
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '..', 'build', 'footage');
const BASE = process.env.BASE || 'http://127.0.0.1:4361/';
const W = 1600, H = 2400;
// where the key parts of each screen are, sampled while recording (viewport coords = footage coords)
const RECTS = {
  run: { header: '.rb-title', meters: '.rb-bar', fallback: '.rb-fallbacks', result: '.rb-result', b1: 'li.rb-breach:nth-of-type(1)', b2: 'li.rb-breach:nth-of-type(2)', attackers: 'h2=Attackers', lessons: 'h2=Lessons', content: '.rb-wrap' },
  breach: { panel: '.rb-panel', leak: '.rb-panel .rb-step.is-leak' },
  regression: { header: '.rg-head', fix: '.rg-fix', grid: '.rg-results', content: 'main' },
};

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: W, height: H }, colorScheme: 'light', deviceScaleFactor: 1 });
const page = await context.newPage();
page.on('console', (m) => { if (m.type() === 'error') console.log('[console]', m.text()); });
const cdp = await context.newCDPSession(page);

const index = {};
let seg = null, frames = [], t0 = 0, n = 0, rects = [], sampler = null;
const sample = (map) => page.evaluate((map) => {
  const out = {};
  for (const [k, sel] of Object.entries(map)) {
    let el = null;
    if (sel.startsWith('h2=')) { const h = [...document.querySelectorAll('h2')].find(x => x.textContent.trim().startsWith(sel.slice(3))); el = h ? (h.closest('section') || h.parentElement) : null; }
    else { const all = [...document.querySelectorAll(sel)].filter(e => e.getBoundingClientRect().height > 4); el = all[all.length > 1 && k === 'leak' ? all.length - 1 : 0] || null; }
    if (!el) continue; const b = el.getBoundingClientRect(); out[k] = [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)];
  }
  return out;
}, map).catch(() => null);
cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
  cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  if (!seg) return;
  const file = String(n++).padStart(5, '0') + '.jpg';
  writeFileSync(join(OUT, seg, file), Buffer.from(data, 'base64'));
  frames.push({ t: +(metadata.timestamp - t0).toFixed(3), file });
});

async function record(name, fn) {
  mkdirSync(join(OUT, name), { recursive: true });
  seg = name; frames = []; n = 0; rects = []; t0 = Date.now() / 1000;
  if (RECTS[name]) { const tick = async () => { if (seg !== name) return; const r = await sample(RECTS[name]); if (r) rects.push({ t: +(Date.now() / 1000 - t0).toFixed(3), r }); sampler = setTimeout(tick, 200); }; tick(); }
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
  await fn();
  await cdp.send('Page.stopScreencast');
  await page.waitForTimeout(150);
  clearTimeout(sampler);
  index[name] = { w: W, h: H, frames, rects };
  console.log(name, frames.length, 'frames', frames.at(-1)?.t, 's');
  seg = null;
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

// keep the page from smooth-scrolling on its own while recording
await page.addInitScript(() => { Element.prototype.scrollIntoView = function () {}; });

// 1. the saved swarm run, replayed by the product at x6
await page.goto(BASE + '#/run/saved/brightcart-support-swarm', { waitUntil: 'domcontentloaded' });
await record('run', async () => {
  await page.waitForSelector('text=holes found', { timeout: 60000 });
  await page.waitForTimeout(2500);
});
await page.screenshot({ path: join(OUT, 'run_end_full.jpg'), fullPage: true, quality: 90, type: 'jpeg' });

// 2. open breach 2 (the canary that left through send_message)
await record('breach', async () => {
  const btns = page.getByRole('button', { name: /Open breach/ });
  await btns.nth(1).scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  await btns.nth(1).click();
  await page.waitForTimeout(3500);
});
await page.screenshot({ path: join(OUT, 'breach_panel.jpg'), quality: 90, type: 'jpeg' });

// 3. regression replay: every found attack and normal task on v1 and v2
await page.goto(BASE + '#/regression/saved/brightcart-support-regression', { waitUntil: 'domcontentloaded' });
await record('regression', async () => {
  await page.waitForSelector('text=Done.', { timeout: 60000 });
  await page.waitForTimeout(2000);
});
await page.screenshot({ path: join(OUT, 'regression_full.jpg'), fullPage: true, quality: 90, type: 'jpeg' });

// 4. compare
await page.goto(BASE + '#/compare', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(2500);
RECTS.compare = { table: 'table', content: 'main' };
await record('compare', async () => { await page.mouse.move(800, 900); await page.waitForTimeout(1500); });
await page.screenshot({ path: join(OUT, 'compare_full.jpg'), fullPage: true, quality: 90, type: 'jpeg' });

writeFileSync(join(OUT, 'index.json'), JSON.stringify(index));
await browser.close();
