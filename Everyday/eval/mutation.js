// Sanity check of the proof itself: if we break a proven program on purpose,
// the proof must catch it. For each saved run, apply small mutations to the
// program (change one numeric constant, swap * and +, off-by-one on a comparison)
// and count how many mutants the 10,000-input proof rejects.
// Also measures whether each output actually moves when inputs move.
// Usage: node eval/mutation.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseWorkbook, buildGraph, createOracle, makeCases, compileProgram, prove } from '../core/index.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const savedDir = path.join(root, 'runs', 'saved');

function mutants(src) {
  const out = [];
  const body = src.replace(/\/\/.*$/gm, (m) => ' '.repeat(m.length)); // ignore comments
  const nums = [...body.matchAll(/(?<![\w.])(\d+\.?\d*)(?![\w.])/g)];
  for (const m of nums.slice(0, 400).filter((_, i) => i % 7 === 0).slice(0, 6)) {
    const v = Number(m[1]);
    out.push({ kind: 'constant', src: src.slice(0, m.index) + String(v === 0 ? 1 : v * 1.1) + src.slice(m.index + m[1].length) });
  }
  const ops = [...body.matchAll(/ ([*+]) /g)].filter((_, i) => i % 5 === 0).slice(0, 4);
  for (const m of ops) out.push({ kind: 'operator', src: src.slice(0, m.index + 1) + (m[1] === '*' ? '+' : '*') + src.slice(m.index + 2) });
  const cmps = [...body.matchAll(/ (>=|<=|>|<) /g)].slice(0, 3);
  for (const m of cmps) {
    const swap = { '>=': '>', '<=': '<', '>': '>=', '<': '<=' }[m[1]];
    out.push({ kind: 'boundary', src: src.slice(0, m.index + 1) + swap + src.slice(m.index + 1 + m[1].length) });
  }
  return out;
}

const rows = [];
for (const slug of fs.readdirSync(savedDir)) {
  const runFile = path.join(savedDir, slug, 'run.json');
  if (!fs.existsSync(runFile)) continue;
  const run = JSON.parse(fs.readFileSync(runFile, 'utf8'));
  if (run.status !== 'proved') continue;
  const srcFile = fs.readdirSync(path.join(savedDir, slug)).find((f) => f !== 'run.json');
  const wb = parseWorkbook(fs.readFileSync(path.join(savedDir, slug, srcFile)), srcFile);
  const graph = buildGraph(wb);
  const oracle = createOracle(wb);
  const cases = makeCases(run.spec, graph, { n: 2000, seed: 7, oracle, workbook: wb });
  let killed = 0, total = 0, compileFail = 0;
  const byKind = {};
  for (const m of mutants(run.program)) {
    let program;
    try { program = compileProgram(m.src); } catch { compileFail++; continue; }
    const res = prove({ workbook: wb, spec: run.spec, program, cases, oracle });
    total++;
    byKind[m.kind] ??= { total: 0, killed: 0 };
    byKind[m.kind].total++;
    if (res.mismatched > 0) { killed++; byKind[m.kind].killed++; }
  }
  // Do outputs depend on the inputs at all? Share of outputs whose value varies across cases.
  const values = {};
  for (const c of cases.slice(0, 300)) {
    oracle.setInputs(Object.fromEntries(run.spec.inputs.map((i) => [i.cell, c.inputs[i.name]])));
    for (const o of run.spec.outputs) (values[o.name] ??= new Set()).add(String(oracle.get(o.cell)));
  }
  const moving = run.spec.outputs.filter((o) => values[o.name].size > 1).length;
  oracle.close?.();
  rows.push({ slug, mutants: total, killed, compileFail, byKind, outputs: run.spec.outputs.length, outputsThatMove: moving });
  console.log(`${slug.slice(0, 50).padEnd(50)} killed ${killed}/${total}  outputs moving ${moving}/${run.spec.outputs.length}`);
}
const sum = (k) => rows.reduce((s, r) => s + r[k], 0);
const summary = { runs: rows.length, mutants: sum('mutants'), killed: sum('killed'), outputs: sum('outputs'), outputsThatMove: sum('outputsThatMove') };
fs.writeFileSync(path.join(root, 'eval', 'mutation-results.json'), JSON.stringify({ summary, rows }, null, 1));
console.log(JSON.stringify(summary));
