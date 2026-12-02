// Numerical comparison of a simulation result with points digitized from the original figure.
export const THRESHOLDS = { reproduced: 0.06, partial: 0.15 };

function toAxis(v, scale) {
  if (scale === 'log') return v > 0 ? Math.log10(v) : NaN;
  return v;
}

function interp(xs, ys, x) {
  if (x < xs[0] || x > xs[xs.length - 1]) return NaN;
  let lo = 0, hi = xs.length - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (xs[mid] <= x) lo = mid; else hi = mid; }
  const x0 = xs[lo], x1 = xs[hi];
  if (x1 === x0) return ys[lo];
  return ys[lo] + (ys[hi] - ys[lo]) * (x - x0) / (x1 - x0);
}

// Validate the shape returned by simulate(). Returns a list of problems.
export function checkShape(result, keys) {
  const problems = [];
  if (!result || !Array.isArray(result.x) || typeof result.series !== 'object' || !result.series) return ['simulate() must return {x: [...], series: {...}}.'];
  if (result.x.length < 2) problems.push('x has fewer than 2 points.');
  if (result.x.some((v) => !Number.isFinite(v))) problems.push('x contains non-numbers.');
  for (const k of keys) {
    const s = result.series[k];
    if (!Array.isArray(s)) { problems.push(`series.${k} is missing.`); continue; }
    if (s.length !== result.x.length) problems.push(`series.${k} has ${s.length} values but x has ${result.x.length}.`);
    if (s.some((v) => !Number.isFinite(v))) problems.push(`series.${k} contains NaN or Infinity.`);
  }
  return problems;
}

// Per-series normalised RMSE: RMSE in axis units / axis span (log10 units for log axes).
export function compare(result, digitized, keys) {
  const { x: ax, y: ay } = digitized.axes;
  const span = toAxis(ay.max, ay.scale) - toAxis(ay.min, ay.scale);
  const order = result.x.map((v, i) => i).sort((a, b) => result.x[a] - result.x[b]);
  const xs = order.map((i) => result.x[i]);
  const perSeries = {};
  for (const key of keys) {
    const pts = (digitized.series.find((s) => s.key === key)?.points ?? []).filter((p) => Array.isArray(p) && p.length >= 2 && p.every(Number.isFinite));
    const sim = result.series[key];
    if (!pts.length || !sim) { perSeries[key] = { nrmse: null, used: 0, total: pts.length, note: 'no digitized points' }; continue; }
    const ys = order.map((i) => sim[i]);
    let sq = 0, used = 0;
    const residuals = [];
    for (const [x, y] of pts) {
      const s = interp(xs, ys, x);
      const a = toAxis(s, ay.scale), b = toAxis(y, ay.scale);
      if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
      sq += (a - b) ** 2; used += 1;
      residuals.push({ x, paper: y, live: s });
    }
    const nrmse = used ? Math.sqrt(sq / used) / (span || 1) : null;
    let worst = null;
    for (const r of residuals) {
      const d = Math.abs(toAxis(r.live, ay.scale) - toAxis(r.paper, ay.scale));
      if (!worst || d > worst.d) worst = { ...r, d };
    }
    perSeries[key] = { nrmse, used, total: pts.length, worst };
  }
  const vals = Object.values(perSeries).map((s) => s.nrmse).filter((v) => v !== null);
  const coverage = Object.values(perSeries).reduce((a, s) => a + s.used, 0) / Math.max(1, Object.values(perSeries).reduce((a, s) => a + s.total, 0));
  const worstNrmse = vals.length ? Math.max(...vals) : null;
  let status = 'failed';
  if (worstNrmse !== null && coverage >= 0.6) {
    if (worstNrmse < THRESHOLDS.reproduced) status = 'reproduced';
    else if (worstNrmse < THRESHOLDS.partial) status = 'partial';
  }
  return { status, worstNrmse, coverage, perSeries, xRange: [ax.min, ax.max] };
}

// Plain report for the builder's repair attempt.
export function feedbackText(cmp, shapeProblems = []) {
  if (shapeProblems.length) return shapeProblems.join('\n');
  const lines = [`Coverage: ${(cmp.coverage * 100).toFixed(0)}% of digitized points fall inside your x range.`];
  for (const [k, s] of Object.entries(cmp.perSeries)) {
    if (s.nrmse === null) { lines.push(`${k}: could not compare (${s.note ?? 'no overlap'}).`); continue; }
    const w = s.worst ? ` Largest gap at x=${round(s.worst.x)}: paper ${round(s.worst.paper)}, yours ${round(s.worst.live)}.` : '';
    lines.push(`${k}: error ${(s.nrmse * 100).toFixed(1)}% of the y-axis span.${w}`);
  }
  return lines.join('\n');
}

export function round(v) {
  if (!Number.isFinite(v)) return String(v);
  const a = Math.abs(v);
  if (a !== 0 && (a < 1e-3 || a >= 1e5)) return v.toExponential(2);
  return String(Math.round(v * 1000) / 1000);
}

// Short numeric description of a run for the writer (peaks, final values).
export function describe(result, keys) {
  if (!result) return 'n/a';
  return keys.map((k) => {
    const s = result.series?.[k];
    if (!s?.length) return null;
    let im = 0; s.forEach((v, i) => { if (v > s[im]) im = i; });
    return `${k}: max ${round(s[im])} at x=${round(result.x[im])}, final ${round(s[s.length - 1])}`;
  }).filter(Boolean).join('; ');
}
