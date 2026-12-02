import { test } from '@playwright/test';
test('probe', async ({ page }) => {
  await page.goto('/a/sir-epidemic-2026');
  await page.waitForTimeout(1500);
  console.log('POS ' + JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('.pill, h1, .fig, .dek, .fig__status')].map(e=>e.className+':'+Math.round(e.getBoundingClientRect().top+scrollY)+'/'+Math.round(e.getBoundingClientRect().height)))));
});
