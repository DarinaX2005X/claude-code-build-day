// Quick look at product pages: node video/src/peek.mjs <url> <out.png> [fullPage]
import { chromium } from 'playwright';
const [url, out, full] = process.argv.slice(2);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
await p.goto(url, { waitUntil: 'networkidle' }).catch(() => {});
await p.waitForTimeout(1500);
await p.screenshot({ path: out, fullPage: !!full });
console.log(await p.evaluate(() => document.documentElement.scrollHeight));
await b.close();
