// Server endpoints on an ephemeral port, with a temp store and recorded Claude answers (no API calls).
process.env.CLAUDE_MODE = process.env.PIPE_RECORD ? 'record' : 'replay'; // PIPE_RECORD=1 records new fixtures (real API)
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

function quoteSheet(top = 0.1) {
  const ws = XLSX.utils.aoa_to_sheet([
    ['Quantity', 120], ['Unit price', 9.5], ['Region', 'EU'], ['Subtotal', null], ['Volume discount', null],
    ['Discounted', null], ['Shipping', null], ['Tax rate', 0.2], ['Tax', null], ['Total', null],
  ]);
  const F = (a, f, v) => { ws[a] = { t: 'n', f, v }; };
  const disc = 1140 * (1 - top); const tax = Math.round(disc * 0.2 * 100) / 100;
  F('B4', 'B1*B2', 1140);
  F('B5', `IF(B1>=100,${top},IF(B1>=50,0.05,0))`, top);
  F('B6', 'B4*(1-B5)', disc);
  F('B7', 'VLOOKUP(B3,Rates!A2:B4,2,FALSE)', 15);
  F('B9', 'ROUND(B6*B8,2)', tax);
  F('B10', 'B6+B7+B9', disc + 15 + tax);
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

test('health, CORS only on the public calculation API', async () => {
  const h = await j('/api/health');
  assert.equal(h.status, 200);
  assert.equal(h.body.ok, true);
  assert.equal(h.headers.get('access-control-allow-origin'), null);
  assert.equal(h.headers.get('x-content-type-options'), 'nosniff');
  const pre = await fetch(`${base}/api/tools/abc/calculate`, { method: 'OPTIONS', headers: { origin: 'https://other.example', 'access-control-request-method': 'POST' } });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-origin'), '*');
  const preUpload = await fetch(`${base}/api/tools`, { method: 'OPTIONS', headers: { origin: 'https://other.example', 'access-control-request-method': 'POST' } });
  assert.equal(preUpload.status, 403);
});

test('foreign Origin cannot upload; foreign Host is refused; POSTs need JSON', async () => {
  const r = await fetch(`${base}/api/tools`, { method: 'POST', headers: { origin: 'https://evil.example', 'x-file-name': 'q.xlsx' }, body: quoteSheet() });
  assert.equal(r.status, 403);
  const ex = await fetch(`${base}/api/examples/mini-quote/open`, { method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/json' }, body: '{}' });
  assert.equal(ex.status, 403);
  const same = await fetch(`${base}/api/health`, { headers: { origin: base } });
  assert.equal(same.status, 200);
  const http = await import('node:http');
  const status = await new Promise((resolve, reject) => {
    const req = http.request(`${base}/api/health`, { headers: { host: 'attacker.example:80' } }, (res) => { res.resume(); resolve(res.statusCode); });
    req.on('error', reject); req.end();
  });
  assert.equal(status, 403);
  const form = await fetch(`${base}/api/examples/mini-quote/open`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}' });
  assert.equal(form.status, 415);
});

test('static pages carry a strict CSP', async () => {
  const r = await fetch(`${base}/dev.html`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  const html = await r.text();
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/, 'no inline script');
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

  // New version of the sheet (top discount 10% → 12%): re-proved, with a behaviour diff against v1.
  const up2 = await upload(quoteSheet(0.12), 'quote-v2.xlsx', `/api/tools/${up.body.toolId}/versions`);
  assert.equal(up2.status, 202);
  assert.equal(up2.body.version, 2);
  let job2;
  for (let i = 0; i < 300; i++) {
    job2 = (await j(`/api/jobs/${up2.body.jobId}`)).body;
    if (job2.status !== 'running') break;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.equal(job2.status, 'done', JSON.stringify(job2.error));
  const run2 = (await j(`/api/tools/${up.body.toolId}/versions/2`)).body;
  assert.equal(run2.status, 'proved');
  assert.ok(run2.diff, 'diff against v1');
  assert.equal(run2.diff.against, 1);
  assert.ok(run2.diff.headline);
  const calc2 = await post(`/api/tools/${up.body.toolId}/calculate`, { inputs: { [qty.name]: 120 } });
  assert.equal(calc2.body.version, 2);
  assert.ok(calc2.body.outputs[run2.spec.outputs.find((o) => o.cell === 'Quote!B10').name] < 1246.2);
  const old = await post(`/api/tools/${up.body.toolId}/calculate`, { inputs: { [qty.name]: 120 }, version: 1 });
  assert.equal(old.body.version, 1);
});

test('examples list and open as a saved tool; calculate validates inputs', async () => {
  const ex = await j('/api/examples');
  assert.equal(ex.body.examples.length, 1);
  assert.equal(ex.body.examples[0].slug, 'mini-quote');
  const op = await post('/api/examples/mini-quote/open', {});
  const calcCors = await post('/api/tools/nope/calculate', { inputs: {} });
  assert.equal(calcCors.headers.get('access-control-allow-origin'), '*');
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
  // a missing tool still gets the app (it draws the not-found screen), but with a real 404
  const r = await fetch(`${base}/t/abc`);
  assert.equal(r.status, 404);
  assert.match(r.headers.get('content-type'), /text\/html/);
  assert.equal((await fetch(`${base}/`)).status, 200);
  assert.equal((await fetch(`${base}/no-such-page`)).status, 404);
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
