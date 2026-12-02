// Records the real Tieout product at 1920x1080 for the film: screenshots of real pages and the
// page-space rectangles of the elements the film points at. Writes ../footage/*.png and footage-manifest.js.
// Usage: node src/record.mjs   (server must run: PORT=5197 node server/index.js)
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, '..', 'footage');
const BASE = process.env.BASE || 'http://localhost:5197';
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1, colorScheme: 'dark', reducedMotion: 'reduce' });
const page = await context.newPage();
const M = {};

// smallest element whose own text contains `text`, plus its ancestors' rects (page coords)
async function rectsOf(text, opts = {}) {
  return page.evaluate(([text, within, sel]) => {
    const root = within ? [...document.querySelectorAll('h1,h2,h3')].find(h => h.textContent.trim().startsWith(within))?.closest('section') || document.body : document.body;
    let best = null;
    for (const el of root.querySelectorAll(sel || '*')) {
      if (!el.textContent.includes(text)) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (!best || r.width * r.height <= best.r.width * best.r.height) best = { el, r };
    }
    if (!best) return null;
    const out = [];
    let el = best.el;
    for (let i = 0; i < 7 && el && el !== document.body; i++, el = el.parentElement) {
      const r = el.getBoundingClientRect();
      out.push({ tag: el.tagName.toLowerCase(), cls: String(el.className).slice(0, 60), x: Math.round(r.left + scrollX), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height) });
    }
    return out;
  }, [text, opts.within || null, opts.sel || null]);
}
const settle = ms => page.waitForTimeout(ms);
async function shot(name, full = false) {
  await page.screenshot({ path: path.join(OUT, name + '.png'), fullPage: full });
  const size = await page.evaluate(() => ({ w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight }));
  return { img: 'footage/' + name + '.png', w: 1920, h: full ? size.h : 1080 };
}

// 1. home
await page.goto(BASE + '/', { waitUntil: 'networkidle' });
await settle(1500);
M.home = { ...(await shot('home', true)), url: 'localhost:5197', rects: { card: await rectsOf('Southpoint', { sel: 'button,a,article' }), h1: await rectsOf('spreadsheet', { sel: 'h1' }), example: await rectsOf('open a real example', { sel: 'a,button' }), examples: await rectsOf('Southpoint', { sel: 'section' }) } };

// 2. open the saved Southpoint example
const res = await page.evaluate(async () => {
  const r = await fetch('/api/examples/southpoint-gas-model-versions/open', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  return r.json();
});
const id = res.id || res.toolId || (res.tool && res.tool.id) || (res.url || '').split('/').filter(Boolean).pop();
console.log('opened', JSON.stringify(res).slice(0, 200), '->', id);

// 3. report of version 1 (the one with the I34 error)
await page.goto(`${BASE}/tool/${id}?v=1`, { waitUntil: 'networkidle' });
await settle(2000);
M.report = {
  ...(await shot('report', true)), url: `localhost:5197/tool/${id}?v=1`,
  rects: {
    title: await rectsOf('Southpoint Gas Model', { sel: 'h1' }),
    proof: await rectsOf('inputs give the same results'),
    errors: await rectsOf('Errors found in the sheet', { sel: 'h2' }),
    issue: await rectsOf('leaves out', { sel: 'article' }),
    why: await rectsOf('skips I8', { sel: 'p,div' }),
    fix: await rectsOf('SUM(I8:I33)'),
    impact: await rectsOf('99.7%', { sel: 'p,div,strong' }),
    how: await rectsOf('How it was proved', { sel: 'h2' }),
    program: await rectsOf('The program', { sel: 'h2' }),
    code: await rectsOf('function calculate', { sel: 'pre' }),
    openForm: await rectsOf('Open form', { sel: 'a,button' }),
  },
};

// 4. team form: type a value, the result updates
await page.goto(`${BASE}/t/${id}`, { waitUntil: 'networkidle' });
await settle(1500);
const input = page.locator('input[type="number"], input[inputmode="decimal"], input').first();
const inRect = await input.evaluate(el => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left + scrollX), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height), label: (el.labels && el.labels[0] && el.labels[0].textContent.trim()) || el.name || '', value: el.value }; });
const form = { url: `localhost:5197/t/${id}`, frames: [], rects: { input: inRect, result: await rectsOf('Total Gas Usage', { sel: 'section' }), title: await rectsOf('Southpoint', { sel: 'h1' }) } };
form.frames.push(await shot('form0'));
await input.click();
await input.press('Control+A');
let i = 1;
for (const ch of '520') {
  await input.press(ch === '5' ? 'Digit5' : ch === '2' ? 'Digit2' : 'Digit0');
  await settle(450);
  form.frames.push(await shot('form' + i++));
}
await settle(900);
form.frames.push(await shot('form' + i++));
form.rects.resultAfter = await rectsOf('Total Gas Usage', { sel: 'section' });
M.form = form;

// 5. versions screen
await page.goto(`${BASE}/tool/${id}/versions`, { waitUntil: 'networkidle' });
await settle(1500);
M.versions = { ...(await shot('versions', true)), url: `localhost:5197/tool/${id}/versions`, rects: { sentence: await rectsOf('changed for 99.75', { sel: 'h2,h3,p,div' }), strip: await rectsOf('same inputs run through', { sel: 'div' }), title: await rectsOf('Versions', { sel: 'h1' }) } };

fs.writeFileSync(path.join(HERE, 'footage-manifest.js'), '// written by record.mjs from the real product\nwindow.FOOT = ' + JSON.stringify(M, null, 1) + ';\n');
console.log(JSON.stringify(M, null, 1).slice(0, 4000));
await browser.close();
