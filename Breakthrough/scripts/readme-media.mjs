// Re-creates the README screenshots and the moving capture from a running app.
//   node server/index.js            (in another terminal)
//   BASE=http://127.0.0.1:4317/ node scripts/readme-media.mjs
// Needs playwright (already in node_modules) and ffmpeg (FFMPEG env, or on PATH).
import { chromium } from 'playwright';
import { mkdirSync, mkdtempSync, readdirSync, statSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = (process.env.BASE || 'http://127.0.0.1:4317/').replace(/\/?$/, '/');
const FFMPEG = process.env.FFMPEG || (process.platform === 'win32' ? 'C:/Program Files/ffmpeg-7.1-full_build/bin/ffmpeg.exe' : 'ffmpeg');
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'readme');
mkdirSync(OUT, { recursive: true });
const RUN = '#/run/saved/brightcart-support-swarm';
const REG = '#/regression/saved/brightcart-support-regression';
const ctxOpts = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: 'light', reducedMotion: 'no-preference' };
const init = () => { try { localStorage.setItem('coalmine-theme', 'light'); } catch {} };

const browser = await chromium.launch();
const ctx = await browser.newContext(ctxOpts);
await ctx.addInitScript(init);
const page = await ctx.newPage();
const shot = (name) => page.screenshot({ path: path.join(OUT, name), type: 'jpeg', quality: 82 });
const go = async (hash) => { await page.goto(BASE + hash); await page.reload(); await page.waitForTimeout(800); };

// 1. first screen
await go('');
await page.waitForTimeout(3500);
await shot('shot-home.jpg');

// 2. finished saved run
await go(RUN);
await page.getByRole('button', { name: 'Skip to end' }).click();
await page.getByText(/holes? found/i).first().waitFor({ timeout: 60000 });
await page.waitForTimeout(1200);
await page.locator('.rb-breach').first().waitFor();
await page.evaluate(() => {
  const h = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && /holes? found/i.test(e.textContent));
  const top = (h || document.querySelector('.rb-breach')).getBoundingClientRect().top + window.scrollY;
  window.scrollTo(0, top - 120);
});
await page.waitForTimeout(600);
await shot('shot-run.jpg');

// 3. breach panel of breach 2
await page.locator('.rb-breach').nth(1).getByRole('button', { name: 'Open breach' }).click();
await page.waitForTimeout(1500);
await shot('shot-breach.jpg');
await page.keyboard.press('Escape');

// 4. regression
await go(REG);
await page.getByText(/^Done/).first().waitFor({ timeout: 90000 });
await page.waitForTimeout(1200);
await page.locator('.rg-colhead').scrollIntoViewIfNeeded();
await page.evaluate(() => window.scrollBy(0, document.querySelector('.rg-colhead').getBoundingClientRect().top - 175));
await page.waitForTimeout(500);
await shot('shot-regression.jpg');

// 5. compare
await go('#/compare');
await page.locator('table').first().waitFor({ timeout: 30000 });
await page.waitForTimeout(1000);
await shot('shot-compare.jpg');
await ctx.close();

// 6. moving capture: the saved run replaying at x6 until the first breach card appears
const tmp = mkdtempSync(path.join(tmpdir(), 'cm-loop-'));
const vctx = await browser.newContext({ ...ctxOpts, viewport: { width: 960, height: 600 }, recordVideo: { dir: tmp, size: { width: 960, height: 600 } } });
await vctx.addInitScript(init);
const vp = await vctx.newPage();
const t0 = Date.now();
await vp.goto(BASE + RUN);
await vp.waitForTimeout(300);
await vp.locator('[data-speed="6"]').click();
await vp.locator('.rb-breach').first().waitFor({ timeout: 90000 });
await vp.waitForTimeout(2500);
const tEnd = (Date.now() - t0) / 1000;
await vctx.close();
await browser.close();

const webm = readdirSync(tmp).filter((f) => f.endsWith('.webm')).map((f) => path.join(tmp, f))[0];
const run = (args) => { const r = spawnSync(FFMPEG, args, { stdio: 'inherit' }); if (r.error || r.status) throw r.error ||  new Error('ffmpeg failed'); };
// the clip starts at the click (just after the page loads) and is cut to at most 12 s
const clip = Math.min(12, tEnd - 0.7);
run(['-y', '-i', webm, '-ss', '0.7', '-t', String(clip), '-vf', 'fps=12,scale=720:-1:flags=lanczos', '-loop', '0', '-c:v', 'libwebp_anim', '-quality', '70', '-compression_level', '6', path.join(OUT, 'loop.webp')]);
if (process.env.KEEP_TMP) console.log('kept', tmp); else rmSync(tmp, { recursive: true, force: true });
for (const f of readdirSync(OUT).filter((f) => /^(shot-|loop)/.test(f))) console.log(f, Math.round(statSync(path.join(OUT, f)).size / 1024) + ' KB');
