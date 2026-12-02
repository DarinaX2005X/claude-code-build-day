import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseWorkbook } from '../core/parse.js';
import { diffVersions, matchFields } from '../core/diff.js';
import { loadFixture } from './fixtures/sheets/build.js';
import { PRICING_SPEC } from './core.prove.test.js';

const load = () => parseWorkbook(loadFixture('pricing.xlsx'), 'pricing.xlsx');

test('matchFields pairs by name, then by label', () => {
  const m = matchFields(
    [{ name: 'qty', label: 'Quantity' }, { name: 'price', label: 'Unit price' }, { name: 'old', label: 'Old' }],
    [{ name: 'qty', label: 'Qty' }, { name: 'unitPrice', label: 'Unit Price' }, { name: 'fresh', label: 'New' }],
  );
  assert.deepEqual(m.pairs.map((p) => [p.a.name, p.b.name]), [['qty', 'qty'], ['price', 'unitPrice']]);
  assert.deepEqual(m.onlyA, ['old']);
  assert.deepEqual(m.onlyB, ['fresh']);
});

test('identical versions: nothing changed', () => {
  const d = diffVersions({ a: { workbook: load(), spec: PRICING_SPEC }, b: { workbook: load(), spec: PRICING_SPEC }, n: 300 });
  assert.equal(d.total, 300);
  assert.equal(d.perOutput.total.changedShare, 0);
  assert.match(d.headline, /No output changed on 300 test cases/);
});

test('a new top tier shows up as a segment on quantity', () => {
  const b = load();
  b.sheets[1].cells.B5 = { t: 'n', v: 0.2 }; // 1000+ units now get 20% instead of 15%
  const d = diffVersions({ a: { workbook: load(), spec: PRICING_SPEC }, b: { workbook: b, spec: PRICING_SPEC }, n: 2000 });
  assert.ok(d.perOutput.total.changedShare > 0.5, String(d.perOutput.total.changedShare));
  assert.equal(d.perOutput.shipping.changedShare, 0);
  assert.ok(d.perOutput.total.meanDelta < 0);
  assert.equal(d.segments[0].input, 'quantity');
  assert.ok(d.segments[0].range[0] >= 1000, JSON.stringify(d.segments[0]));
  assert.match(d.headline, /^Total changed for \d+% of cases/);
});

test('a narrow change is localised in the headline', () => {
  const b = load();
  b.sheets[0].cells.B6 = { t: 'n', v: 0, f: 'IF(B4>500,0,25)+IF(B1<5,10,0)' }; // small-order fee
  const d = diffVersions({ a: { workbook: load(), spec: PRICING_SPEC }, b: { workbook: b, spec: PRICING_SPEC }, n: 2000 });
  assert.ok(d.perOutput.shipping.changedShare > 0 && d.perOutput.shipping.changedShare < 0.2);
  assert.match(d.headline, /mostly when Quantity is below/);
});
