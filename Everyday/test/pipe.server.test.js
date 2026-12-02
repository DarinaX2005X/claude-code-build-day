// Server endpoints on an ephemeral port, with a temp store and recorded Claude answers (no API calls).
process.env.CLAUDE_MODE = 'replay';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as XLSX from 'xlsx';
import { createApp, validateInputs, MAX_UPLOAD } from '../server/index.js';
import { createStore } from '../server/store.js';
import { resetEnvCache } from '../agent/claude.js';

resetEnvCache();

function quoteSheet() {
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

const SPEC = {
  title: 'Mini quote', summary: '',
  inputs: [
    { cell: 'S!B1', name: 'quantity', label: 'Quantity', kind: 'integer', min: 1, max: 500, value: 10 },
    { cell: 'S!B2', name: 'rate', label: 'Rate', kind: 'percent', min: 0, max: 1, value: 0.2 },
    { cell: 'S!B3', name: 'region', label: 'Region', kind: 'choice', options: ['EU', 'US'], value: 'EU' },
  ],
  outputs: [{ cell: 'S!B4', name: 'total', label: 'Total' }],
  blocks: [],
};
const PROGRAM = `function calculate(input) {
  // S!B4 total
  const ship = input.region === 'EU' ? 5 : 9;
  return { total: xl.round(input.quantity * (1 + input.rate), 2) + ship };
}`;

let tmp; let server; let base; let store;
before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'everyday-'));
  const savedDir = path.join(tmp, 'saved');
  fs.mkdirSync(path.join(savedDir, 'mini-quote'), { recursive: true });
  fs.writeFileSync(path.join(savedDir, 'mini-quote', 'run.json'), JSON.stringify({
    toolId: 'x', version: 1, createdAt: new Date().toISOString(), source: 'saved', spec: SPEC, program: PROGRAM,
    rounds: [{ round: 0, matched: 9000, total: 10000, note: 'first draft' }, { round: 1, matched: 10000, total: 10000, note: 'fixed' }],
    proof: { total: 10000, matched: 10000, mismatched: 0, unsupported: 0, cases: [] }, issues: [], status: 'proved',
    statusLine: 'Proved: matches the sheet on all 10,000 inputs.', workbookMeta: { fileName: 'mini.xlsx' }, cost: { usd: 0.1 }, timing: { totalMs: 1000 },
  }));
  store = createStore({ liveDir: path.join(tmp, 'live'), savedDir });
  ({ server } = createApp({ store }));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await new Promise((r) => server.close(r));
  fs.rmSync(tmp, { recursive: true, force: true });
});

const j = async (p, opts) => { const r = await fetch(base + p, opts); return { status: r.status, body: await r.json(), headers: r.headers }; };
const upload = (buf, name, p = '/api/tools') => j(p, { method: 'POST', headers: name ? { 'x-file-name': encodeURIComponent(name) } : {}, body: buf });
const post = (p, body) => j(p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) });

test('health and CORS', async () => {
  const h = await j('/api/health');
  assert.equal(h.status, 200);
  assert.equal(h.body.ok, true);
  assert.equal(h.headers.get('access-control-allow-origin'), '*');
  const o = await fetch(`${base}/api/tools`, { method: 'OPTIONS' });
  assert.equal(o.status, 204);
  assert.match(o.headers.get('access-control-allow-methods'), /POST/);
});

test('bad uploads get clear messages', async () => {
  const empty = await upload(Buffer.alloc(0), 'a.xlsx');
  assert.equal(empty.status, 400); assert.match(empty.body.error, /empty/);
  const noName = await upload(Buffer.from('x'), null);
  assert.equal(noName.status, 400); assert.match(noName.body.error, /x-file-name/);
  const png = await upload(Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]), 'photo.png');
  assert.equal(png.status, 415); assert.match(png.body.error, /not a spreadsheet/);
  const fake = await upload(Buffer.from('hello world, just text'), 'fake.xlsx');
  assert.equal(fake.status, 415); assert.match(fake.body.error, /not a valid xlsx/);
  const big = await upload(Buffer.alloc(MAX_UPLOAD + 10, 0x50), 'big.xlsx');
  assert.equal(big.status, 413); assert.match(big.body.error, /8 MB/);
});

test('upload → job → proved run → calculate → calculations log', { timeout: 120000 }, async () => {
  const up = await upload(quoteSheet(), 'quote.xlsx');
  assert.equal(up.status, 202);
  assert.ok(up.body.toolId && up.body.jobId);
  let job;
  for (let i = 0; i < 200; i++) {
    job = (await j(`/api/jobs/${up.body.jobId}`)).body;
    if (job.status !== 'running') break;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.equal(job.status, 'done', JSON.stringify(job.error));
  assert.equal(job.runStatus, 'proved');
  const tool = await j(`/api/tools/${up.body.toolId}`);
  assert.equal(tool.status, 200);
  assert.equal(tool.body.versions.length, 1);
  const run = await j(`/api/tools/${up.body.toolId}/versions/1`);
  assert.equal(run.body.status, 'proved');
  const qty = run.body.spec.inputs.find((i) => i.cell === 'Quote!B1');
  const total = run.body.spec.outputs.find((o) => o.cell === 'Quote!B10');
  const calc = await post(`/api/tools/${up.body.toolId}/calculate`, { inputs: { [qty.name]: 120 } });
  assert.equal(calc.status, 200, JSON.stringify(calc.body));
  assert.ok(Math.abs(calc.body.outputs[total.name] - 1246.2) < 1e-6);
  assert.equal(calc.body.version, 1);
  const log = await j(`/api/tools/${up.body.toolId}/calculations`);
  assert.equal(log.body.calculations.length, 1);
  assert.equal(log.body.calculations[0].id, calc.body.calcId);
  const list = await j('/api/tools');
  assert.ok(list.body.tools.some((t) => t.id === up.body.toolId));
});

test('examples list and open as a saved tool; calculate validates inputs', async () => {
  const ex = await j('/api/examples');
  assert.equal(ex.body.examples.length, 1);
  assert.equal(ex.body.examples[0].slug, 'mini-quote');
  const op = await post('/api/examples/mini-quote/open', {});
  assert.equal(op.status, 200);
  assert.equal(op.body.source, 'saved');
  const id = op.body.toolId;
  const ok = await post(`/api/tools/${id}/calculate`, { inputs: { quantity: 100, rate: '10%', region: 'US' } });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.outputs.total, 119);
  const bad = await post(`/api/tools/${id}/calculate`, { inputs: { quantity: 2.5, rate: 'abc', region: 'Mars', extra: 1 } });
  assert.equal(bad.status, 400);
  assert.match(bad.body.fields.quantity, /whole number/);
  assert.match(bad.body.fields.rate, /number/);
  assert.match(bad.body.fields.region, /one of: EU, US/);
  assert.match(bad.body.fields.extra, /Unknown input/);
  const range = await post(`/api/tools/${id}/calculate`, { inputs: { quantity: 9999 } });
  assert.equal(range.status, 400);
  assert.match(range.body.fields.quantity, /between 1 and 500/);
  const notJson = await post(`/api/tools/${id}/calculate`, '{oops');
  assert.equal(notJson.status, 400);
  const missing = await post('/api/tools/nope/calculate', { inputs: {} });
  assert.equal(missing.status, 404);
});

test('static fallback and unknown routes', async () => {
  const r = await fetch(`${base}/t/abc`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /text\/html/);
  const api404 = await j('/api/nothing');
  assert.equal(api404.status, 404);
  const job404 = await j('/api/jobs/zzz');
  assert.equal(job404.status, 404);
  const trav = await fetch(`${base}/..%2F..%2Fpackage.json`);
  assert.notEqual(trav.status, 200);
});

test('validateInputs defaults missing fields and allows out-of-range on request', () => {
  const r = validateInputs(SPEC, {});
  assert.deepEqual(r.values, { quantity: 10, rate: 0.2, region: 'EU' });
  assert.deepEqual(r.defaulted, ['quantity', 'rate', 'region']);
  const w = validateInputs(SPEC, { quantity: 900 }, { allowOutOfRange: true });
  assert.equal(Object.keys(w.errors).length, 0);
  assert.match(w.warnings.quantity, /between/);
});
