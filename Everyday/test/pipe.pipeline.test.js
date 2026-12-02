// Pipeline end to end on a small quote sheet, using recorded Claude answers (CLAUDE_MODE=replay, no API calls).
process.env.CLAUDE_MODE = process.env.PIPE_RECORD ? 'record' : 'replay'; // PIPE_RECORD=1 records new fixtures (real API)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { runPipeline, statusFrom } from '../agent/pipeline.js';
import { resetEnvCache } from '../agent/claude.js';

resetEnvCache();

/** Small price quote: tiers, a lookup table, rounding. Cached values set like Excel would. */
export function quoteSheet() {
  const ws = XLSX.utils.aoa_to_sheet([
    ['Quantity', 120], ['Unit price', 9.5], ['Region', 'EU'], ['Subtotal', null], ['Volume discount', null],
    ['Discounted', null], ['Shipping', null], ['Tax rate', 0.2], ['Tax', null], ['Total', null],
  ]);
  const F = (a, f, v) => { ws[a] = { t: 'n', f, v }; };
  F('B4', 'B1*B2', 1140);
  F('B5', 'IF(B1>=100,0.1,IF(B1>=50,0.05,0))', 0.1);
  F('B6', 'B4*(1-B5)', 1026);
  F('B7', 'VLOOKUP(B3,Rates!A2:B4,2,FALSE)', 15);
  F('B9', 'ROUND(B6*B8,2)', 205.2);
  F('B10', 'B6+B7+B9', 1246.2);
  const rates = XLSX.utils.aoa_to_sheet([['Region', 'Shipping'], ['EU', 15], ['US', 25], ['UK', 20]]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Quote');
  XLSX.utils.book_append_sheet(wb, rates, 'Rates');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
}

test('pipeline proves the quote sheet from recorded answers', { timeout: 120000 }, async () => {
  const events = [];
  const run = await runPipeline({ buffer: quoteSheet(), fileName: 'quote.xlsx', toolId: 'test-quote' }, (e) => events.push(e));
  assert.equal(run.status, 'proved', run.statusLine);
  assert.equal(run.proof.total, 10000);
  assert.equal(run.proof.matched, 10000);
  assert.match(run.program, /function calculate\s*\(input\)/);
  assert.ok(run.spec.inputs.some((i) => i.cell === 'Quote!B1'), 'quantity is an input');
  assert.ok(run.spec.outputs.some((o) => o.cell === 'Quote!B10'), 'total is an output');
  assert.ok(run.rounds.length >= 1 && run.rounds[0].round === 0);
  assert.ok(run.cost.usd > 0, 'cost comes from recorded usage');
  assert.ok(run.timing.totalMs > 0 && run.timing.stages.parse >= 0);
  assert.deepEqual([...new Set(events.map((e) => e.stage))].slice(0, 3), ['parse', 'graph', 'understand']);
  assert.equal(events.at(-1).stage, 'done');
});

test('pipeline turns a broken file into a human error', async () => {
  await assert.rejects(
    runPipeline({ buffer: Buffer.from('PK\u0003\u0004 not really a zip'), fileName: 'broken.xlsx', toolId: 't' }),
    (err) => err.name === 'PipelineError' && err.stage === 'parse' && err.userMessage.length > 10 && err.retryHint.length > 5,
  );
});

test('pipeline refuses a sheet with no formulas', async () => {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['a', 1], ['b', 2]]), 'S');
  await assert.rejects(
    runPipeline({ buffer: XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }), fileName: 'plain.xlsx', toolId: 't' }),
    (err) => err.code === 'no_formulas' && /no formulas/.test(err.userMessage),
  );
});

test('status line is honest for partial proofs', () => {
  const spec = { outputs: [{ name: 'total', label: 'Total', cell: 'Quote!F12' }] };
  const s = statusFrom({ total: 10000, matched: 9812, mismatched: 188, unsupported: 0, cases: [{ inputs: {}, expected: { total: 10.5 }, actual: { total: 10.49 } }] }, spec);
  assert.equal(s.status, 'partial');
  assert.equal(s.statusLine, 'Matches the sheet on 9,812 of 10,000 inputs; 188 differ in rounding of Total (Quote!F12).');
  assert.equal(statusFrom({ total: 10, matched: 10, unsupported: 0 }, spec).status, 'proved');
  assert.equal(statusFrom(null, spec, { compileError: 'SyntaxError' }).status, 'failed');
});
