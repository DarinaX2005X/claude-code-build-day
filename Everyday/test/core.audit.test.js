import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseWorkbook } from '../core/parse.js';
import { buildGraph } from '../core/graph.js';
import { auditWorkbook, measureFixImpact } from '../core/audit.js';
import { makeCases } from '../core/sample.js';
import { loadFixture } from './fixtures/sheets/build.js';

const load = (name) => parseWorkbook(loadFixture(name), name);
const byId = (issues) => Object.fromEntries(issues.map((i) => [i.id, i]));

test('finds the planted mistakes with addresses, evidence and fixes', () => {
  const wb = load('mistakes.xlsx');
  const issues = byId(auditWorkbook(wb, buildGraph(wb)));

  const hard = issues['hardcoded-in-formula-run:Sales!D5'];
  assert.equal(hard.severity, 'money');
  assert.deepEqual(hard.fix, { cell: 'Sales!D5', formula: 'B5*C5' });
  assert.match(hard.evidence, /typed number 100.*would give 105/);

  const inc = issues['inconsistent-formula:Sales!D6'];
  assert.deepEqual(inc.fix, { cell: 'Sales!D6', formula: 'B6*C6' });

  const sum = issues['sum-misses-row:Sales!D9'];
  assert.deepEqual(sum.fix, { cell: 'Sales!D9', formula: 'SUM(D2:D8)' });
  assert.match(sum.evidence, /D8/);

  assert.ok(issues['ref-to-blank:Sales!E5'], 'gap in the fee-rate column');
  assert.ok(issues['error-value:Sales!H2']);
  assert.ok(issues['external-link:Sales!H3']);
  assert.ok(issues['circular:Loop!A1']);
  const text = issues['number-as-text:Sales!C4'];
  assert.deepEqual(text.fix, { cell: 'Sales!C4', formula: '12' });

  const kinds = Object.values(issues).map((i) => i.severity);
  assert.deepEqual(kinds, [...kinds].sort((a, b) => ['money', 'risk', 'info'].indexOf(a) - ['money', 'risk', 'info'].indexOf(b)));
});

test('clean sheets produce no false alarms', () => {
  for (const name of ['pricing.xlsx', 'commissions.xlsx']) {
    const wb = load(name);
    assert.deepEqual(auditWorkbook(wb, buildGraph(wb)), [], name);
  }
});

test('flags macros and unsupported functions', () => {
  const wb = load('pricing.xlsx');
  wb.flags.macros = true;
  wb.sheets[0].cells.C1 = { t: 'n', v: 0, f: 'MADEUPFN(B1)' };
  const kinds = auditWorkbook(wb, buildGraph(wb)).map((i) => i.kind);
  assert.ok(kinds.includes('macro'));
  assert.ok(kinds.includes('unsupported-function'));
});

test('measureFixImpact reports how often each output changes', () => {
  const wb = load('mistakes.xlsx');
  const issues = byId(auditWorkbook(wb, buildGraph(wb)));
  const spec = {
    inputs: [{ cell: 'Sales!B8', name: 'qty8', kind: 'integer', min: 0, max: 20, value: 8 }],
    outputs: [{ cell: 'Sales!D9', name: 'total' }],
  };
  const cases = makeCases(spec, null, { n: 21 });
  const impact = measureFixImpact(wb, spec, issues['sum-misses-row:Sales!D9'], cases);
  // Including D8 changes the total unless qty8 is 0.
  assert.equal(impact.outputsChanged.total, 20 / 21);
  assert.equal(impact.example.after - impact.example.before, impact.example.inputs.qty8 * 30);
});

test('estimate: a short SUM that skips the labour line right below it (no cached values)', () => {
  const wb = load('estimate.xlsx');
  const issues = byId(auditWorkbook(wb, buildGraph(wb)));
  const sum = issues['sum-misses-row:Estimate!D6'];
  assert.ok(sum, Object.keys(issues).join(', '));
  assert.equal(sum.severity, 'money');
  assert.deepEqual(sum.fix, { cell: 'Estimate!D6', formula: 'SUM(D2:D5)' });
  assert.match(sum.evidence, /D5.*2200/);
});
