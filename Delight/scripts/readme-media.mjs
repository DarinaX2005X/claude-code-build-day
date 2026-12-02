// Re-captures the README screenshots from the running app: node scripts/readme-media.mjs [baseUrl]
import { chromium } from '@playwright/test';
import fs from 'node:fs/promises';

const base = process.argv[2] || 'http://127.0.0.1:5317';
await fs.mkdir('docs/readme', { recursive: true });
const browser = await chromium.launch();
const shot = async (url, file, { scheme = 'light', width = 1280, height = 800, prep } = {}) => {
  const page = await browser.newPage({ viewport: { width, height }, colorScheme: scheme, deviceScaleFactor: 1 });
  await page.goto(base + url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(3500);
  if (prep) await prep(page);
  await page.screenshot({ path: `docs/readme/${file}` });
  await page.close();
};
await shot('/', 'landing.png');
await shot('/a/kuramoto-3d-2021', 'article.png', {
  prep: async (p) => { await p.evaluate(() => document.querySelector('figure, .figure')?.scrollIntoView({ block: 'start' })); await p.waitForTimeout(600); },
});
await shot('/build/replay?replay=kuramoto-3d-2021', 'build.png', { scheme: 'dark', prep: async (p) => { await p.getByText(/reproduced/i).first().waitFor({ timeout: 30000 }); await p.waitForTimeout(800); } });
await shot('/a/sir-epidemic-2026', 'phone.png', { scheme: 'dark', width: 375, height: 812, prep: async (p) => { await p.evaluate(() => document.querySelector('figure, .figure')?.scrollIntoView({ block: 'start' })); await p.waitForTimeout(600); } });
await browser.close();
console.log('saved docs/readme/*.png');
