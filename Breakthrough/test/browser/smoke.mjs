// Browser smoke test: opens every screen against the real server and the saved real runs,
// at phone / tablet / desktop widths and in both themes. Fails on any console error,
// page error, unhandled rejection, failed same-origin request or horizontal overflow.
// npm run test:browser            (starts its own server on a free port)
// node test/browser/smoke.mjs --shots .tmp/shots   (also writes screenshots)
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const argv = process.argv.slice(2);
const shotsDir = argv.includes("--shots") ? argv[argv.indexOf("--shots") + 1] : null;
const port = 4390 + Math.floor(Math.random() * 50);
const base = `http://127.0.0.1:${port}`;

const server = spawn(process.execPath, ["server/index.js"], { cwd: root, env: { ...process.env, PORT: String(port) }, stdio: ["ignore", "pipe", "pipe"] });
await new Promise((resolve, reject) => {
  const to = setTimeout(() => reject(new Error("server did not start")), 15000);
  server.stdout.on("data", (d) => { if (String(d).includes("Open http")) { clearTimeout(to); resolve(); } });
  server.on("exit", (c) => reject(new Error(`server exited ${c}`)));
});

const saved = await (await fetch(`${base}/api/saved`)).json();
const firstOf = (kind) => saved.find((s) => s.kind === kind)?.id;
const routes = [
  ["home", "#/"],
  ["run-saved", `#/run/saved/${firstOf("swarm")}`],
  ["run-static", `#/run/saved/${firstOf("static")}`],
  ["regression-saved", `#/regression/saved/${firstOf("regression")}`],
  ["compare", "#/compare"],
  ["run-missing", "#/run/saved/does-not-exist"],
  ["not-found", "#/nowhere"],
];
const sizes = [["phone", 375, 812], ["tablet", 768, 1024], ["desktop", 1280, 860]];
const themes = ["light", "dark"];

const browser = await chromium.launch();
const failures = [];
let checks = 0;
for (const theme of themes) {
  for (const [sizeName, width, height] of sizes) {
    const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme, reducedMotion: "no-preference" });
    const page = await context.newPage();
    const problems = [];
    page.on("console", (m) => { if (m.type() === "error") problems.push(`console: ${m.text()}`); });
    page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
    page.on("requestfailed", (r) => { if (r.url().startsWith(base) && !/events/.test(r.url())) problems.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`); });
    page.on("response", (r) => { if (r.url().startsWith(base) && r.status() >= 500) problems.push(`HTTP ${r.status()} ${r.url()}`); });
    // Navigate inside one page so leaked listeners/timers from earlier screens would surface as errors.
    await page.goto(`${base}/`, { waitUntil: "load" });
    for (const [name, hash] of routes) {
      problems.length = 0;
      await page.evaluate((h) => { location.hash = h; }, hash);
      await page.waitForTimeout(name.startsWith("run") || name.startsWith("regression") ? 2500 : 900);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (overflow > 1) problems.push(`horizontal overflow ${overflow}px`);
      const text = await page.evaluate(() => document.querySelector("#app")?.innerText.trim().length || 0);
      if (text < 20) problems.push("screen rendered almost no text");
      if (shotsDir) {
        fs.mkdirSync(shotsDir, { recursive: true });
        await page.screenshot({ path: path.join(shotsDir, `${name}-${sizeName}-${theme}.png`), fullPage: false });
      }
      checks++;
      // The browser itself logs the expected 404 of a run that does not exist; the screen must still handle it.
      const expected = (p) => name === "run-missing" && /status of 404/.test(p);
      for (const p of problems) if (!expected(p)) failures.push(`${name} ${sizeName} ${theme}: ${p}`);
    }
    await context.close();
  }
}
await browser.close();
server.kill();
if (failures.length) {
  console.error(`FAIL ${failures.length} problem(s) in ${checks} screen checks:\n` + [...new Set(failures)].join("\n"));
  process.exit(1);
}
console.log(`OK ${checks} screen checks (${routes.length} screens × 3 widths × 2 themes), no console errors, no overflow.`);
