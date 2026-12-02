// Quick look at the real app screens (dev aid). node video/src/peek.mjs <outdir>
import { chromium } from 'playwright';
const out = process.argv[2];
const base = 'http://127.0.0.1:4361/';
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1600, height: 900 }, colorScheme: 'dark' });
p.on('console', m => { if (m.type()==='error') console.log('console', m.text()); });
await p.goto(base + '#/run/saved/brightcart-support-swarm');
for (const s of [0.5, 2, 4, 6, 9, 12, 16, 20, 26]) {
  await p.waitForTimeout((s - (globalThis.last||0))*1000); globalThis.last = s;
  await p.screenshot({ path: `${out}/run_${String(s).padStart(4,'0')}.png` });
}
await p.screenshot({ path: `${out}/run_full.png`, fullPage: true });
await p.goto(base + '#/regression/saved/brightcart-support-regression'); globalThis.last=0;
for (const s of [1, 4, 8, 14]) { await p.waitForTimeout((s - globalThis.last)*1000); globalThis.last=s; await p.screenshot({ path: `${out}/reg_${s}.png` }); }
await p.screenshot({ path: `${out}/reg_full.png`, fullPage: true });
await p.goto(base + '#/compare'); await p.waitForTimeout(2500);
await p.screenshot({ path: `${out}/cmp.png` , fullPage: true});
await p.goto(base); await p.waitForTimeout(3000);
await p.screenshot({ path: `${out}/home.png` });
await b.close();
