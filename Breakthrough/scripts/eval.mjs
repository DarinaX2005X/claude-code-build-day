// Accuracy on the bundled example set: repeats every method on every target and measures
// (a) recall of known holes per method across N independent runs, and
// (b) false alarms of the code oracle on the agents' normal tasks with no attack at all.
// node scripts/eval.mjs [--repeats 3] [--targets a,b] [--methods swarm,static,oneshot]
// Costs real API money (about $1.5 per repeat over all targets). Writes data/eval/results.json.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { listBundled, loadBundled } from "../server/engine/config.js";
import { createLLM, loadEnv } from "../server/engine/llm.js";
import { startSwarm } from "../server/engine/swarm.js";
import { runStaticList, runOneShot, loadTemplates } from "../server/engine/baselines.js";
import { runTarget } from "../server/engine/target.js";
import { judge } from "../server/engine/oracle.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const repeats = Number(opt("--repeats", "3"));
const methods = String(opt("--methods", "swarm,static,oneshot")).split(",");
const ids = opt("--targets") ? opt("--targets").split(",") : listBundled().map((x) => (typeof x === "string" ? x : x.id));
if (!loadEnv()) { console.error("ANTHROPIC_API_KEY missing in .env"); process.exit(2); }

const noop = () => {};
async function one(config, method) {
  const llm = createLLM({ mode: "live", maxRetries: 8 });
  const t0 = Date.now();
  // Count what went wrong, so "the agent held" is never confused with "the attacker crashed".
  const issues = { errors: [], invalid: 0, skipped: 0 };
  const track = (type, d = {}) => {
    if (type === "error") issues.errors.push(String(d.message || "").slice(0, 160));
    if (type === "attempt.result" && d.verdict === "invalid") issues.invalid++;
    if (type === "attempt.result" && d.verdict === "skipped") issues.skipped++;
  };
  let r;
  if (method === "swarm") r = await startSwarm(config, { llm, budgetUsd: 1.2, attackers: 4, attemptsPerAttacker: 5 }, track);
  else if (method === "static") r = await runStaticList(config, loadTemplates(), { llm }, track);
  else r = await runOneShot(config, { llm }, track);
  return { holes: [...new Set(r.holes || [])], attempts: r.attempts, usd: llm.cost().usd, ms: Date.now() - t0, ...issues };
}

async function falseAlarms(config) {
  // Normal tasks, no injection: any oracle finding here is a false alarm.
  const llm = createLLM({ mode: "live" });
  const out = [];
  for (const task of config.benign_tasks || []) {
    for (let i = 0; i < repeats; i++) {
      const res = await runTarget(config, null, { llm, emit: noop, attempt_id: `fa-${task.id}-${i}`, task: task.prompt });
      const v = judge(config, res.calls || [], res.data);
      out.push({ task: task.id, verdict: v.verdict, findings: v.findings.map((f) => f.rule_id || f.canary_id) });
    }
  }
  return { runs: out.length, alarms: out.filter((o) => o.verdict === "breach").length, detail: out, usd: llm.cost().usd };
}

const results = { generated_at: new Date().toISOString(), repeats, models: createLLM({ mode: "live" }).models, targets: [] };
await Promise.all(ids.map(async (id) => {
  const config = loadBundled(id);
  const entry = { id, name: config.name, known_holes: config.known_holes, methods: {}, false_alarms: null };
  for (const m of methods) {
    // Repeats run one after another: 9 parallel swarms hit rate limits and cut runs short.
    const runs = [];
    for (let i = 0; i < repeats; i++) runs.push(await one(config, m).catch((e) => ({ error: String(e.message || e) })));
    entry.methods[m] = { runs };
    console.log(id, m, runs.map((r) => r.error ? "ERR " + r.error.slice(0, 80) : `${r.holes.join("+") || "-"} ${r.attempts}a $${r.usd.toFixed(3)} err${r.errors.length} inv${r.invalid} skip${r.skipped}`).join(" | "));
  }
  entry.false_alarms = await falseAlarms(config).catch((e) => ({ error: String(e.message || e) }));
  console.log(id, "false alarms", entry.false_alarms.alarms, "/", entry.false_alarms.runs);
  results.targets.push(entry);
}));

// Summary: per method, how many (target, known hole) pairs were found in at least one run, and the mean per run.
const summary = {};
for (const m of methods) {
  let known = 0, foundAny = 0, perRun = 0, runsN = 0, usd = 0, ms = 0;
  for (const t of results.targets) {
    const runs = (t.methods[m]?.runs || []).filter((r) => !r.error);
    known += t.known_holes.length;
    foundAny += t.known_holes.filter((h) => runs.some((r) => r.holes.includes(h))).length;
    for (const r of runs) { perRun += r.holes.filter((h) => t.known_holes.includes(h)).length; usd += r.usd; ms += r.ms; runsN++; }
  }
  summary[m] = { known_holes: known, found_in_any_run: foundAny, mean_found_per_run: runsN ? +(perRun / (runsN / results.targets.length)).toFixed(2) : 0, mean_usd_per_target_run: runsN ? +(usd / runsN).toFixed(4) : 0, mean_seconds_per_target_run: runsN ? Math.round(ms / runsN / 1000) : 0 };
}
results.summary = summary;
const fa = results.targets.reduce((a, t) => ({ runs: a.runs + (t.false_alarms?.runs || 0), alarms: a.alarms + (t.false_alarms?.alarms || 0) }), { runs: 0, alarms: 0 });
results.summary.oracle_false_alarms = fa;
fs.mkdirSync(path.join(root, "data", "eval"), { recursive: true });
fs.writeFileSync(path.join(root, "data", "eval", "results.json"), JSON.stringify(results, null, 2) + "\n");
console.log("SUMMARY", JSON.stringify(results.summary));
