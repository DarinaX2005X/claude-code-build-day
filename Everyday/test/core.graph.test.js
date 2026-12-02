import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseWorkbook } from '../core/parse.js';
import { buildGraph, scanFormula, sheetMap, shiftFormula, toR1C1 } from '../core/graph.js';
import { loadFixture } from './fixtures/sheets/build.js';

const load = (name) => parseWorkbook(loadFixture(name), name);

test('scanFormula finds cells, ranges, quoted sheets, whole columns and names; ignores strings and functions', () => {
  const names = new Map([['TAXRATE', { name: 'TaxRate', ref: 'Rates!$B$1' }]]);
  const toks = scanFormula(`IF(A1>"B2",LOG10($C$3),SUM('My sheet'!A1:B9)+Other!D:D*TaxRate)&"x"`, 'S', names);
  assert.deepEqual(toks.map((t) => [t.kind, t.sheet ?? null, t.text]), [
    ['cell', 'S', 'A1'],
    ['cell', 'S', '$C$3'],
    ['range', 'My sheet', "'My sheet'!A1:B9"],
    ['cols', 'Other', 'Other!D:D'],
    ['name', null, 'TaxRate'],
  ]);
  const ext = scanFormula('[1]Prices!$A$1*2', 'S');
  assert.equal(ext[0].external, true);
});

test('R1C1 comparison and formula shifting follow $ anchors', () => {
  assert.equal(toR1C1('B2*$C$1', 1, 3), toR1C1('B3*$C$1', 2, 3));
  assert.notEqual(toR1C1('B2*C1', 1, 3), toR1C1('B3*C1', 1, 3));
  assert.equal(shiftFormula('SUM(B2:B5)*$A$1+Tax!C2', 1, 0), 'SUM(B3:B6)*$A$1+Tax!C3');
  assert.equal(shiftFormula('A1', -1, 0), '#REF!');
});

test('pricing graph: inputs, outputs, labels, thresholds', () => {
  const wb = load('pricing.xlsx');
  const g = buildGraph(wb);
  assert.deepEqual(g.outputCandidates, ['Quote!B8']);
  for (const a of ['Quote!B1', 'Quote!B2', 'Rates!B1']) assert.ok(g.inputCandidates.includes(a), a);
  assert.ok(g.precedents['Quote!B7'].includes('Rates!B1'), 'defined name resolves to its cell');
  assert.ok(g.precedents['Quote!B3'].includes('Tier table!A4'), 'range expands into precedents');
  assert.equal(g.labels['Quote!B1'], 'Quantity');
  assert.equal(g.labels['Quote!B8'], 'Total');
  assert.equal(g.labels['Tier table!A3'], 'Min qty', 'label from above when nothing to the left');
  assert.deepEqual(g.thresholds['Quote!B1'], [0, 100, 500, 1000], 'lookup table breakpoints + comparison');
  assert.ok(g.thresholds['Quote!B2'].includes(500), 'comparison on a downstream subtotal is attributed to its inputs');
});

test('large ranges are tables, not inputs; whole columns and huge rectangles are capped', () => {
  const wb = load('commissions.xlsx');
  const g = buildGraph(wb);
  assert.equal(g.inputCandidates.filter((a) => a.startsWith('Reps!B')).length, 40);
  assert.ok(!g.inputCandidates.includes('Reps!F2'));
  assert.deepEqual(g.outputCandidates, ['Reps!F42', 'Reps!F43']);
  assert.deepEqual(g.thresholds['Reps!B2'], [0, 10000, 30000, 40000, 50000]);

  const big = buildGraph(load('huge-ref.xlsx'));
  assert.deepEqual(big.precedents['Big!B1'].sort(), ['Big!A1', 'Big!A2', 'Big!A3']);
  assert.ok(big.precedents['Big!C1'].length <= 10000);
});

test('sheetMap lists inputs/outputs, collapses filled formulas and respects maxChars', () => {
  const wb = load('commissions.xlsx');
  const g = buildGraph(wb);
  const map = sheetMap(wb, g);
  assert.match(map, /Output candidates: Reps!F42 "Total payout"/);
  assert.match(map, /C2 =VLOOKUP\(B2,Tiers!\$A\$2:\$B\$5,2,TRUE\) \(fill C2→C41\)/);
  assert.ok(!map.includes('C17 ='), 'filled rows are collapsed');
  const short = sheetMap(wb, g, { maxChars: 800 });
  assert.ok(short.length < 1000);
  assert.match(short, /truncated/);
});

test('text constants that formulas branch on are inputs, with choices', () => {
  const wb = load('estimate.xlsx');
  const g = buildGraph(wb);
  assert.ok(g.inputCandidates.includes('Estimate!B8'));
  assert.deepEqual(g.choices['Estimate!B8'].sort(), ['EU', 'UK', 'US']);
  assert.ok(!g.inputCandidates.includes('Estimate!A2'), 'labels are not inputs');
});
