import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compare, checkShape } from '../server/pipeline/compare.js';
import { parseArxiv } from '../server/arxiv.js';

const axes = { x: { min: 0, max: 10, scale: 'linear' }, y: { min: 0, max: 100, scale: 'linear' } };
const xs = Array.from({ length: 101 }, (_, i) => i / 10);

test('identical curve is reproduced', () => {
  const result = { x: xs, series: { y: xs.map((x) => x * x) } };
  const dig = { axes, series: [{ key: 'y', points: [[1, 1], [5, 25], [9, 81]] }] };
  const c = compare(result, dig, ['y']);
  assert.equal(c.status, 'reproduced');
  assert.ok(c.worstNrmse < 0.01);
});

test('a curve off by 10% of the axis is partial, by 30% failed', () => {
  const dig = { axes, series: [{ key: 'y', points: [[1, 10], [5, 50], [9, 90]] }] };
  assert.equal(compare({ x: xs, series: { y: xs.map((x) => x * 10 + 10) } }, dig, ['y']).status, 'partial');
  assert.equal(compare({ x: xs, series: { y: xs.map((x) => x * 10 + 30) } }, dig, ['y']).status, 'failed');
});

test('log axes compare in decades', () => {
  const logAxes = { x: { min: 0, max: 10, scale: 'linear' }, y: { min: 1, max: 1e6, scale: 'log' } };
  const result = { x: xs, series: { y: xs.map((x) => 10 ** (x / 2)) } };
  const dig = { axes: logAxes, series: [{ key: 'y', points: [[2, 10], [6, 1000], [10, 1e5]] }] };
  assert.equal(compare(result, dig, ['y']).status, 'reproduced');
});

test('points outside the simulated range lower coverage and fail', () => {
  const dig = { axes, series: [{ key: 'y', points: [[20, 1], [30, 2], [5, 25]] }] };
  const c = compare({ x: xs, series: { y: xs.map((x) => x * x) } }, dig, ['y']);
  assert.ok(c.coverage < 0.6);
  assert.equal(c.status, 'failed');
});

test('shape check names what is wrong', () => {
  assert.match(checkShape({ x: [0, 1], series: {} }, ['I']).join(), /series.I is missing/);
  assert.match(checkShape({ x: [0, 1], series: { I: [0, NaN] } }, ['I']).join(), /NaN/);
  assert.match(checkShape(null, ['I']).join(), /must return/);
});

test('arXiv input parsing', () => {
  assert.equal(parseArxiv('2003.06031'), '2003.06031');
  assert.equal(parseArxiv('https://arxiv.org/abs/2003.06031v2'), '2003.06031v2');
  assert.equal(parseArxiv('arxiv.org/pdf/cond-mat/0001432'), 'cond-mat/0001432');
  assert.equal(parseArxiv('arXiv:2003.06031'), '2003.06031');
  assert.throws(() => parseArxiv(''), /Paste an arXiv/);
  assert.throws(() => parseArxiv('https://example.com/paper.pdf'), /Only arXiv/);
  assert.throws(() => parseArxiv('hello world'), /does not look like/);
  assert.throws(() => parseArxiv('x'.repeat(400)), /too long/);
});
