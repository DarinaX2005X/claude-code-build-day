// Claude wrapper: fixtures, replay errors, key errors, cost. No real API calls.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fixtureKey, costUsd, readEnvFile, callClaude, createLedger, ClaudeError, resetEnvCache } from '../agent/claude.js';
import { validateSpec, camel, normAddr } from '../agent/understand.js';
import { mismatchText } from '../agent/repair.js';

test('fixture key is stable and sensitive to every part', () => {
  const base = { model: 'claude-sonnet-5-5', system: 's', messages: [{ role: 'user', content: 'x' }], schema: { type: 'object' } };
  assert.equal(fixtureKey(base), fixtureKey({ ...base }));
  assert.notEqual(fixtureKey(base), fixtureKey({ ...base, model: 'claude-haiku-5-5' }));
  assert.notEqual(fixtureKey(base), fixtureKey({ ...base, system: 't' }));
  assert.notEqual(fixtureKey(base), fixtureKey({ ...base, messages: [{ role: 'user', content: 'y' }] }));
  assert.notEqual(fixtureKey(base), fixtureKey({ ...base, schema: null }));
  assert.match(fixtureKey(base), /^[0-9a-f]{64}$/);
});

test('cost uses per-model prices', () => {
  assert.equal(costUsd('claude-sonnet-5-5', { input_tokens: 1e6, output_tokens: 0 }), 2);
  assert.equal(costUsd('claude-sonnet-5-5', { input_tokens: 0, output_tokens: 1e6 }), 10);
  assert.equal(costUsd('claude-haiku-5-5', { input_tokens: 1e6, output_tokens: 1e6 }), 0.6);
});

test('.env parser handles comments, quotes and blank values', () => {
  const f = path.join(os.tmpdir(), `env-${process.pid}.txt`);
  fs.writeFileSync(f, '# c\nA=1\nB="two words"\nC=\n  D = x=y \n');
  const e = readEnvFile(f);
  assert.deepEqual(e, { A: '1', B: 'two words', C: '', D: 'x=y' });
  fs.unlinkSync(f);
});

test('replay mode without a fixture throws a clear error', async () => {
  process.env.CLAUDE_MODE = 'replay';
  resetEnvCache();
  await assert.rejects(
    callClaude({ stage: 'understand', prompt: `never-recorded ${Date.now()}`, schema: { type: 'object' } }),
    (err) => err instanceof ClaudeError && err.code === 'no_fixture' && /CLAUDE_MODE=live/.test(err.retryHint),
  );
});

test('live mode without a key gives the human key message', async () => {
  const saved = { mode: process.env.CLAUDE_MODE, key: process.env.ANTHROPIC_API_KEY };
  process.env.CLAUDE_MODE = 'live';
  process.env.ANTHROPIC_API_KEY = 'x'; // too short = missing
  resetEnvCache();
  try {
    await assert.rejects(callClaude({ stage: 'understand', prompt: 'hi' }), (err) => err.code === 'no_key' && /no Anthropic key/.test(err.userMessage) && /\.env/.test(err.retryHint));
  } finally {
    process.env.CLAUDE_MODE = saved.mode ?? 'replay';
    if (saved.key === undefined) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = saved.key;
    process.env.CLAUDE_MODE = 'replay';
    resetEnvCache();
  }
});

test('ledger sums calls', () => {
  const l = createLedger();
  l.add({ stage: 'a', model: 'm', usd: 0.1, ms: 5, usage: { input_tokens: 10, output_tokens: 2 } });
  l.add({ stage: 'b', model: 'm', usd: 0.2, ms: 5, usage: { input_tokens: 1, output_tokens: 1 } });
  const t = l.totals();
  assert.equal(t.calls, 2); assert.equal(t.inputTokens, 11); assert.equal(t.outputTokens, 3);
  assert.ok(Math.abs(t.usd - 0.3) < 1e-9);
});

test('spec validation drops bad cells and fixes kinds', () => {
  const workbook = { fileName: 'q.xlsx', sheets: [{ name: 'Quote', cells: { B1: { v: 10, t: 'n' }, B2: { v: 'EU', t: 's' }, B3: { v: 20, f: 'B1*2', t: 'n' } } }] };
  const graph = { inputCandidates: ['Quote!B1'], outputCandidates: ['Quote!B3'], labels: {} };
  const { spec, warnings } = validateSpec({
    title: 'Q', summary: '',
    inputs: [
      { cell: 'quote!$B$1', name: 'Qty count', label: 'Qty', unit: '', kind: 'integer', min: null, max: null, options: [] },
      { cell: 'Quote!B2', name: 'region', label: 'Region', unit: '', kind: 'number', min: 0, max: 1, options: ['EU', 'US'] },
      { cell: 'Quote!B3', name: 'bad', label: 'formula as input', unit: '', kind: 'number', min: 0, max: 1, options: [] },
      { cell: 'Nope!A1', name: 'ghost', label: 'ghost', unit: '', kind: 'number', min: 0, max: 1, options: [] },
    ],
    outputs: [{ cell: 'Quote!B1', name: 'notFormula', label: 'x', unit: '' }, { cell: 'Quote!B3', name: 'total', label: 'Total', unit: 'USD' }],
    blocks: [],
  }, { workbook, graph });
  assert.deepEqual(spec.inputs.map((i) => [i.cell, i.name, i.kind]), [['Quote!B1', 'qtyCount', 'integer'], ['Quote!B2', 'region', 'choice']]);
  assert.equal(spec.inputs[0].min, 5); assert.equal(spec.inputs[0].max, 15);
  assert.deepEqual(spec.outputs.map((o) => o.name), ['total']);
  assert.equal(warnings.length, 3);
});

test('camel and address helpers', () => {
  assert.equal(camel('Unit price (USD)'), 'unitPriceUSD');
  assert.equal(camel('2nd tier'), 'v2ndTier');
  assert.equal(normAddr("'My Sheet'!$c$7"), 'My Sheet!C7');
  assert.equal(normAddr('B2', 'S'), 'S!B2');
});

test('mismatch text accepts array and object traces', () => {
  const t = mismatchText({ total: 10, matched: 9, mismatched: 1, tolerance: 1e-9, cases: [{ inputs: { a: 1 }, expected: { x: 2 }, actual: { x: 3 }, trace: [{ cell: 'S!B1', value: 4 }] }] });
  assert.match(t, /S!B1=4/);
  assert.match(t, /9 of 10/);
});
