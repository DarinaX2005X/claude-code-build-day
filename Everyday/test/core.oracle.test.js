import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseWorkbook } from '../core/parse.js';
import { createOracle, toHfFormula, unsupportedFunctions } from '../core/oracle.js';
import { loadFixture } from './fixtures/sheets/build.js';

const load = (name) => parseWorkbook(loadFixture(name), name);

test('computes the pricing sheet and reacts to inputs', () => {
  const o = createOracle(load('pricing.xlsx'));
  try {
    assert.equal(o.get('Quote!B8'), 1299.6);
    o.setInputs({ 'Quote!B1': 600 });
    // 600 * 9.5 = 5700; 10% off = 570; tax 20% of 5130 = 1026; no shipping
    assert.equal(o.get('Quote!B8'), 5700 - 570 + 0 + 1026);
    o.setInputs({ 'Quote!B1': 10, 'Quote!B2': 2 });
    assert.deepEqual(o.getMany(['Quote!B4', 'Quote!B6', 'Quote!B8']), [20, 25, 49]);
    o.setInputs({ 'Rates!B1': 0 });
    assert.equal(o.get('Quote!B7'), 0, 'defined name TaxRate follows its cell');
  } finally {
    o.close();
  }
});

test('trace returns the precedent chain with formulas and values', () => {
  const o = createOracle(load('pricing.xlsx'));
  const trace = o.trace('Quote!B8');
  o.close();
  assert.deepEqual(trace[0], { cell: 'Quote!B8', formula: '=B4-B5+B6+B7', value: 1299.6 });
  assert.ok(trace.some((t) => t.cell === 'Quote!B1' && t.value === 120 && t.formula === null));
});

test('Excel semantics: rounding, INT, MOD, text numbers, booleans, errors', () => {
  const o = createOracle(load('mistakes.xlsx'));
  try {
    const ev = (f) => o.evaluate(f, 'Sales');
    assert.equal(ev('ROUND(47947*0.045,2)'), 2157.62);
    assert.equal(ev('ROUND(-2.5,0)'), -3);
    assert.equal(ev('ROUNDDOWN(-1.999,2)'), -1.99);
    assert.equal(ev('INT(-2.5)'), -3);
    assert.equal(ev('MOD(-1,3)'), 2);
    assert.equal(ev("VLOOKUP(4,'Sales'!B2:C3,2,TRUE)"), 10);
    assert.equal(ev('IF(TRUE,1,2)'), 1);
    assert.equal(o.get('Sales!D4'), 24, 'text "12" is coerced in arithmetic');
    assert.equal(o.get('Sales!C4'), '12', 'but stays text');
    assert.deepEqual(o.get('Sales!H2').error, '#REF!');
    assert.equal(o.get('Loop!A1').type, 'CYCLE');
  } finally {
    o.close();
  }
});

test('reports functions HyperFormula does not implement', () => {
  assert.deepEqual(unsupportedFunctions('_xlfn.LET(x,1,x)+SUM(A1)+NOTAFUNCTION(2)'), ['LET', 'NOTAFUNCTION']);
  assert.equal(toHfFormula('IF(A1="TRUE",TRUE,FALSE)'), '=IF(A1="TRUE",TRUE(),FALSE())');
  const wb = load('pricing.xlsx');
  wb.sheets[0].cells.C1 = { t: 'n', v: 0, f: 'MADEUPFN(B1)' };
  const o = createOracle(wb);
  assert.deepEqual(o.unsupported, [{ cell: 'Quote!C1', fn: 'MADEUPFN' }]);
  assert.equal(o.get('Quote!C1').error, '#NAME?');
  o.close();
});
