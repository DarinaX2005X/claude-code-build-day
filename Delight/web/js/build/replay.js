// Replay of a saved run: `/build/replay?replay=<slug>`. Plays a recorded event stream
// (`article.events`) when the run has one, otherwise rebuilds the same event
// sequence from the article's log, stage records and attempts. Long waits are shortened;
// every time and cost shown comes from the saved run. The page labels it as a replay.
import { createSimulator } from '/js/chart/sim.js';

const TEXT = {
  open: () => 'Opening the PDF',
  read: () => 'Reading the paper and its figures',
  digitize: (f) => `Reading numbers off ${f}`,
  build: (f, n) => (n > 1 ? `Repairing the simulation (attempt ${n})` : `Writing a simulation of ${f}`),
  verify: (f) => `Checking against ${f}`,
  write: () => 'Writing the article',
};
const MODEL_STAGES = new Set(['read', 'digitize', 'build', 'write']);

async function runCode(code, params) {
  if (!code) return null;
  const sim = createSimulator(code);
  try {
    const p = Object.fromEntries((params || []).map((q) => [q.key, q.paperValue]));
    return await Promise.race([sim.run(p), new Promise((r) => setTimeout(() => r(null), 4000))]);
  } catch { return null; } finally { sim.destroy(); }
}

// Live curve of every attempt whose code was saved (older runs keep only the best attempt's code).
async function runAttempts(fig) {
  const out = new Map();
  const best = fig.verification?.attempts?.reduce((b, at) => (at.worstNrmse != null && (!b || at.worstNrmse < b.worstNrmse) ? at : b), null);
  for (const at of fig.verification?.attempts ?? []) {
    const code = at.code ?? (best && best.n === at.n ? fig.code : null);
    out.set(at.n, { code, result: await runCode(code, at.params ?? fig.params) });
  }
  return out;
}

function synthesize(a, liveByFig) {
  const out = [];
  const recs = [...(a.run?.stages ?? [])];
  const take = (stage) => { const i = recs.findIndex((s) => s.stage === stage); return i < 0 ? null : recs.splice(i, 1)[0]; };
  const figs = new Map((a.figures ?? []).map((f) => [f.id, f]));
  const models = a.run?.models ?? {};
  const bestN = new Map();
  for (const f of a.figures ?? []) {
    let best = null;
    for (const at of f.verification?.attempts ?? []) if (at.worstNrmse != null && (!best || at.worstNrmse < best.worstNrmse)) best = at;
    bestN.set(f.id, best?.n ?? null);
  }
  let open = null;
  const push = (t, e) => out.push({ t, e });
  const done = (t) => {
    if (!open) return;
    if (open.closed) { open = null; return; }
    const rec = MODEL_STAGES.has(open.stage) ? take(open.stage) : null;
    push(t, { type: 'stage', stage: open.stage, state: 'done', seconds: rec ? Number(rec.seconds) : Math.max(0, t - open.t), usd: rec ? rec.usd : undefined });
    open = null;
  };
  let prevT = 0;
  const log = a.log ?? [];
  for (let i = 0; i < log.length; i++) {
    const l = log[i];
    if (!open || open.stage !== l.stage || (l.stage === 'build' && l.kind === 'found' && open.n !== l.attempt)) {
      // the previous stage closed when its last line was written; this one ran until its first line
      if (open) done(prevT);
      const label = figs.get(l.figure)?.paperLabel ?? 'the figure';
      const startT = prevT + 0.001;
      push(startT, { type: 'stage', stage: l.stage, state: 'start', model: models[l.stage] ?? null, text: TEXT[l.stage]?.(label, l.attempt) ?? '' });
      open = { stage: l.stage, t: startT, n: l.attempt };
      if (l.stage !== 'verify') done(l.t);
      if (!open) open = { stage: l.stage, t: startT, n: l.attempt, closed: true };
    }
    push(l.t, { type: 'log', ...l });
    const f = figs.get(l.figure);
    if (l.stage === 'digitize' && l.kind === 'found' && f) {
      push(l.t, { type: 'digitized', figure: f.id, label: f.paperLabel, axes: f.axes, series: f.series.map((s) => ({ key: s.key, label: s.label, source: s.source, points: f.digitized?.[s.key] ?? [] })), image: f.image ?? `${f.id}.png` });
    }
    if (l.stage === 'verify' && f && l.attempt) {
      const at = f.verification.attempts.find((x) => x.n === l.attempt);
      if (at) {
        const run = liveByFig.get(f.id)?.get(at.n);
        push(l.t, { type: 'attempt', figure: f.id, attempt: at, code: run?.code ?? null, params: f.params, live: run?.result ?? null });
        done(l.t);
        if (at.n === f.verification.attempts.length) push(l.t, { type: 'figure', figure: f.id, status: f.verification.status, note: f.verification.note });
      }
    }
    prevT = l.t;
  }
  done(prevT);
  push(prevT, { type: 'done', slug: a.slug, totalUsd: a.run?.totalUsd ?? 0, totalSeconds: Number(a.run?.totalSeconds ?? prevT) });
  return out;
}

/** Load a saved run. Resolves {article, events:[{t, e}]} or throws with .code = 'not_found'. */
export async function loadReplay(slug) {
  const r = await fetch(`/api/articles/${encodeURIComponent(slug)}`);
  if (!r.ok) { const err = new Error('There is no saved run with this name.'); err.code = 'not_found'; throw err; }
  const article = await r.json();
  // a run saved with its raw event stream replays that stream exactly
  const list = Array.isArray(article.events) ? article.events : null;
  if (list?.length) {
    const t0 = list[0].at ?? 0;
    return { article, events: list.map((e) => ({ t: ((e.at ?? t0) - t0) / 1000, e })) };
  }
  const live = new Map();
  await Promise.all((article.figures ?? []).map(async (f) => live.set(f.id, await runAttempts(f))));
  return { article, events: synthesize(article, live) };
}

/** Play events through `emit`, shortening long waits. Returns stop(). */
export function playReplay(events, emit) {
  const base = Date.now();
  let i = 0, timer = 0, stopped = false;
  const step = () => {
    if (stopped || i >= events.length) return;
    const { t, e } = events[i];
    emit({ ...e, at: base + t * 1000 });
    const next = events[i + 1];
    i++;
    if (!next) return;
    const real = Math.max(0, next.t - t) * 1000;
    let wait = Math.min(real, 1600);
    if (e.type === 'log') wait = Math.max(wait, e.kind === 'equation' ? 160 : 220);
    if (e.type === 'stage' && e.state === 'start') wait = Math.max(wait, 700);
    if (e.type === 'digitized') wait = Math.max(wait, 1600);
    if (e.type === 'attempt') wait = Math.max(wait, 2200);
    timer = setTimeout(step, wait);
  };
  timer = setTimeout(step, 500);
  return () => { stopped = true; clearTimeout(timer); };
}
