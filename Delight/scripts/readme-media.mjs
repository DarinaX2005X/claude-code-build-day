// Re-captures the README screenshots from the running app (saved runs only, no API calls).
// usage: npm start, then  node scripts/readme-media.mjs [http://127.0.0.1:5317]
import { chromium } from 'playwright';

const BASE = process.argv[2] || 'http://127.0.0.1:5317';
const OUT = new URL('../docs/readme/', import.meta.url);
const out = (name) => decodeURIComponent(new URL(name, OUT).pathname).replace(/^\/([A-Za-z]:)/, '$1');
const browser = await chromium.launch();

async function page(viewport, theme = 'light') {
  const p = await browser.newPage({ viewport, deviceScaleFactor: 1, colorScheme: theme });
  await p.addInitScript((t) => { try { localStorage.setItem('thaw-theme', t); } catch {} }, theme);
  return p;
}

// landing: the first screen with the hero comparison
{
  const p = await page({ width: 1440, height: 900 });
  await p.goto(`${BASE}/`); await p.waitForTimeout(2500);
  await p.screenshot({ path: out('shot-landing.jpg'), quality: 82, type: 'jpeg' });
  await p.close();
}
// article: the printed figure beside the live rebuild, with the verdict
{
  const p = await page({ width: 1440, height: 900 });
  await p.goto(`${BASE}/a/kuramoto-3d-2021`); await p.waitForTimeout(1500);
  const fig = p.locator('figure').first();
  await fig.scrollIntoViewIfNeeded(); await p.waitForTimeout(2500);
  const box = await fig.boundingBox();
  await p.evaluate((y) => window.scrollTo(0, y - 150), box.y + (await p.evaluate(() => scrollY)));
  await p.waitForTimeout(1200);
  await p.screenshot({ path: out('shot-article.jpg'), quality: 82, type: 'jpeg' });
  await p.close();
}
// build: a replay of a saved run, after the failed attempt and the repair
{
  const p = await page({ width: 1440, height: 900 }, 'dark');
  await p.goto(`${BASE}/build/replay?replay=kuramoto-3d-2021`); await p.waitForTimeout(30000);
  await p.screenshot({ path: out('shot-build.jpg'), quality: 82, type: 'jpeg' });
  await p.close();
}
// phone: the article in dark theme
{
  const p = await page({ width: 390, height: 844 }, 'dark');
  await p.goto(`${BASE}/a/sir-epidemic-2026`); await p.waitForTimeout(1500);
  const fig = p.locator('figure').first();
  await fig.scrollIntoViewIfNeeded(); await p.waitForTimeout(2500);
  await p.screenshot({ path: out('shot-phone.jpg'), quality: 82, type: 'jpeg' });
  await p.close();
}
await browser.close();
console.log('saved docs/readme/shot-*.jpg');
