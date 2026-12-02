import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseWorkbook } from '../core/parse.js';
import { buildGraph } from '../core/graph.js';
import { makeCases, inputDomain } from '../core/sample.js';
import { prove, sameValue } from '../core/prove.js';
import { loadFixture, REPS } from './fixtures/sheets/build.js';

const load = (name) => parseWorkbook(loadFixture(name), name);

export const PRICING_SPEC = {
  title: 'Quote',
  inputs: [
    { cell: 'Quote!B1', name: 'quantity', label: 'Quantity', kind: 'integer', min: 0, max: 5000, value: 120 },
    { cell: 'Quote!B2', name: 'unitPrice', label: 'Unit price', kind: 'number', min: 0, max: 100, value: 9.5 },
    { cell: 'Rates!B1', name: 'taxRate', label: 'Tax rate', kind: 'percent', min: 0, max: 0.3, value: 0.2 },
  ],
  outputs: [
    { cell: 'Quote!B8', name: 'total', label: 'Total' },
    { cell: 'Quote!B6', name: 'shipping', label: 'Shipping' },
  ],
};

export const PRICING_PROGRAM = `
const TIERS = [[0, 0], [100, 0.05], [500, 0.1], [1000, 0.15]];
function calculate(input) {
  const discountRate = xl.vlookup(input.quantity, TIERS, 2, true);
  const subtotal = xl.round(input.quantity * input.unitPrice, 2);
  const discount = xl.round(subtotal * discountRate, 2);
  const shipping = subtotal > 500 ? 0 : 25;
  const tax = xl.round((subtotal - discount) * input.taxRate, 2);
  return { total: subtotal - discount + shipping + tax, shipping };
}`;

test('makeCases: deterministic, observed first, edges hit thresholds, respects kinds and ranges', () => {
  const wb = load('pricing.xlsx');
  const g = buildGraph(wb);
  const a = makeCases(PRICING_SPEC, g, { n: 500, seed: 3 });
  const b = makeCases(PRICING_SPEC, g, { n: 500, seed: 3 });
  assert.deepEqual(a, b);
  assert.equal(a.length, 500);
  assert.deepEqual(a[0], { inputs: { quantity: 120, unitPrice: 9.5, taxRate: 0.2 }, kind: 'observed' });
  const qtys = new Set(a.filter((c) => c.kind === 'edge').map((c) => c.inputs.quantity));
  for (const q of [0, 1, 99, 100, 101, 499, 500, 501, 999, 1000, 5000]) assert.ok(qtys.has(q), `edge quantity ${q}`);
  for (const c of a) {
    assert.ok(Number.isInteger(c.inputs.quantity) && c.inputs.quantity >= 0 && c.inputs.quantity <= 5000);
    assert.ok(c.inputs.taxRate >= 0 && c.inputs.taxRate <= 0.3);
  }
  assert.ok(new Set(a.map((c) => JSON.stringify(c.inputs))).size === a.length, 'no duplicates');
  assert.notDeepEqual(makeCases(PRICING_SPEC, g, { n: 500, seed: 4 }).at(-1), a.at(-1));
});

test('inputDomain derives a range from the observed value when the model gave none', () => {
  assert.deepEqual(inputDomain({ value: 40 }), { kind: 'number', min: 0, max: 120, value: 40, derived: true });
  assert.equal(inputDomain({ value: 2 }).max, 10);
  assert.deepEqual(inputDomain({ value: 'east', kind: 'choice', options: ['east', 'west'] }).options, ['east', 'west']);
});

test('sameValue tolerances and error equivalence', () => {
  assert.ok(sameValue(100, 100 + 1e-7));
  assert.ok(!sameValue(100, 100.01));
  assert.ok(sameValue(1e12, 1e12 + 1e-4));
  assert.ok(sameValue({ error: '#DIV/0!' }, NaN));
  assert.ok(!sameValue({ error: '#N/A' }, 0));
  assert.ok(sameValue(' bulk ', 'bulk'));
  assert.ok(sameValue(null, 0));
  assert.ok(!sameValue(true, 1));
});

test('proves a correct program on 10,000 cases', () => {
  const wb = load('pricing.xlsx');
  const cases = makeCases(PRICING_SPEC, buildGraph(wb), { n: 10000, seed: 1 });
  const r = prove({ workbook: wb, spec: PRICING_SPEC, program: PRICING_PROGRAM, cases });
  assert.equal(r.total, 10000);
  assert.equal(r.mismatched, 0, JSON.stringify(r.cases[0]));
  assert.equal(r.matched, 10000);
  assert.ok(r.ms < 8000, `took ${r.ms} ms`);
});

test('a subtly wrong program is caught at a threshold on a derived cell, with a trace', () => {
  const wb = load('pricing.xlsx');
  const g = buildGraph(wb);
  // subtotal (B4) is compared with 500; only solving for it hits subtotal == 500 exactly.
  assert.deepEqual(g.thresholdSources.find((s) => s.cell === 'Quote!B4').values, [500]);
  const plain = makeCases(PRICING_SPEC, g, { n: 2000, seed: 1 });
  const wrong = PRICING_PROGRAM.replace('subtotal > 500', 'subtotal >= 500');
  assert.equal(prove({ workbook: wb, spec: PRICING_SPEC, program: wrong, cases: plain }).mismatched, 0, 'without solving the bug hides');
  const cases = makeCases(PRICING_SPEC, g, { n: 2000, seed: 1, workbook: wb });
  const r = prove({ workbook: wb, spec: PRICING_SPEC, program: wrong, cases });
  assert.ok(r.mismatched > 0);
  assert.ok(r.cases.length <= 20);
  const m = r.cases[0];
  assert.deepEqual(m.differs.sort(), ['shipping', 'total']);
  assert.equal(m.expected.shipping, 25);
  assert.equal(m.actual.shipping, 0);
  assert.ok(m.trace.length > 1 && m.trace[0].cell.startsWith('Quote!'));
});

test('commissions: 160+ formulas, 41 inputs, proved', () => {
  const wb = load('commissions.xlsx');
  const inputs = [];
  for (let i = 0; i < REPS; i++) inputs.push({ cell: `Reps!B${i + 2}`, name: `sales${i + 1}`, kind: 'number', min: 0, max: 100000, value: wb.sheets[0].cells[`B${i + 2}`].v });
  inputs.push({ cell: 'Settings!B1', name: 'bonusThreshold', kind: 'number', min: 0, max: 100000, value: 40000 });
  const spec = { inputs, outputs: [{ cell: 'Reps!F42', name: 'totalPayout' }, { cell: 'Reps!F43', name: 'averagePayout' }] };
  const program = `
  const TIERS = [[0, 0.02], [10000, 0.03], [30000, 0.045], [50000, 0.06]];
  function calculate(input) {
    const payouts = [];
    for (let i = 1; i <= ${REPS}; i++) {
      const sales = input['sales' + i];
      const commission = xl.round(sales * xl.vlookup(sales, TIERS, 2, true), 2);
      payouts.push(commission + (sales >= input.bonusThreshold ? 500 : 0));
    }
    return { totalPayout: xl.sum(payouts), averagePayout: xl.round(xl.average(payouts), 2) };
  }`;
  const cases = makeCases(spec, buildGraph(wb), { n: 2000, seed: 2 });
  const r = prove({ workbook: wb, spec, program, cases });
  assert.equal(r.mismatched, 0, JSON.stringify(r.cases[0]?.expected));
  assert.equal(r.matched, 2000);
});

test('outputs depending on unsupported functions are counted, not failed', () => {
  const wb = load('pricing.xlsx');
  wb.sheets[0].cells.B8.f = 'MADEUPFN(B4-B5+B6+B7)';
  const r = prove({ workbook: wb, spec: PRICING_SPEC, program: PRICING_PROGRAM, cases: makeCases(PRICING_SPEC, null, { n: 50 }) });
  assert.equal(r.unsupported, 50);
  assert.equal(r.mismatched, 0);
  assert.deepEqual(r.unsupportedFunctions, [{ cell: 'Quote!B8', fn: 'MADEUPFN' }]);
});

test('text inputs: cases cycle through the choices found in the sheet', () => {
  const wb = load('estimate.xlsx');
  const spec = {
    inputs: [{ cell: 'Estimate!B8', name: 'region', kind: 'choice', value: 'EU' }, { cell: 'Estimate!B5', name: 'hours', kind: 'number', min: 0, max: 200, value: 40 }],
    outputs: [{ cell: 'Estimate!D11', name: 'total' }],
  };
  const program = `const ZONES = [['EU', 80], ['US', 120], ['UK', 95]];
  function calculate(i) {
    const subtotal = 1200 + 300 + 450;
    const vat = i.region === 'EU' ? subtotal * 0.2 : 0;
    return { total: subtotal + vat + xl.vlookup(i.region, ZONES, 2, false) };
  }`;
  const cases = makeCases(spec, buildGraph(wb), { n: 300 });
  assert.deepEqual([...new Set(cases.map((c) => c.inputs.region))].sort(), ['EU', 'UK', 'US']);
  const r = prove({ workbook: wb, spec, program, cases });
  assert.equal(r.mismatched, 0, JSON.stringify(r.cases[0]));
});
