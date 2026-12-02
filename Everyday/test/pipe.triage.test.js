// Issue triage: code finds candidates, Claude judges error / check / intentional (recorded answers, no API calls).
process.env.CLAUDE_MODE = process.env.PIPE_RECORD ? 'record' : 'replay'; // PIPE_RECORD=1 records new fixtures (real API)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { parseWorkbook, buildGraph, auditWorkbook } from '../core/index.js';
import { triageIssues, splitByVerdict, sortIssues, mentionedCells, cellContext } from '../agent/explain.js';
import { resetEnvCache, createLedger } from '../agent/claude.js';

resetEnvCache();

/** Small estimate: a typed number in a column of formulas (D4), and a sub-total that already contains a row. */
function estimateSheet() {
  const ws = XLSX.utils.aoa_to_sheet([
    ['Item', 'Qty', 'Unit cost', 'Line total'],
    ['Drywall sheets', 40, 12.5, null], ['Screws (box)', 6, 8, null], ['Paint (gal)', 10, 31, null], ['Labor hours', 24, 55, null],
    ['Subtotal', null, null, null], ['Markup', null, 0.15, null], ['Quote total', null, null, null],
  ]);
  const F = (a, f, v) => { ws[a] = { t: 'n', f, v }; };
  F('D2', 'B2*C2', 500); F('D3', 'B3*C3', 48); ws.D4 = { t: 'n', v: 310 }; F('D5', 'B5*C5', 1320);
  F('D6', 'SUM(D2:D5)', 2178); F('D7', 'D6*C7', 326.7); F('D8', 'ROUND(D6+D7,2)', 2504.7);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Estimate');
  return parseWorkbook(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }), 'estimate.xlsx');
}

test('triage gives each candidate a verdict, title and one sentence; numbers stay from code', { timeout: 60000 }, async () => {
  const workbook = estimateSheet();
  const graph = buildGraph(workbook);
  const candidates = auditWorkbook(workbook, graph);
  assert.ok(candidates.some((i) => i.cell === 'Estimate!D4'), 'code flags the typed number');
  const ledger = createLedger();
  const spec = { title: 'Estimate', summary: 'Renovation quote', outputs: [{ name: 'quoteTotal', label: 'Quote total', cell: 'Estimate!D8' }] };
  const res = await triageIssues({ issues: candidates, workbook, graph, spec, ledger });
  assert.equal(res.error, undefined);
  assert.equal(res.issues.length, candidates.length);
  for (const i of res.issues) {
    assert.ok(['error', 'check', 'intentional'].includes(i.verdict));
    assert.ok(i.title && i.why && i.triaged);
    const orig = candidates.find((c) => c.id === i.id);
    assert.deepEqual(i.impact, orig.impact, 'impact numbers untouched');
    assert.equal(i.evidence, orig.evidence);
  }
  const d4 = res.issues.find((i) => i.cell === 'Estimate!D4');
  assert.notEqual(d4.verdict, 'intentional', 'a typed number among formulas is not waved through');
  assert.equal(ledger.totals().calls, 1, 'one batched call');
});

test('triage without a recorded answer falls back to "check" with the code evidence', { skip: !!process.env.PIPE_RECORD }, async () => {
  const issues = [{ id: 'x:S!A1', kind: 'ref-to-blank', cell: 'S!A1', severity: 'risk', evidence: `never recorded ${Date.now()}` }];
  const res = await triageIssues({ issues, workbook: null, spec: {} });
  assert.ok(res.error);
  assert.equal(res.issues[0].verdict, 'check');
  assert.equal(res.issues[0].triaged, false);
  assert.match(res.issues[0].why, /never recorded/);
});

test('sorting: error first, then check; intentional in its own list', () => {
  const list = [
    { id: 'a', verdict: 'intentional', severity: 'money' },
    { id: 'b', verdict: 'check', severity: 'risk' },
    { id: 'c', verdict: 'error', severity: 'risk' },
    { id: 'd', verdict: 'error', severity: 'money' },
  ];
  assert.deepEqual(sortIssues(list).map((i) => i.id), ['d', 'c', 'b', 'a']);
  const { issues, intentional } = splitByVerdict(list);
  assert.deepEqual(issues.map((i) => i.id), ['d', 'c', 'b']);
  assert.deepEqual(intentional.map((i) => i.id), ['a']);
});

test('context shows neighbours and which formulas already use a skipped cell', () => {
  const workbook = estimateSheet();
  const graph = buildGraph(workbook);
  const ctx = cellContext(workbook, 'Estimate!D4');
  assert.match(ctx.neighbours.D3, /=B3\*C3/);
  assert.match(ctx.neighbours.D5, /=B5\*C5/);
  assert.equal(ctx.label, 'Paint (gal)');
  const m = mentionedCells({ cell: 'Estimate!D8', evidence: 'Estimate!D8 adds D6 and D7, but D5 is left out.' }, workbook, graph);
  assert.ok(m.D5.usedBy.some((u) => /^D6 =SUM\(D2:D5\)/.test(u)));
});
