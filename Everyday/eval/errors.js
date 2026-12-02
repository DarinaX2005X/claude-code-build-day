// Checks the code-only sheet audit against a published ground truth:
// the Enron error corpus by Schmitz & Jannach (VL/HCC 2016), 36 real errors
// with cell addresses. No model calls: this measures what plain code finds.
// Usage: node eval/errors.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as XLSX from 'xlsx';
import { parseWorkbook, buildGraph, createOracle, auditWorkbook } from '../core/index.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'data', 'enron', 'errors');
const truth = JSON.parse(fs.readFileSync(path.join(dir, 'ground-truth.json'), 'utf8'));

// "F28:G28" -> set of "F28","G28"; single cell -> itself.
function cellsOf(ref) {
  // The corpus lists several ranges as "B30:C35; B42:C47" and sometimes ends with "etc.".
  const out = new Set();
  for (const part of ref.split(/[;,]/).map((p) => p.trim().replace(/\$/g, '')).filter((p) => /^[A-Z]+\d+(:[A-Z]+\d+)?$/.test(p))) {
    const r = XLSX.utils.decode_range(part);
    for (let R = r.s.r; R <= r.e.r && out.size < 5000; R++)
      for (let C = r.s.c; C <= r.e.c && out.size < 5000; C++) out.add(XLSX.utils.encode_cell({ r: R, c: C }));
  }
  return out;
}

const near = (a, b) => {
  const x = XLSX.utils.decode_cell(a), y = XLSX.utils.decode_cell(b);
  return Math.abs(x.r - y.r) <= 1 && x.c === y.c || Math.abs(x.c - y.c) <= 1 && x.r === y.r;
};

const cache = new Map();
function auditFile(file) {
  if (cache.has(file)) return cache.get(file);
  let res;
  const started = Date.now();
  try {
    const wb = parseWorkbook(fs.readFileSync(path.join(dir, file)), path.basename(file));
    const graph = buildGraph(wb);
    const oracle = createOracle(wb);
    const issues = auditWorkbook(wb, graph, oracle);
    oracle.close?.();
    res = { issues, ms: Date.now() - started };
  } catch (e) {
    res = { error: e.userMessage || e.message, issues: [], ms: Date.now() - started };
  }
  cache.set(file, res);
  return res;
}

const rows = [];
for (const t of truth) {
  if (!t.file) { rows.push({ nr: t.error_nr, skipped: 'no original file in corpus' }); continue; }
  const { issues, error, ms } = auditFile(t.file);
  const target = cellsOf(t.cell);
  const cellsOfIssue = (i) => (i.cells || [i.cell]).filter((a) => a.split('!')[0] === t.sheet).map((a) => a.split('!')[1]);
  const exact = issues.find((i) => cellsOfIssue(i).some((c) => target.has(c)));
  const adjacent = !exact && issues.find((i) => cellsOfIssue(i).some((c) => [...target].some((x) => near(x, c))));
  rows.push({
    nr: t.error_nr, file: t.file, cell: `${t.sheet}!${t.cell}`, truth: t.description,
    found: exact ? 'exact' : adjacent ? 'adjacent' : 'missed',
    by: (exact || adjacent)?.kind ?? null, error, issuesInFile: issues.length, ms,
  });
}

const scored = rows.filter((r) => !r.skipped);
const exact = scored.filter((r) => r.found === 'exact').length;
const adjacent = scored.filter((r) => r.found === 'adjacent').length;
const files = [...cache.values()];
const summary = {
  ranAt: new Date().toISOString(),
  errorsInTruth: truth.length,
  scored: scored.length,
  foundExact: exact,
  foundAdjacent: adjacent,
  missed: scored.length - exact - adjacent,
  filesAudited: files.length,
  filesFailed: files.filter((f) => f.error).length,
  issuesReportedTotal: files.reduce((s, f) => s + f.issues.length, 0),
};
fs.writeFileSync(path.join(root, 'eval', 'errors-results.json'), JSON.stringify({ summary, rows }, null, 1));
for (const r of rows) console.log(r.skipped ? `#${r.nr} skipped: ${r.skipped}` : `#${r.nr} ${r.found.padEnd(8)} ${r.cell} (${r.truth}) by ${r.by ?? '-'}${r.error ? ' ERROR ' + r.error : ''}`);
console.log(JSON.stringify(summary, null, 1));
