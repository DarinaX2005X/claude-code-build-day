// Behaviour diff between two versions of a sheet: same cases through both oracles.
import { buildGraph } from './graph.js';
import { createOracle, isError } from './oracle.js';
import { sameValue } from './prove.js';
import { makeCases } from './sample.js';

const BUCKETS = 5;

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Pair items of A with items of B: by name first, then by label. */
export function matchFields(listA, listB) {
  const pairs = [];
  const usedB = new Set();
  // Same name, then same label, then the same cell address (names may differ between versions).
  for (const pass of [(x) => x.name, (x) => norm(x.label), (x) => x.cell]) {
    for (const a of listA) {
      if (pairs.some((p) => p.a === a)) continue;
      const key = pass(a);
      if (!key) continue;
      const b = listB.find((x) => !usedB.has(x) && pass(x) === key);
      if (b) { pairs.push({ a, b }); usedB.add(b); }
    }
  }
  return {
    pairs,
    onlyA: listA.filter((a) => !pairs.some((p) => p.a === a)).map((x) => x.name),
    onlyB: listB.filter((b) => !usedB.has(b)).map((x) => x.name),
  };
}

function cellsFor(spec, pairs, side, caseInputs) {
  const cells = {};
  for (const p of pairs) {
    const field = p[side];
    if (Object.prototype.hasOwnProperty.call(caseInputs, p.a.name)) cells[field.cell] = caseInputs[p.a.name];
  }
  return cells;
}

function quantileEdges(values) {
  const sorted = [...values].sort((x, y) => x - y);
  const edges = [];
  for (let k = 0; k <= BUCKETS; k++) edges.push(sorted[Math.min(sorted.length - 1, Math.floor((k / BUCKETS) * (sorted.length - 1)))]);
  return edges;
}

/** For each numeric input: 5 quantile buckets and the share of cases that changed in each. */
function findSegments(cases, changedFlags, inputPairs) {
  const segments = [];
  for (const { a } of inputPairs) {
    const values = cases.map((c) => c.inputs[a.name]);
    if (!values.every((v) => typeof v === 'number')) continue;
    const edges = quantileEdges(values);
    if (edges[0] === edges[BUCKETS]) continue;
    for (let k = 0; k < BUCKETS; k++) {
      const lo = edges[k];
      const hi = edges[k + 1];
      if (k > 0 && lo === edges[k - 1] && hi === lo) continue;
      let n = 0;
      let changed = 0;
      values.forEach((v, i) => {
        const inBucket = k === BUCKETS - 1 ? v >= lo && v <= hi : v >= lo && v < hi;
        if (!inBucket) return;
        n++;
        if (changedFlags[i]) changed++;
      });
      if (n) segments.push({ input: a.name, label: a.label || a.name, range: [lo, hi], changedShare: changed / n, cases: n, bucket: k });
    }
  }
  return segments.sort((x, y) => y.changedShare - x.changedShare);
}

// Never round 99.75% up to 100% or 0.3% down to 0%: near the ends show two decimals.
const pct = (x) => {
  if (!(x > 0)) return '0%';
  if (x >= 1) return '100%';
  if (x < 0.01) return '<1%';
  const v = x * 100;
  return `${v > 99 ? Number(v.toFixed(2)) : Math.round(v)}%`;
};
const num = (x) => (Math.abs(x) >= 1000 ? Math.round(x).toLocaleString('en-US') : String(Number(x.toPrecision(4))));

function describeSegment(s) {
  if (s.bucket === BUCKETS - 1) return `${s.label} is above ${num(s.range[0])}`;
  if (s.bucket === 0) return `${s.label} is below ${num(s.range[1])}`;
  return `${s.label} is between ${num(s.range[0])} and ${num(s.range[1])}`;
}

function headline(perOutput, outputPairs, segments, overall, total) {
  if (!outputPairs.length) return 'No outputs could be matched between the two versions.';
  if (overall === 0) return `No output changed on ${total.toLocaleString('en-US')} test cases.`;
  const [name, stats] = Object.entries(perOutput).sort((x, y) => y[1].changedShare - x[1].changedShare)[0];
  const pair = outputPairs.find((p) => p.a.name === name);
  const label = (pair && (pair.b.label || pair.a.label)) || name;
  let text = `${label} changed for ${pct(stats.changedShare)} of cases`;
  const top = segments[0];
  if (top && overall < 0.95 && top.changedShare >= Math.min(1, overall * 1.5)) text += `, mostly when ${describeSegment(top)}`;
  if (Number.isFinite(stats.meanDelta) && stats.meanDelta !== 0) text += ` (average change ${stats.meanDelta > 0 ? '+' : ''}${num(stats.meanDelta)})`;
  return text + '.';
}

export function diffVersions({ a, b, n = 2000, seed = 1, against = null }) {
  const started = performance.now();
  const graphA = buildGraph(a.workbook);
  const inputs = matchFields(a.spec.inputs, b.spec.inputs);
  const outputs = matchFields(a.spec.outputs, b.spec.outputs);
  const cases = makeCases(a.spec, graphA, { n, seed });
  const oracleA = createOracle(a.workbook, { graph: graphA });
  const oracleB = createOracle(b.workbook);
  const acc = Object.fromEntries(outputs.pairs.map((p) => [p.a.name, { changed: 0, sumDelta: 0, maxDelta: 0, numeric: 0 }]));
  const changedFlags = [];
  let anyChanged = 0;

  try {
    for (const c of cases) {
      oracleA.setInputs(cellsFor(a.spec, inputs.pairs, 'a', c.inputs));
      oracleB.setInputs(cellsFor(b.spec, inputs.pairs, 'b', c.inputs));
      let changed = false;
      for (const p of outputs.pairs) {
        const va = oracleA.get(p.a.cell);
        const vb = oracleB.get(p.b.cell);
        const s = acc[p.a.name];
        if (typeof va === 'number' && typeof vb === 'number') {
          const d = vb - va;
          s.numeric++;
          s.sumDelta += d;
          if (Math.abs(d) > Math.abs(s.maxDelta)) s.maxDelta = d;
        }
        if (!sameValue(va, vb)) { s.changed++; changed = true; }
        else if (isError(va) !== isError(vb)) { s.changed++; changed = true; }
      }
      changedFlags.push(changed);
      if (changed) anyChanged++;
    }
  } finally {
    oracleA.close();
    oracleB.close();
  }

  const total = cases.length;
  const perOutput = Object.fromEntries(Object.entries(acc).map(([k, s]) => [k, {
    changedShare: total ? s.changed / total : 0,
    meanDelta: s.numeric ? s.sumDelta / s.numeric : 0,
    maxDelta: s.maxDelta,
  }]));
  const overall = total ? anyChanged / total : 0;
  const segments = overall > 0 ? findSegments(cases, changedFlags, inputs.pairs).slice(0, 5) : [];
  return {
    against,
    total,
    changedShare: overall,
    perOutput,
    segments: segments.map(({ input, range, changedShare, cases: count }) => ({ input, range, changedShare, cases: count })),
    headline: headline(perOutput, outputs.pairs, segments, overall, total),
    inputsAdded: inputs.onlyB,
    inputsRemoved: inputs.onlyA,
    outputsAdded: outputs.onlyB,
    outputsRemoved: outputs.onlyA,
    ms: Math.round(performance.now() - started),
  };
}
