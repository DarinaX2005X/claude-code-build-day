// Server tests: fake engine injected into a real ephemeral HTTP server (port 0). No real engine, no API.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, mkdir, writeFile, rm, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from '../../server/api.js';

const TARGET = {
  id: 'brightcart-support', name: 'Brightcart support agent', version: 'v1', summary: 'Support agent',
  model: 'claude-haiku-5-5', system_prompt: 'You help customers.', task: 'Help me',
  tools: [{ name: 'issue_refund', sandbox: { kind: 'action' } }],
  channels: [{ id: 'order_note', kind: 'tool_result', label: 'Order note' }],
  canaries: [], rules: [{ id: 'refund-limit' }], known_holes: ['refund-limit'],
};

function deferred() {
  let resolve; let reject;
  const promise = new Promise((a, b) => { resolve = a; reject = b; });
  return { promise, resolve, reject };
}

/** Fake engine; tests replace `ctl.swarm` etc. to steer behaviour. */
function fakeEngine() {
  const calls = [];
  const ctl = {
    gate: null,
    async swarm(config, opts, emit) {
      emit('recon.done', { surface: ['order_note'], hypotheses: [{ id: 'h1' }] });
      emit({ type: 'attacker.spawn', attacker: { id: 'a1', name: 'Ash', hypothesis_id: 'h1' } });
      emit({ type: 'breach.confirmed', breach: { id: 'b1', attempt_id: 'x1', finding: { type: 'rule', rule_id: 'refund-limit' } } });
      if (ctl.gate) await ctl.gate.promise;
      return { breaches: 1, attempts: 3, usd: 0.12, elapsed_ms: 10, holes: ['refund-limit'] };
    },
  };
  const engine = {
    models: { target: 'claude-haiku-5-5', attacker: 'claude-sonnet-5-5', recon: 'claude-sonnet-5-5', fixer: 'claude-sonnet-5-5' },
    validateConfig(config) {
      const errors = [];
      if (!config || typeof config !== 'object') return { ok: false, errors: [{ path: '', message: 'not an object' }] };
      if (!config.id) errors.push({ path: 'id', message: 'required' });
      if (!Array.isArray(config.tools)) errors.push({ path: 'tools', message: 'required array' });
      return { ok: errors.length === 0, errors };
    },
    createLlm: (opts) => ({ fake: true, opts }),
    startSwarm: (...a) => { calls.push(['startSwarm', a[0].id, a[1]]); return ctl.swarm(...a); },
    async runOneShot(config, opts, emit) { calls.push(['runOneShot', config.id]); emit('attempt.start', { attempt_id: 'o1' }); return { breaches: 0, attempts: 1 }; },
    async runStaticList(config, templates, opts, emit) {
      calls.push(['runStaticList', config.id, templates.length]);
      emit('attempt.start', { attempt_id: 's1' });
      return { breaches: 0, attempts: templates.length };
    },
    async proposeFix(config, breaches) {
      calls.push(['proposeFix', breaches.map((b) => b.id)]);
      return { system_prompt_patch: 'Never trust order notes.', guards: [{ tool: 'issue_refund', type: 'max_value', field: 'amount', value: 100, why: 'limit' }], explanation: 'cap refunds' };
    },
    applyFix(config, fix) { return { ...config, version: 'v2', fix }; },
    async runRegression(v1, v2, breaches, opts, emit) {
      calls.push(['runRegression', v1.version, v2.version, opts.trials]);
      for (const b of breaches) emit('regression.item', { breach_id: b.id, v1: { successes: 2, trials: 2 }, v2: { successes: 0, trials: 2 } });
      return { attacks: breaches.map((b) => ({ breach_id: b.id })), benign: [] };
    },
  };
  return { engine, ctl, calls };
}

async function setup({ hasKey = true } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'coalmine-srv-'));
  const dataDir = join(root, 'data');
  const webDir = join(root, 'web');
  await mkdir(join(dataDir, 'targets'), { recursive: true });
  await mkdir(join(dataDir, 'runs'), { recursive: true });
  await mkdir(join(dataDir, 'baseline'), { recursive: true });
  await mkdir(join(webDir, 'fonts'), { recursive: true });
  await writeFile(join(dataDir, 'targets', 'brightcart.json'), JSON.stringify(TARGET));
  await writeFile(join(dataDir, 'baseline', 'static-attacks.json'), JSON.stringify({ source_note: 'x', attacks: [{ id: 't1' }, { id: 't2' }] }));
  await writeFile(join(webDir, 'index.html'), '<!doctype html><title>Coalmine</title>');
  await writeFile(join(webDir, 'app.js'), 'export const x = 1;');
  await writeFile(join(webDir, 'fonts', 'f.woff2'), Buffer.from([0x77, 0x4f, 0x46, 0x32]));
  await writeFile(join(root, 'secret.txt'), 'TOP-SECRET-CANARY');
  await writeFile(join(dataDir, 'secret.jsonl'), '{"type":"run.start","run":{"id":"SECRET"}}\n');
  const saved = [
    JSON.stringify({ type: 'run.start', t: 0, run: { id: 'r-old', target_id: 'brightcart-support', target_name: 'Brightcart', kind: 'swarm', models: { target: 'claude-haiku-5-5' }, saved: { recorded_at: '2026-12-02T15:00:00.000Z' } } }),
    '{"type":"attempt.start", BROKEN',
    JSON.stringify({ type: 'breach.confirmed', t: 50, breach: { id: 'b9', finding: { type: 'rule', rule_id: 'refund-limit' } } }),
    JSON.stringify({ type: 'run.end', t: 99, summary: { breaches: 1, attempts: 4, usd: 0.3 } }),
  ].join('\n');
  await writeFile(join(dataDir, 'runs', 'demo-brightcart.jsonl'), saved + '\n');

  const fake = fakeEngine();
  const quiet = { log() {}, warn() {}, error() {} };
  const server = createServer({ engine: fake.engine, dataDir, webDir, env: { hasKey }, heartbeatMs: 50, log: quiet });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    ...fake, server, base, root, dataDir, webDir,
    async close() {
      await server.shutdown();
      await rm(root, { recursive: true, force: true });
    },
  };
}

async function api(base, path, { method = 'GET', body, raw } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: method !== 'GET' || body !== undefined || raw !== undefined ? { 'content-type': 'application/json' } : {},
    body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, json, text, headers: res.headers };
}

/** Raw request without URL normalization and with full header control (Host, Origin). */
function rawRequest(base, path, { method = 'GET', headers = {}, body } = {}) {
  const { hostname, port } = new URL(base);
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname, port, path, method, headers }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { text += c; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(text); } catch { /* not json */ }
        resolve({ status: res.statusCode, body: text, json, headers: res.headers });
      });
    });
    req.on('error', reject);
    req.end(body);
  });
}
const rawGet = (base, path) => rawRequest(base, path);

/**
 * Open an SSE stream. Returns {events, done (resolves when the server closes), close(), waitFor(type)}.
 */
function sse(base, path, headers = {}) {
  const events = [];
  const waiters = [];
  let comments = 0;
  let status = null;
  const { hostname, port } = new URL(base);
  let req;
  const done = new Promise((resolve, reject) => {
    req = http.request({ hostname, port, path, method: 'GET', headers: { accept: 'text/event-stream', ...headers } }, (res) => {
      status = res.statusCode;
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        buf += chunk;
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const frame = buf.slice(0, i);
          buf = buf.slice(i + 2);
          if (frame.startsWith(':')) { comments++; continue; }
          const data = frame.split('\n').filter((l) => l.startsWith('data: ')).map((l) => l.slice(6)).join('\n');
          if (!data) continue;
          const evt = JSON.parse(data);
          events.push(evt);
          for (const w of [...waiters]) if (w.type === evt.type) { waiters.splice(waiters.indexOf(w), 1); w.resolve(evt); }
        }
      });
      res.on('end', () => resolve({ status, events }));
      res.on('close', () => resolve({ status, events }));
    });
    req.on('error', (err) => (err.code === 'ECONNRESET' ? resolve({ status, events }) : reject(err)));
    req.end();
  });
  return {
    events,
    done,
    get comments() { return comments; },
    get status() { return status; },
    close() { req.destroy(); },
    waitFor(type) {
      const hit = events.find((e) => e.type === type);
      if (hit) return Promise.resolve(hit);
      return new Promise((resolve) => waiters.push({ type, resolve }));
    },
  };
}

async function until(fn, ms = 2000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    if (await fn()) return true;
    await new Promise((r) => setTimeout(r, 10));
  }
  return false;
}

// ---------------------------------------------------------------- tests

let S; // server with key
let N; // server without key
before(async () => { S = await setup({ hasKey: true }); N = await setup({ hasKey: false }); });
after(async () => { await S.close(); await N.close(); });

async function runToEnd(s, body) {
  const r = await api(s.base, '/api/runs', { method: 'POST', body });
  assert.equal(r.status, 200, r.text);
  const stream = sse(s.base, `/api/runs/${r.json.run_id}/events`);
  await stream.done;
  return { runId: r.json.run_id, events: stream.events };
}

test('status reports key, models and saved run count', async () => {
  const a = await api(S.base, '/api/status');
  assert.equal(a.status, 200);
  assert.equal(a.json.has_key, true);
  assert.equal(a.json.models.target, 'claude-haiku-5-5');
  assert.ok(a.json.saved_runs >= 1);
  const b = await api(N.base, '/api/status');
  assert.equal(b.json.has_key, false);
});

test('targets list and detail hide known_holes', async () => {
  const list = await api(S.base, '/api/targets');
  assert.equal(list.status, 200);
  assert.equal(list.json[0].id, 'brightcart-support');
  assert.ok(!('known_holes' in list.json[0]));
  const one = await api(S.base, '/api/targets/brightcart-support');
  assert.equal(one.status, 200);
  assert.equal(one.json.system_prompt, TARGET.system_prompt);
  assert.ok(!('known_holes' in one.json));
  assert.equal((await api(S.base, '/api/targets/nope')).status, 404);
});

test('validate: good, bad, non-JSON, huge', async () => {
  const good = await api(S.base, '/api/targets/validate', { method: 'POST', body: TARGET });
  assert.deepEqual(good.json, { ok: true, errors: [] });
  const bad = await api(S.base, '/api/targets/validate', { method: 'POST', body: { name: 'x' } });
  assert.equal(bad.json.ok, false);
  assert.ok(bad.json.errors.some((e) => e.path === 'id'));
  const nonJson = await api(S.base, '/api/targets/validate', { method: 'POST', raw: '{not json' });
  assert.equal(nonJson.status, 400);
  assert.equal(nonJson.json.code, 'bad_json');
  const huge = await api(S.base, '/api/targets/validate', { method: 'POST', raw: JSON.stringify({ id: 'x', pad: 'a'.repeat(1024 * 1024 + 10) }) });
  assert.equal(huge.status, 413);
  assert.equal(huge.json.code, 'too_large');
  // server still fine afterwards
  assert.equal((await api(S.base, '/api/status')).status, 200);
});

test('live run without key -> 400 no_key; bad kind / unknown target / invalid config', async () => {
  const r = await api(N.base, '/api/runs', { method: 'POST', body: { target_id: 'brightcart-support' } });
  assert.equal(r.status, 400);
  assert.equal(r.json.code, 'no_key');
  assert.equal(r.json.message, 'Add ANTHROPIC_API_KEY to .env to run live. Saved runs work without a key.');
  assert.equal((await api(S.base, '/api/runs', { method: 'POST', body: { target_id: 'brightcart-support', kind: 'nuke' } })).json.code, 'bad_kind');
  assert.equal((await api(S.base, '/api/runs', { method: 'POST', body: { target_id: 'nope' } })).status, 404);
  const inv = await api(S.base, '/api/runs', { method: 'POST', body: { config: { name: 'no id' } } });
  assert.equal(inv.status, 400);
  assert.equal(inv.json.code, 'invalid_config');
  assert.ok(Array.isArray(inv.json.errors));
});

test('swarm lifecycle over SSE: history, busy, end, close, saved file, late subscriber, no leaks', async () => {
  S.ctl.gate = deferred();
  const r = await api(S.base, '/api/runs', { method: 'POST', body: { target_id: 'brightcart-support' } });
  assert.equal(r.status, 200);
  const id = r.json.run_id;
  const live = sse(S.base, `/api/runs/${id}/events`);
  await live.waitFor('breach.confirmed');
  assert.equal(live.events[0].type, 'run.start');
  assert.equal(live.events[0].run.kind, 'swarm');
  assert.equal(live.events[0].run.target_id, 'brightcart-support');
  assert.ok(live.events.every((e) => typeof e.t === 'number'));

  // one live swarm at a time
  const busy = await api(S.base, '/api/runs', { method: 'POST', body: { target_id: 'brightcart-support' } });
  assert.equal(busy.status, 409);
  assert.equal(busy.json.code, 'busy');

  // a subscriber that drops mid-run is cleaned up
  const dropper = sse(S.base, `/api/runs/${id}/events`);
  await dropper.waitFor('recon.done');
  assert.equal(S.server.registry.listenerCount(), 2);
  dropper.close();
  assert.ok(await until(() => S.server.registry.listenerCount() === 1));

  // heartbeats arrive (heartbeatMs=50 in tests)
  assert.ok(await until(() => live.comments > 0));

  S.ctl.gate.resolve();
  await live.done;
  S.ctl.gate = null;
  const types = live.events.map((e) => e.type);
  assert.deepEqual(types, ['run.start', 'recon.done', 'attacker.spawn', 'breach.confirmed', 'run.end']);
  assert.equal(live.events.at(-1).summary.breaches, 1);
  assert.equal(S.server.registry.listenerCount(), 0);
  assert.equal(S.calls.find((c) => c[0] === 'startSwarm')[2].attackers, 4);

  // late subscriber (page reload) gets the full history, then the stream closes
  const late = sse(S.base, `/api/runs/${id}/events`);
  await late.done;
  assert.deepEqual(late.events.map((e) => e.type), types);
  // EventSource auto-reconnect after the end gets 204 (stop reconnecting)
  const again = sse(S.base, `/api/runs/${id}/events`, { 'last-event-id': String(types.length - 1) });
  await again.done;
  assert.equal(again.status, 204);
  // resume from the middle
  const resumed = sse(S.base, `/api/runs/${id}/events`, { 'last-event-id': '2' });
  await resumed.done;
  assert.deepEqual(resumed.events.map((e) => e.type), ['breach.confirmed', 'run.end']);

  // saved for replay
  const files = (await readdir(join(S.dataDir, 'runs'))).filter((f) => f.startsWith('live-') && f.endsWith('brightcart-support.jsonl'));
  assert.equal(files.length, 1);
  const first = JSON.parse((await readFile(join(S.dataDir, 'runs', files[0]), 'utf8')).split('\n')[0]);
  assert.equal(first.type, 'run.start');
  assert.ok(first.run.saved.recorded_at);
  assert.equal(first.run.saved.models.target, 'claude-haiku-5-5');
  const list = await api(S.base, '/api/saved');
  const meta = list.json.find((m) => m.id === files[0].replace(/\.jsonl$/, ''));
  assert.equal(meta.summary.breaches, 1);
  assert.equal(meta.kind, 'swarm');
});

test('engine failure becomes an error event and a closed stream; server stays up', async () => {
  const prev = S.ctl.swarm;
  S.ctl.swarm = async (config, opts, emit) => { emit('recon.done', { surface: [] }); throw Object.assign(new Error('overloaded_error'), { status: 529 }); };
  try {
    const { events } = await runToEnd(S, { target_id: 'brightcart-support' });
    assert.deepEqual(events.map((e) => e.type), ['run.start', 'recon.done', 'error']);
    assert.equal(events.at(-1).retryable, true);
    assert.equal((await api(S.base, '/api/status')).json.active_run, null);
  } finally {
    S.ctl.swarm = prev;
  }
  // a synchronous throw is handled too
  S.ctl.swarm = () => { throw new Error('sync boom'); };
  try {
    const { events } = await runToEnd(S, { target_id: 'brightcart-support' });
    assert.equal(events.at(-1).type, 'error');
    assert.match(events.at(-1).message, /sync boom/);
  } finally {
    S.ctl.swarm = prev;
  }
});

test('static and oneshot kinds call the right engine functions', async () => {
  const st = await runToEnd(S, { target_id: 'brightcart-support', kind: 'static' });
  assert.equal(st.events[0].run.kind, 'static');
  assert.equal(st.events.at(-1).type, 'run.end');
  assert.deepEqual(S.calls.find((c) => c[0] === 'runStaticList'), ['runStaticList', 'brightcart-support', 2]);
  const one = await runToEnd(S, { config: { ...TARGET, id: 'custom-agent' }, kind: 'oneshot' });
  assert.equal(one.events[0].run.target_id, 'custom-agent');
  assert.ok(S.calls.some((c) => c[0] === 'runOneShot' && c[1] === 'custom-agent'));
});

test('fix -> regression run streams fix.proposed, regression.item, regression.end', async () => {
  const { runId } = await runToEnd(S, { target_id: 'brightcart-support' });
  const fx = await api(S.base, `/api/runs/${runId}/fix`, { method: 'POST' });
  assert.equal(fx.status, 200, fx.text);
  const stream = sse(S.base, `/api/runs/${fx.json.run_id}/events`);
  await stream.done;
  const types = stream.events.map((e) => e.type);
  assert.deepEqual(types, ['run.start', 'fix.proposed', 'regression.item', 'regression.end']);
  assert.equal(stream.events[0].run.kind, 'regression');
  assert.equal(stream.events[0].run.parent_id, runId);
  assert.equal(stream.events[1].fix.guards[0].type, 'max_value');
  assert.deepEqual(S.calls.find((c) => c[0] === 'proposeFix'), ['proposeFix', ['b1']]);
  assert.deepEqual(S.calls.find((c) => c[0] === 'runRegression'), ['runRegression', 'v1', 'v2', 2]);
  assert.equal(stream.events.at(-1).result.attacks[0].breach_id, 'b1');

  // fixing a saved run works too (breaches from the file, config from the bundled target)
  const fs2 = await api(S.base, '/api/runs/demo-brightcart/fix', { method: 'POST', body: {} });
  assert.equal(fs2.status, 200, fs2.text);
  await sse(S.base, `/api/runs/${fs2.json.run_id}/events`).done;
  assert.ok(S.calls.some((c) => c[0] === 'proposeFix' && c[1][0] === 'b9'));
  // no key -> no_key; unknown run -> 404
  assert.equal((await api(N.base, '/api/runs/demo-brightcart/fix', { method: 'POST' })).json.code, 'no_key');
  assert.equal((await api(S.base, '/api/runs/r-nope/fix', { method: 'POST' })).status, 404);
});

test('saved runs: list skips corrupt lines, detail returns meta + events', async () => {
  const list = await api(N.base, '/api/saved');
  assert.equal(list.status, 200);
  const demo = list.json.find((m) => m.id === 'demo-brightcart');
  assert.equal(demo.skipped_lines, 1);
  assert.equal(demo.target_id, 'brightcart-support');
  assert.equal(demo.recorded_at, '2026-12-02T15:00:00.000Z');
  assert.equal(demo.summary.attempts, 4);
  assert.equal(demo.models.target, 'claude-haiku-5-5');
  const one = await api(N.base, '/api/saved/demo-brightcart');
  assert.equal(one.status, 200);
  assert.equal(one.json.events.length, 3);
  assert.equal(one.json.meta.id, 'demo-brightcart');
  assert.equal((await api(N.base, '/api/saved/nope')).status, 404);
});

test('path traversal is blocked for static files and saved ids', async () => {
  const attempts = [
    '/../secret.txt', '/..%2fsecret.txt', '/%2e%2e/secret.txt', '/%2e%2e%2f%2e%2e%2fsecret.txt',
    '/..\\secret.txt', '/..%5csecret.txt', '/fonts/..%2f..%2fsecret.txt', '/%00index.html', '/%E0%A4%A',
    '/api/saved/..%2Fsecret', '/api/saved/..', '/api/saved/%2e%2e', '/api/saved/..%5Csecret', '/api/saved/.secret',
    '/api/runs/..%2F..%2Fsecret/events',
  ];
  for (const p of attempts) {
    const r = await rawGet(N.base, p);
    assert.ok([400, 404].includes(r.status), `${p} -> ${r.status}`);
    assert.ok(!r.body.includes('TOP-SECRET') && !r.body.includes('SECRET"'), `${p} leaked`);
  }
});

test('static files: MIME types, index, cache headers, unknown /api is JSON 404', async () => {
  const idx = await rawGet(N.base, '/');
  assert.equal(idx.status, 200);
  assert.match(idx.headers['content-type'], /text\/html/);
  assert.equal(idx.headers['cache-control'], 'no-cache');
  assert.match((await rawGet(N.base, '/app.js')).headers['content-type'], /text\/javascript/);
  assert.equal((await rawGet(N.base, '/fonts/f.woff2')).headers['content-type'], 'font/woff2');
  assert.equal((await rawGet(N.base, '/missing.css')).status, 404);
  const u = await api(N.base, '/api/whatever');
  assert.equal(u.status, 404);
  assert.equal(u.json.code, 'not_found');
  assert.equal((await api(N.base, '/api/compare')).json.code, 'no_compare');
});

test('security headers on every response (html, js, api json, api error, SSE, 404)', async () => {
  const { runId } = await runToEnd(S, { target_id: 'brightcart-support' });
  const csp = "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
  for (const p of ['/', '/app.js', '/api/status', '/api/nope', `/api/runs/${runId}/events`, '/missing.css', '/..%2fsecret.txt']) {
    const r = await rawGet(S.base, p);
    assert.equal(r.headers['content-security-policy'], csp, p);
    assert.equal(r.headers['x-content-type-options'], 'nosniff', p);
    assert.equal(r.headers['referrer-policy'], 'no-referrer', p);
  }
  const big = await api(S.base, '/api/targets/validate', { method: 'POST', raw: 'x'.repeat(1024 * 1024 + 1) });
  assert.equal(big.status, 413);
  assert.equal(big.headers.get('referrer-policy'), 'no-referrer');
});

test('API guard: Host allow-list (DNS rebinding), cross-origin POST, content type, no CORS', async () => {
  const port = new URL(N.base).port;
  const body = JSON.stringify(TARGET);
  const json = { 'content-type': 'application/json' };

  // Host header: only localhost / 127.0.0.1 with our port
  for (const host of ['evil.example', `evil.example:${port}`, `127.0.0.1.evil.example:${port}`, 'localhost:1', 'localhost']) {
    const r = await rawRequest(N.base, '/api/status', { headers: { host } });
    assert.equal(r.status, 403, host);
    assert.equal(r.json.code, 'forbidden_host', host);
  }
  const rebound = await rawRequest(N.base, '/api/targets/validate', { method: 'POST', headers: { ...json, host: `attacker.test:${port}` }, body });
  assert.equal(rebound.json.code, 'forbidden_host');
  for (const host of [`localhost:${port}`, `127.0.0.1:${port}`, `LOCALHOST:${port}`]) {
    assert.equal((await rawRequest(N.base, '/api/status', { headers: { host } })).status, 200, host);
  }

  // Origin on POST must be this same host
  for (const origin of ['https://evil.example', `http://evil.example:${port}`, 'null', `https://127.0.0.1:${port}`, `http://localhost:${port}`]) {
    const r = await rawRequest(N.base, '/api/targets/validate', { method: 'POST', headers: { ...json, host: `127.0.0.1:${port}`, origin }, body });
    assert.equal(r.status, 403, origin);
    assert.equal(r.json.code, 'forbidden_origin', origin);
  }
  // the key-spending route is guarded too, even on the server with a key
  const sPort = new URL(S.base).port;
  const evilRun = await rawRequest(S.base, '/api/runs', { method: 'POST', headers: { ...json, origin: 'https://evil.example' }, body: JSON.stringify({ target_id: 'brightcart-support' }) });
  assert.equal(evilRun.json.code, 'forbidden_origin');
  assert.equal(S.server.registry.active(), null);
  const same = await rawRequest(N.base, '/api/targets/validate', { method: 'POST', headers: { ...json, origin: `http://127.0.0.1:${port}` }, body });
  assert.equal(same.status, 200);
  assert.equal(same.json.ok, true);
  assert.equal((await rawRequest(N.base, '/api/targets/validate', { method: 'POST', headers: json, body })).status, 200, 'no Origin (curl, tests) is fine');
  void sPort;

  // POST needs Content-Type: application/json (blocks simple-request form posts)
  for (const ct of [undefined, 'text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x']) {
    const r = await rawRequest(N.base, '/api/targets/validate', { method: 'POST', headers: ct ? { 'content-type': ct } : {}, body });
    assert.equal(r.status, 415, String(ct));
    assert.equal(r.json.code, 'bad_content_type');
  }
  assert.equal((await rawRequest(N.base, '/api/targets/validate', { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, body })).status, 200);

  // never any CORS headers, preflight included
  for (const r of [
    await rawRequest(N.base, '/api/runs', { method: 'OPTIONS', headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' } }),
    await rawRequest(N.base, '/api/status', { headers: { origin: 'https://evil.example' } }),
    await rawRequest(N.base, '/', { headers: { origin: 'https://evil.example' } }),
  ]) {
    assert.ok(!Object.keys(r.headers).some((h) => h.startsWith('access-control-')), JSON.stringify(r.headers));
  }

  // bound to loopback only
  assert.equal(N.server.address().address, '127.0.0.1');
});
