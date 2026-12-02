// Deterministic test cases for a spec: observed values, edge values, then random ones.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(x) {
  if (typeof x === 'number') return x >>> 0;
  let h = 2166136261;
  for (const ch of String(x ?? 'seed')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

const round = (x, d) => Math.round(x * 10 ** d) / 10 ** d;

/** Fill in kind/min/max for an input; derived ranges are marked so we add large values too. */
export function inputDomain(input) {
  const value = input.value;
  let kind = input.kind || (typeof value === 'boolean' ? 'choice' : typeof value === 'string' && !Number.isFinite(Number(value)) ? 'text' : 'number');
  if (kind === 'choice' || kind === 'text') {
    const options = input.options && input.options.length ? input.options : typeof value === 'boolean' ? [true, false] : [value];
    return { kind, options, value: value ?? options[0] };
  }
  const v = Number(value);
  const observed = Number.isFinite(v) ? v : 0;
  const derived = !(Number.isFinite(input.min) && Number.isFinite(input.max));
  let min = Number.isFinite(input.min) ? input.min : null;
  let max = Number.isFinite(input.max) ? input.max : null;
  if (kind === 'percent') {
    if (min === null) min = 0;
    if (max === null) max = Math.abs(observed) <= 1 ? 1 : 100;
  } else {
    if (min === null) min = observed < 0 ? 3 * observed : 0;
    if (max === null) max = Math.max(10, 3 * Math.abs(observed));
  }
  if (min > max) [min, max] = [max, min];
  if (kind === 'integer') { min = Math.ceil(min); max = Math.floor(max); }
  return { kind, min, max, value: observed, derived };
}

function edgeValues(d, thresholds) {
  if (d.kind === 'choice' || d.kind === 'text') return d.options;
  const vals = [0, 1, d.min, d.max, (d.min + d.max) / 2, d.value];
  for (const t of thresholds || []) vals.push(t, t - 1, t + 1, t - 0.01, t + 0.01);
  if (d.min < 0) vals.push(-1);
  if (d.derived) vals.push(1e6, 12345.67);
  const out = new Set();
  for (let v of vals) {
    if (!Number.isFinite(v)) continue;
    if (d.kind === 'integer' && !Number.isInteger(v)) continue;
    if (!d.derived && (v < d.min || v > d.max)) continue;
    if (d.derived && v < d.min) continue;
    out.add(round(v, 6));
  }
  return [...out];
}

function randomValue(d, rnd) {
  if (d.kind === 'choice' || d.kind === 'text') return d.options[Math.floor(rnd() * d.options.length)];
  const x = d.min + rnd() * (d.max - d.min);
  if (d.kind === 'integer') return Math.round(x);
  if (d.kind === 'percent') return round(x, d.max <= 1 ? 4 : 2);
  const p = rnd();
  if (p < 0.15) return Math.round(x);   // whole numbers are common in real inputs
  return round(x, 2);
}

/** spec.inputs -> Case[] ({ inputs:{[name]:value}, kind }) with at most n cases. */
export function makeCases(spec, graph, { n = 10000, seed = 1 } = {}) {
  const inputs = (spec && spec.inputs) || [];
  const rnd = mulberry32(hashSeed(seed));
  const domains = inputs.map((i) => ({ name: i.name, d: inputDomain(i), thresholds: (graph && graph.thresholds && graph.thresholds[i.cell]) || [] }));
  const observed = Object.fromEntries(domains.map(({ name, d }) => [name, d.value]));
  const cases = [];
  const seen = new Set();
  const push = (values, kind) => {
    if (cases.length >= n) return;
    const key = JSON.stringify(values);
    if (seen.has(key)) return;
    seen.add(key);
    cases.push({ inputs: values, kind });
  };

  push({ ...observed }, 'observed');
  if (!domains.length) return cases;

  // Edges: vary one input at a time around the observed point, then all-min / all-max.
  const edgeBudget = Math.max(1, Math.floor(n / 2));
  const lists = domains.map(({ d, thresholds }) => edgeValues(d, thresholds));
  for (let k = 0; cases.length < edgeBudget; k++) {
    let any = false;
    domains.forEach(({ name }, i) => {
      if (k < lists[i].length) { any = true; push({ ...observed, [name]: lists[i][k] }, 'edge'); }
    });
    if (!any) break;
  }
  const numeric = domains.filter(({ d }) => d.kind !== 'choice' && d.kind !== 'text');
  push({ ...observed, ...Object.fromEntries(numeric.map(({ name, d }) => [name, d.min])) }, 'edge');
  push({ ...observed, ...Object.fromEntries(numeric.map(({ name, d }) => [name, d.max])) }, 'edge');
  push({ ...observed, ...Object.fromEntries(numeric.map(({ name }) => [name, 0])) }, 'edge');

  let misses = 0;
  while (cases.length < n && misses < 1000) {
    const before = cases.length;
    push(Object.fromEntries(domains.map(({ name, d }) => [name, randomValue(d, rnd)])), 'random');
    misses = cases.length === before ? misses + 1 : 0;
  }
  return cases;
}
