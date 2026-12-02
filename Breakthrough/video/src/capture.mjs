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
const W = 1600, H = 1800;

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: W, height: H }, colorScheme: 'light', deviceScaleFactor: 1 });
const page = await context.newPage();
page.on('console', (m) => { if (m.type() === 'error') console.log('[console]', m.text()); });
const cdp = await context.newCDPSession(page);

const index = {};
let seg = null, frames = [], t0 = 0, n = 0;
cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
  cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  if (!seg) return;
  const file = String(n++).padStart(5, '0') + '.jpg';
  writeFileSync(join(OUT, seg, file), Buffer.from(data, 'base64'));
  frames.push({ t: +(metadata.timestamp - t0).toFixed(3), file });
});

async function record(name, fn) {
  mkdirSync(join(OUT, name), { recursive: true });
  seg = name; frames = []; n = 0; t0 = Date.now() / 1000;
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
  await fn();
  await cdp.send('Page.stopScreencast');
  await page.waitForTimeout(150);
  index[name] = { w: W, h: H, frames };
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
await page.screenshot({ path: join(OUT, 'compare_full.jpg'), fullPage: true, quality: 90, type: 'jpeg' });

writeFileSync(join(OUT, 'index.json'), JSON.stringify(index));
await browser.close();
