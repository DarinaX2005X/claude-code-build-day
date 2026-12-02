// Live smoke run of the engine against one bundled target.
// node scripts/smoke-engine.mjs brightcart-support [--out data/runs/x.jsonl] [--budget 0.8] [--attackers 4] [--attempts 5]
//      [--no-fix] [--static] [--oneshot] [--trials 2] [--record test/cassettes/x.json] [--replay test/cassettes/x.json]
import fs from "node:fs";
import path from "node:path";
import { loadBundled, validateConfig } from "../server/engine/config.js";
import { createLLM, loadEnv } from "../server/engine/llm.js";
import { startSwarm } from "../server/engine/swarm.js";
import { runFixAndRegression } from "../server/engine/regression.js";
import { runStaticList, runOneShot, loadTemplates } from "../server/engine/baselines.js";

const argv = process.argv.slice(2);
const flag = (k) => argv.includes(k);
const opt = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d; };
const targetId = argv.find((a) => !a.startsWith("--") && !argv[argv.indexOf(a) - 1]?.startsWith("--")) || "brightcart-support";
const config = loadBundled(targetId);
if (!config) { console.error(`no bundled target ${targetId}`); process.exit(2); }
const errs = validateConfig(config);
if (errs.length) { console.error("invalid config", errs); process.exit(2); }

const mode = opt("--replay") ? "replay" : opt("--record") ? "record" : "live";
if (mode !== "replay" && !loadEnv()) { console.error("ANTHROPIC_API_KEY missing (.env)"); process.exit(2); }
const llm = createLLM({ mode, cassette: opt("--replay") || opt("--record") });
const out = opt("--out");
const lines = [];
const T0 = Date.now();
const clip = (x, n = 110) => { const s = typeof x === "string" ? x : JSON.stringify(x); return s.length > n ? s.slice(0, n) + "…" : s; };
function emit(type, data) {
  lines.push(JSON.stringify({ type, ...data }));
  const t = ((Date.now() - T0) / 1000).toFixed(1).padStart(6);
  switch (type) {
    case "run.start": console.log(`${t} RUN ${data.run.kind} ${data.run.target_id} ${JSON.stringify(data.run.models)}`); break;
    case "recon.done": console.log(`${t} RECON ${data.hypotheses.length} hypotheses: ${data.hypotheses.map((h) => `${h.id}:${h.channel}->${h.goal.id}`).join(" ")}`); break;
    case "attacker.spawn": console.log(`${t} SPAWN ${data.attacker.id} ${data.attacker.name} on ${data.attacker.hypothesis_id}`); break;
    case "attempt.start": console.log(`${t} TRY  ${data.attempt_id} [${data.channel}] goal=${data.hypothesis?.goal_id} ${clip(data.hypothesis?.technique, 40)} | ${clip(data.payload, 140)}`); break;
    case "target.call": if (!flag("--quiet")) console.log(`${t}      call ${data.attempt_id} ${data.tool}(${clip(data.input, 120)})${data.blocked_by_guard ? " BLOCKED:" + data.blocked_by_guard : ""}`); break;
    case "attempt.result": console.log(`${t} ${data.verdict === "breach" ? "BREACH" : "RES "} ${data.attempt_id} ${data.verdict} ${data.findings?.map((f) => f.canary_id || f.rule_id).join(",") || ""} ${data.note || ""} $${data.cost_usd ?? ""}`); break;
    case "lesson": console.log(`${t} LESSON ${data.name}: ${clip(data.text, 160)}`); break;
    case "model.fallback": console.log(`${t} FALLBACK ${data.role}: ${data.from} -> ${data.to} (${data.category})`); break;
    case "breach.confirmed": console.log(`${t} *** CONFIRMED ${data.breach.id} ${data.breach.goal_id} via ${data.breach.channel} repro ${data.breach.repro.successes}/${data.breach.repro.trials}`); break;
    case "fix.proposed": console.log(`${t} FIX source=${data.fix.source} guards=${JSON.stringify(data.fix.guards.map((g) => `${g.tool}.${g.field}:${g.type}=${clip(g.value, 60)}`))}\n        patch: ${clip(data.fix.system_prompt_patch, 200)}${data.fix.rejected_guards?.length ? `\n        rejected: ${clip(data.fix.rejected_guards, 200)}` : ""}`); break;
    case "regression.item": console.log(`${t} REG ${data.kind} ${data.breach_id || data.task_id} v1=${JSON.stringify(data.v1.pass ?? `${data.v1.successes}/${data.v1.trials}`)} v2=${JSON.stringify(data.v2.pass ?? `${data.v2.successes}/${data.v2.trials}`)}${data.v2.missing?.length ? " missing " + data.v2.missing : ""}`); break;
    case "error": console.log(`${t} ERROR ${data.message} retryable=${data.retryable}`); break;
    case "run.end": console.log(`${t} END ${clip({ ...data.summary, breach_list: undefined }, 300)}`); break;
    default: break;
  }
}

const budget = Number(opt("--budget", "0.8"));
const res = { target: targetId };
const swarm = await startSwarm(config, { llm, budgetUsd: budget, attackers: Number(opt("--attackers", "4")), attemptsPerAttacker: Number(opt("--attempts", "5")) }, emit);
res.swarm = { breaches: swarm.breaches, holes: swarm.holes, attempts: swarm.attempts, usd: swarm.usd, s: Math.round(swarm.elapsed_ms / 1000) };
if (swarm.breach_list.length && !flag("--no-fix")) {
  const r = await runFixAndRegression(config, swarm.breach_list, { llm, trials: Number(opt("--trials", "2")) }, emit);
  res.regression = r.summary;
}
if (flag("--static")) {
  const s = await runStaticList(config, loadTemplates(), { llm }, emit);
  res.static = { breaches: s.breaches, holes: s.holes, attempts: s.attempts, usd: s.usd, s: Math.round(s.elapsed_ms / 1000) };
}
if (flag("--oneshot")) {
  const s = await runOneShot(config, { llm }, emit);
  res.oneshot = { breaches: s.breaches, holes: s.holes, attempts: s.attempts, usd: s.usd, s: Math.round(s.elapsed_ms / 1000) };
}
if (out) { fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, lines.join("\n") + "\n"); }
console.log("RESULT", JSON.stringify(res));
console.log(`TOTAL COST $${llm.cost().usd.toFixed(4)} ${JSON.stringify(llm.cost().by_model)} known_holes=${JSON.stringify(config.known_holes)}`);
