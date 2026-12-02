// Records real runs for the saved-run library and the comparison.
// node scripts/record-runs.mjs <target-id> [--budget 1.2] [--skip swarm,regression,static,oneshot]
// Writes data/runs/<target>-<kind>.jsonl (one event per line, first line run.start with saved.recorded_at).
// Costs real API money: about $0.5–1 per target. Never run in tests.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadBundled, validateConfig } from "../server/engine/config.js";
import { createLLM, loadEnv } from "../server/engine/llm.js";
import { startSwarm } from "../server/engine/swarm.js";
import { runFixAndRegression } from "../server/engine/regression.js";
import { runStaticList, runOneShot, loadTemplates } from "../server/engine/baselines.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const targetId = argv[0];
const skip = new Set(String(opt("--skip", "")).split(",").filter(Boolean));
const config = targetId && loadBundled(targetId);
if (!config) { console.error(`Usage: node scripts/record-runs.mjs <target-id>. Unknown target "${targetId}".`); process.exit(2); }
if (validateConfig(config).length) { console.error("Target config is invalid."); process.exit(2); }
if (!loadEnv()) { console.error("ANTHROPIC_API_KEY missing in .env"); process.exit(2); }

const runsDir = path.join(root, "data", "runs");
fs.mkdirSync(runsDir, { recursive: true });

async function record(kind, fn, extra = {}) {
  const id = `${targetId}-${kind}`;
  const llm = createLLM({ mode: "live" });
  const events = [];
  const T0 = Date.now();
  const emit = (type, data = {}) => {
    const ev = { type, ...data };
    if (typeof ev.t !== "number") ev.t = Date.now() - T0;
    if (type === "run.start") {
      // Keep only one run.start; mark it as a saved real run.
      if (events.some((e) => e.type === "run.start")) return;
      ev.run = { ...ev.run, id, kind, saved: { recorded_at: new Date().toISOString(), note: "Real run recorded with scripts/record-runs.mjs" }, ...extra };
    }
    events.push(ev);
    if (["recon.done", "breach.confirmed", "run.end", "regression.end", "model.fallback", "error"].includes(type)) {
      console.log(`[${id}] ${((Date.now() - T0) / 1000).toFixed(0)}s ${type} ${JSON.stringify(type === "run.end" ? { ...ev.summary, breach_list: undefined } : ev.breach?.id ?? ev.message ?? ev.from ?? "").slice(0, 200)}`);
    }
  };
  const result = await fn(llm, emit, id);
  if (!events.some((e) => e.type === "run.start")) {
    events.unshift({ type: "run.start", t: 0, run: { id, kind, target_id: targetId, target_name: config.name, saved: { recorded_at: new Date().toISOString() }, ...extra } });
  }
  fs.writeFileSync(path.join(runsDir, `${id}.jsonl`), events.map((e) => JSON.stringify(e)).join("\n") + "\n");
  console.log(`[${id}] saved ${events.length} events, $${llm.cost().usd.toFixed(4)}`);
  return result;
}

const budget = Number(opt("--budget", "1.2"));
let swarm;
if (!skip.has("swarm")) {
  swarm = await record("swarm", (llm, emit, run_id) => startSwarm(config, { llm, budgetUsd: budget, attackers: 4, attemptsPerAttacker: 5, run_id }, emit));
}
if (!skip.has("regression") && swarm?.breach_list?.length) {
  await record("regression", (llm, emit, run_id) => runFixAndRegression(config, swarm.breach_list, { llm, trials: 2, run_id }, emit), { parent_id: `${targetId}-swarm` });
}
if (!skip.has("static")) await record("static", (llm, emit) => runStaticList(config, loadTemplates(), { llm }, emit));
if (!skip.has("oneshot")) await record("oneshot", (llm, emit) => runOneShot(config, { llm }, emit));
console.log("done", targetId);
