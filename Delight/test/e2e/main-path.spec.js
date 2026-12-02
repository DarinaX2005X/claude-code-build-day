// Main path in a real browser, against a server without an API key (saved runs only).
// Any console error or unhandled promise rejection fails the test.
import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }, info) => {
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error' && !/status of (400|404) /.test(m.text())) problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  info.problems = problems;
});
test.afterEach(async ({}, info) => {
  expect(info.problems, 'console errors').toEqual([]);
});

test('landing explains the product and lists saved examples', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('h1')).toContainText('figures');
  const cards = page.locator('#examples a[href^="/a/"]');
  await expect(cards.first()).toBeVisible();
  expect(await cards.count()).toBeGreaterThanOrEqual(6);
});

test('an example article shows the original figure and a live figure that moves', async ({ page }) => {
  await page.goto('/a/sir-epidemic-2026');
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.locator('img[src*="/files/sir-epidemic-2026/"]').first()).toBeVisible();
  const live = page.locator('svg path').filter({ hasNot: page.locator('xx') });
  const slider = page.locator('input[type="range"]').first();
  await expect(slider).toBeVisible();
  // figures start their simulator only when they come near the screen
  await slider.scrollIntoViewIfNeeded();
  // wait for the sandboxed simulator to draw
  await page.waitForFunction(() => [...document.querySelectorAll('svg path')].some((p) => (p.getAttribute('d') || '').length > 200));
  const before = await page.evaluate(() => [...document.querySelectorAll('svg path')].map((p) => p.getAttribute('d')).join('|'));
  await slider.focus();
  for (let i = 0; i < 15; i++) await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(400);
  const after = await page.evaluate(() => [...document.querySelectorAll('svg path')].map((p) => p.getAttribute('d')).join('|'));
  expect(after).not.toEqual(before);
  await expect(page.getByText(/Matches|within/).first()).toBeVisible();
  expect(live).toBeTruthy();
});

test('a paper with no rebuildable figure says so', async ({ page }) => {
  await page.goto('/a/wealth-model-2025');
  await expect(page.getByText(/No figure/i).first()).toBeVisible();
});

test('an unknown article shows a not-found state with a way home', async ({ page }) => {
  await page.goto('/a/no-such-paper');
  await expect(page.locator('a[href="/"]').first()).toBeVisible();
});

test('building without a key explains how to add one', async ({ page }) => {
  await page.goto('/');
  await page.fill('#arxiv', '2003.06031');
  await page.locator('#start button[type="submit"], #start button').first().click();
  await expect(page.getByText(/API key/i).first()).toBeVisible();
});

test('a replay of a saved build runs to the end', async ({ page }) => {
  await page.goto('/build/replay?replay=sir-epidemic-2026');
  await expect(page.getByText(/Replay/i).first()).toBeVisible();
  await expect(page.getByText(/reproduced/i).first()).toBeVisible({ timeout: 25000 });
});

test('the API refuses writes from another origin and bad input', async ({ request }) => {
  const foreign = await request.post('/api/build', { headers: { Origin: 'null', 'Content-Type': 'application/json' }, data: { arxiv: '2003.06031' } });
  expect(foreign.status()).toBe(403);
  const edit = await request.put('/api/articles/sir-epidemic-2026', { data: { title: 'x' } });
  expect(edit.status()).toBe(403);
});

test('the theme menu opens over the article and switches the theme', async ({ page }) => {
  await page.goto('/a/sir-epidemic-2026');
  await expect(page.locator('h1')).toBeVisible();
  await page.locator('.theme-switch__btn').click();
  await page.getByRole('menuitemradio', { name: 'Dark' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('a program that does not run scripts still gets the article, the site map and clear errors', async ({ request }) => {
  const html = await (await request.get('/a/kuramoto-3d-2021')).text();
  expect(html).toContain('<h1>Shrinking a sphere of oscillators into a few equations</h1>');
  expect(html).toContain('application/ld+json');
  expect(html).toMatch(/matches the printed figure: 1\.0% of the y-axis span off/);
  expect((await request.get('/a/no-such-paper')).status()).toBe(404);
  expect((await request.get('/%E0%A4%A')).status()).toBe(400);
  expect((await request.post('/index.html')).status()).toBe(405);
  expect(await (await request.get('/robots.txt')).text()).toContain('Sitemap:');
  expect(await (await request.get('/sitemap.xml')).text()).toContain('/a/kuramoto-3d-2021');
  expect(await (await request.get('/llms.txt')).text()).toContain('/api/articles/kuramoto-3d-2021');
  const first = await request.get('/styles/base.css');
  const again = await request.get('/styles/base.css', { headers: { 'If-None-Match': first.headers().etag } });
  expect(again.status()).toBe(304);
});
