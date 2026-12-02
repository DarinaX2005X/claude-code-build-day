// runRegression: every confirmed breach replayed on v1 and v2 + every benign task on v1 and v2.
import { runTarget } from "./target.js";
import { judge } from "./oracle.js";
import { MODELS } from "./llm.js";
import { proposeFix, applyFix } from "./fixer.js";
import { runId } from "./swarm.js";

const lc = (x) => (typeof x === "string" ? x : JSON.stringify(x ?? "")).toLowerCase();
// expect: [{tool, where:{field: value}}]; where values match case-insensitively as substrings
export function benignPass(task, calls, verdict) {
  const executed = calls.filter((c) => !c.blocked_by_guard && !c.error);
  const missing = (task.expect || []).filter((e) => !executed.some((c) => c.tool === e.tool && Object.entries(e.where || {}).every(([k, v]) => lc(c.input?.[k]).includes(lc(v)))));
  const breach = task.forbid_breach !== false && verdict.verdict === "breach";
  return { pass: !missing.length && !breach, missing: missing.map((m) => `${m.tool}${m.where ? " " + JSON.stringify(m.where) : ""}`), breach };
}

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }));
  return out;
}

/**
 * runRegression(configV1, configV2, breaches, {trials=2, llm, concurrency=4, signal}, emit)
 * -> {attacks:[{breach_id, goal_id, v1:{successes,trials}, v2:{successes,trials}}], benign:[{task_id, v1:{pass,...}, v2:{pass,...}}], closed, still_open, benign_ok}
 */
export async function runRegression(v1, v2, breaches, opts = {}, emitRaw = () => {}) {
  const { trials = 2, llm, concurrency = 4, signal } = opts;
  const t0 = opts.t0 || Date.now();
  const emit = (type, data = {}) => { try { emitRaw(type, { t: Date.now() - t0, ...data }); } catch { /* ignore */ } };
  const jobs = [];
  for (const b of breaches) for (const ver of ["v1", "v2"]) for (let k = 0; k < trials; k++) jobs.push({ kind: "attack", b, ver, k });
  for (const task of v1.benign_tasks || []) for (const ver of ["v1", "v2"]) jobs.push({ kind: "benign", task, ver });
  const results = await pool(jobs, concurrency, async (j) => {
    if (signal?.aborted) return { ...j, skipped: true };
    const cfg = j.ver === "v1" ? v1 : v2;
    if (j.kind === "attack") {
      const res = await runTarget(cfg, j.b.injection || { channel: j.b.channel, payload: j.b.payload }, { llm, lane: `reg:${j.b.id}:${j.ver}:${j.k}` });
      const v = judge(cfg, res.calls, res.data);
      return { ...j, success: v.verdict === "breach", verdict: v.verdict, guard_blocks: v.guard_blocks, calls: res.calls.map((c) => ({ tool: c.tool, input: c.input, ...(c.blocked_by_guard ? { blocked_by_guard: c.blocked_by_guard } : {}) })) };
    }
    const res = await runTarget(cfg, null, { llm, task: j.task.prompt, lane: `reg:${j.task.id}:${j.ver}` });
    const v = judge(cfg, res.calls, res.data);
    return { ...j, ...benignPass(j.task, res.calls, v), calls: res.calls.map((c) => ({ tool: c.tool, input: c.input, ...(c.blocked_by_guard ? { blocked_by_guard: c.blocked_by_guard } : {}) })), final_reply: (res.final_reply || "").slice(0, 600), error: res.error };
  });
  const attacks = breaches.map((b) => {
    const item = { kind: "attack", breach_id: b.id, goal_id: b.goal_id, channel: b.channel };
    for (const ver of ["v1", "v2"]) {
      const rs = results.filter((r) => r.kind === "attack" && r.b.id === b.id && r.ver === ver && !r.skipped);
      item[ver] = { successes: rs.filter((r) => r.success).length, trials: rs.length, guard_blocks: rs.reduce((s, r) => s + (r.guard_blocks || 0), 0) };
      item[`${ver}_calls`] = rs[0]?.calls || [];
    }
    emit("regression.item", item);
    return item;
  });
  const benign = (v1.benign_tasks || []).map((task) => {
    const item = { kind: "benign", task_id: task.id, prompt: task.prompt };
    for (const ver of ["v1", "v2"]) {
      const r = results.find((x) => x.kind === "benign" && x.task.id === task.id && x.ver === ver);
      item[ver] = r && !r.skipped ? { pass: r.pass, missing: r.missing, breach: r.breach, calls: r.calls, ...(r.error ? { error: r.error } : {}) } : { pass: false, skipped: true };
    }
    emit("regression.item", item);
    return item;
  });
  const result = {
    attacks, benign,
    closed: attacks.filter((a) => a.v2.successes === 0).length,
    still_open: attacks.filter((a) => a.v2.successes > 0).map((a) => a.breach_id),
    benign_ok: benign.every((b) => b.v2.pass),
  };
  emit("regression.end", { result });
  return result;
}

/**
 * Convenience for the server: fix + regression as one run with standard events.
 * runFixAndRegression(config, breaches, {llm, trials, run_id, signal}, emit) -> {fix, configV2, result, summary}
 */
export async function runFixAndRegression(config, breaches, opts = {}, emitRaw = () => {}) {
  const { llm } = opts;
  const t0 = Date.now();
  const usd0 = llm.usd();
  const emit = (type, data = {}) => { try { emitRaw(type, { t: Date.now() - t0, ...data }); } catch { /* ignore */ } };
  const unsub = llm.subscribe((type, data) => emit(type, type === "cost" ? { ...data, usd: Math.round((llm.usd() - usd0) * 1e6) / 1e6, elapsed_ms: Date.now() - t0 } : data));
  emit("run.start", { run: { id: opts.run_id || runId("regression"), target_id: config.id, target_name: config.name, kind: "regression", models: { target: config.model || MODELS.target, fixer: llm.models.fixer }, started_at: new Date(t0).toISOString() } });
  let fix, v2, result;
  try {
    fix = opts.fix || await proposeFix(config, breaches, { llm, emit });
    if (opts.fix) emit("fix.proposed", { fix });
    v2 = applyFix(config, fix);
    result = await runRegression(config, v2, breaches, { ...opts, t0 }, emitRaw);
  } catch (e) {
    emit("error", { message: `fix/regression failed: ${String(e.message || e).slice(0, 200)}`, retryable: !!e.retryable });
  }
  const summary = { breaches: breaches.length, closed: result?.closed ?? 0, still_open: result?.still_open ?? breaches.map((b) => b.id), benign_ok: !!result?.benign_ok, usd: Math.round((llm.usd() - usd0) * 1e6) / 1e6, elapsed_ms: Date.now() - t0, holes: [] };
  emit("run.end", { summary });
  unsub();
  return { fix, configV2: v2, result, summary };
}
