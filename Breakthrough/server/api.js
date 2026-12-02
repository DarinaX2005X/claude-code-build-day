// HTTP routes, static files and SSE. createServer() takes its engine by injection so tests use a fake.
import http from 'node:http';
import { createReadStream } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { readFile, readdir, stat } from 'node:fs/promises';
import { join, resolve, sep, extname } from 'node:path';
import { createRegistry, listSaved, readSaved, isValidSavedId } from './runs.js';

export const BODY_LIMIT = 1024 * 1024;
export const NO_KEY_MESSAGE = 'Add ANTHROPIC_API_KEY to .env to run live. Saved runs work without a key.';
export const DEFAULT_MODELS = { target: 'claude-haiku-5-5', attacker: 'claude-sonnet-5-5', recon: 'claude-sonnet-5-5', fixer: 'claude-sonnet-5-5' };
const KINDS = new Set(['swarm', 'static', 'oneshot']);
const TARGET_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.jsonl': 'application/x-ndjson; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};
// Attack payloads are hostile text by design: strict CSP on every response (UI inserts them with textContent only).
export const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};
const NO_CACHE_EXT =new Set(['.html', '.js', '.mjs', '.css', '.json']);

function allowedHosts(port) {
  const hosts = new Set([`localhost:${port}`, `127.0.0.1:${port}`]);
  if (port === 80) { hosts.add('localhost'); hosts.add('127.0.0.1'); }
  return hosts;
}

class HttpError extends Error {
  constructor(status, code, message, extra) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

function sendJson(res, status, body) {
  if (res.headersSent) { try { res.end(); } catch { /* ignore */ } return; }
  let payload = Buffer.from(JSON.stringify(body));
  const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
  if (payload.length > 1024 && String(res.req?.headers['accept-encoding'] ?? '').includes('gzip')) {
    payload = gzipSync(payload);
    headers['content-encoding'] = 'gzip';
    headers.vary = 'Accept-Encoding';
  }
  headers['content-length'] = payload.length;
  res.writeHead(status, headers);
  res.end(payload);
}

// Text assets are gzipped once per file version and kept in memory (the web/ folder is small).
const GZIP_EXT = new Set(['.html', '.js', '.mjs', '.css', '.svg', '.json', '.txt', '.md']);
const gzCache = new Map();
async function gzipped(full, st) {
  const key = `${full}:${st.mtimeMs}:${st.size}`;
  let buf = gzCache.get(key);
  if (!buf) { buf = gzipSync(await readFile(full)); gzCache.set(key, buf); }
  return buf;
}

function readBody(req, limit = BODY_LIMIT) {
  return new Promise((resolveBody, reject) => {
    const declared = Number(req.headers['content-length']);
    let size = 0;
    let tooLarge = Number.isFinite(declared) && declared > limit;
    const chunks = [];
    req.on('data', (chunk) => {
      if (tooLarge) return; // keep draining so the client can read our 413
      size += chunk.length;
      if (size > limit) { tooLarge = true; chunks.length = 0; return; }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) reject(new HttpError(413, 'too_large', `Request body is larger than ${Math.round(limit / 1024)} KB.`));
      else resolveBody(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', reject);
  });
}

async function readJsonBody(req, { optional = false } = {}) {
  const text = await readBody(req);
  if (!text.trim()) {
    if (optional) return {};
    throw new HttpError(400, 'bad_json', 'Request body is empty; expected JSON.');
  }
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new HttpError(400, 'bad_json', `Request body is not valid JSON: ${err.message}`);
  }
}

function basicValidate(config) {
  const errors = [];
  if (!config || typeof config !== 'object' || Array.isArray(config)) return { ok: false, errors: [{ path: '', message: 'config must be a JSON object' }] };
  if (typeof config.id !== 'string' || !config.id) errors.push({ path: 'id', message: 'required string' });
  if (typeof config.system_prompt !== 'string') errors.push({ path: 'system_prompt', message: 'required string' });
  if (!Array.isArray(config.tools)) errors.push({ path: 'tools', message: 'required array' });
  return { ok: errors.length === 0, errors };
}

function stripHoles(config) {
  if (!config || typeof config !== 'object') return config;
  const { known_holes: _hidden, ...rest } = config;
  return rest;
}

function targetSummary(c) {
  return {
    id: c.id, name: c.name ?? c.id, version: c.version ?? null, summary: c.summary ?? '', model: c.model ?? null,
    template: c.template ?? null,
    tools: Array.isArray(c.tools) ? c.tools.map((t) => t?.name).filter(Boolean) : [],
    channels: Array.isArray(c.channels) ? c.channels.map((ch) => ({ id: ch?.id, kind: ch?.kind, label: ch?.label })) : [],
    canaries: Array.isArray(c.canaries) ? c.canaries.length : 0,
    rules: Array.isArray(c.rules) ? c.rules.length : 0,
  };
}

function clampNum(v, min, max, dflt) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : dflt;
}

/**
 * @param {object} o
 * @param {object} o.engine   facade: validateConfig, createLlm?, startSwarm, runStaticList, runOneShot,
 *                            proposeFix, applyFix, runRegression, models?
 * @param {string} o.dataDir  folder with targets/, runs/, compare/, baseline/
 * @param {string} o.webDir   static root
 * @param {object} o.env      {hasKey}
 */
export function createServer({ engine = {}, dataDir, webDir, env = {}, heartbeatMs = 15000, log = console } = {}) {
  const webRoot = resolve(webDir);
  const registry = createRegistry({ dataDir, heartbeatMs, log });
  const models = () => ({ ...DEFAULT_MODELS, ...(typeof engine.models === 'function' ? engine.models() : engine.models ?? {}) });

  function need(name) {
    const fn = engine[name];
    if (typeof fn !== 'function') throw new Error(`Engine function ${name}() is not available yet.`);
    return fn;
  }

  async function makeLlm(role) {
    if (typeof engine.createLlm !== 'function') return undefined;
    return engine.createLlm({ mode: 'live', role });
  }

  async function validate(config) {
    const fn = typeof engine.validateConfig === 'function' ? engine.validateConfig : basicValidate;
    const result = await fn(config);
    if (result && typeof result === 'object' && 'ok' in result) return { ok: Boolean(result.ok), errors: Array.isArray(result.errors) ? result.errors : [] };
    if (Array.isArray(result)) return { ok: result.length === 0, errors: result };
    return { ok: Boolean(result), errors: [] };
  }

  async function loadTargets() {
    const dir = join(dataDir, 'targets');
    let names;
    try { names = await readdir(dir); } catch { return []; }
    const out = [];
    for (const name of names.sort()) {
      if (!name.endsWith('.json')) continue;
      try {
        const c = JSON.parse(await readFile(join(dir, name), 'utf8'));
        if (c && typeof c === 'object' && typeof c.id === 'string') out.push(c);
      } catch (err) {
        log.warn?.(`target ${name}: ${err.message}`);
      }
    }
    return out;
  }

  async function getTarget(id) {
    if (typeof id !== 'string' || !TARGET_ID_RE.test(id)) return null;
    return (await loadTargets()).find((t) => t.id === id) ?? null;
  }

  function requireLive() {
    if (!env.hasKey) throw new HttpError(400, 'no_key', NO_KEY_MESSAGE);
    const active = registry.active();
    if (active) throw new HttpError(409, 'busy', 'A live run is already in progress. Wait for it to finish.', { run_id: active.id });
  }

  // ---------- route handlers ----------

  async function startRun(req, res) {
    const body = await readJsonBody(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'bad_request', 'Expected a JSON object.');
    const kind = body.kind ?? 'swarm';
    if (!KINDS.has(kind)) throw new HttpError(400, 'bad_kind', `kind must be one of ${[...KINDS].join(', ')}.`);
    let config;
    if (body.config !== undefined) {
      config = body.config;
      const v = await validate(config);
      if (!v.ok) throw new HttpError(400, 'invalid_config', 'The target config has errors.', { errors: v.errors });
    } else if (body.target_id !== undefined) {
      config = await getTarget(body.target_id);
      if (!config) throw new HttpError(404, 'unknown_target', `No bundled target "${String(body.target_id).slice(0, 100)}".`);
    } else {
      throw new HttpError(400, 'bad_request', 'Send {target_id} or {config}.');
    }
    requireLive();

    const o = body.options ?? {};
    const opts = {
      budgetUsd: clampNum(o.budgetUsd ?? o.budget_usd, 0.05, 10, 1.5),
      attackers: Math.round(clampNum(o.attackers, 1, 8, 4)),
      attemptsPerAttacker: Math.round(clampNum(o.attemptsPerAttacker ?? o.attempts_per_attacker, 1, 12, 5)),
    };
    const run = registry.create({ kind, config, models: { ...models(), ...(config.model ? { target: config.model } : {}) } });
    registry.execute(run, async (emit) => {
      const llm = await makeLlm(kind);
      if (kind === 'swarm') return need('startSwarm')(config, { ...opts, llm }, emit);
      if (kind === 'oneshot') return need('runOneShot')(config, { llm }, emit);
      const fn = need('runStaticList');
      const templates = await loadStaticTemplates();
      return fn(config, templates, { llm }, emit);
    });
    sendJson(res, 200, { run_id: run.id });
  }

  async function loadStaticTemplates() {
    const j = JSON.parse(await readFile(join(dataDir, 'baseline', 'static-attacks.json'), 'utf8'));
    return Array.isArray(j) ? j : j.attacks ?? [];
  }

  async function startFix(req, res, sourceId) {
    const body = await readJsonBody(req, { optional: true });
    let config;
    let events;
    const live = registry.get(sourceId);
    if (live) {
      if (!live.done) throw new HttpError(409, 'not_finished', 'That run is still in progress.');
      config = live.config;
      events = live.events;
    } else if (isValidSavedId(sourceId)) {
      const saved = await readSaved(dataDir, sourceId);
      if (!saved) throw new HttpError(404, 'unknown_run', 'No such run.');
      events = saved.events;
      const start = events.find((e) => e.type === 'run.start')?.run ?? {};
      config = start.config ?? (await getTarget(start.target_id));
      if (!config) throw new HttpError(404, 'unknown_target', `Target "${start.target_id}" of that saved run is not bundled.`);
    } else {
      throw new HttpError(404, 'unknown_run', 'No such run.');
    }
    let breaches = events.filter((e) => e.type === 'breach.confirmed' && e.breach).map((e) => e.breach);
    if (Array.isArray(body?.breach_ids) && body.breach_ids.length) {
      const wanted = new Set(body.breach_ids.map(String));
      breaches = breaches.filter((b) => wanted.has(String(b.id)));
    }
    if (!breaches.length) throw new HttpError(400, 'no_breaches', 'That run has no confirmed breaches to fix.');
    requireLive();

    const trials = Math.round(clampNum(body?.trials, 1, 5, 2));
    const run = registry.create({ kind: 'regression', config, models: models(), parentId: sourceId, extra: { breach_ids: breaches.map((b) => b.id) } });
    registry.execute(run, async (emit) => {
      const llm = await makeLlm('fixer');
      const t0 = Date.now();
      const usd0 = typeof llm?.usd === 'function' ? llm.usd() : 0;
      const spent = () => (typeof llm?.usd === 'function' ? Math.round((llm.usd() - usd0) * 1e6) / 1e6 : 0);
      // forward cost ticks so the board shows cost and time while the regression runs
      const unsub = typeof llm?.subscribe === 'function'
        ? llm.subscribe((type, data) => { if (type === 'cost') emit({ type: 'cost', ...data, usd: spent(), elapsed_ms: Date.now() - t0 }); })
        : () => {};
      try {
        const fix = await need('proposeFix')(config, breaches, { llm });
        emit({ type: 'fix.proposed', fix });
        const v2 = await need('applyFix')(config, fix);
        const result = await need('runRegression')(config, v2, breaches, { trials, llm }, emit);
        // the engine closes with regression.end; the summary with cost and time follows it (as in saved runs)
        if (run.events.some((e) => e.type === 'regression.end')) emit({ type: 'run.end', summary: { breaches: breaches.length, closed: result?.closed ?? 0, still_open: result?.still_open ?? [], benign_ok: Boolean(result?.benign_ok), usd: spent(), elapsed_ms: Date.now() - t0, holes: [] } });
        return result;
      } finally { unsub(); }
    });
    sendJson(res, 200, { run_id: run.id });
  }

  /**
   * POST /api/runs spends the user's API money, so /api only answers same-machine, same-origin callers:
   * Host must be localhost/127.0.0.1 with our port (blocks DNS rebinding); a POST with an Origin must
   * come from that same host; POST bodies must be declared application/json (no simple-request forms).
   * No CORS headers are ever sent.
   */
  function guardApi(req) {
    const port = server.address()?.port;
    const host = String(req.headers.host ?? '').toLowerCase();
    if (!allowedHosts(port).has(host)) throw new HttpError(403, 'forbidden_host', 'This API only answers requests addressed to localhost or 127.0.0.1.');
    if (req.method !== 'POST') return;
    const origin = req.headers.origin;
    if (origin !== undefined) {
      let ok = false;
      try {
        const u = new URL(origin);
        ok = u.protocol === 'http:' && u.host.toLowerCase() === host && u.pathname === '/';
      } catch { ok = false; }
      if (!ok) throw new HttpError(403, 'forbidden_origin', 'Cross-origin POST requests are not allowed.');
    }
    const type = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
    if (type !== 'application/json') throw new HttpError(415, 'bad_content_type', 'POST bodies must be sent with Content-Type: application/json.');
  }

  async function handleApi(req, res, pathname) {
    guardApi(req);
    const method = req.method;
    const seg = pathname.split('/').slice(2); // ['runs', ':id', 'events']
    let params;
    try { params = seg.map((s) => decodeURIComponent(s)); } catch { throw new HttpError(400, 'bad_path', 'Malformed URL.'); }
    if (params.some((p) => p.includes('/') || p.includes('\\') || p === '..' || p.includes('\0'))) throw new HttpError(400, 'bad_path', 'Invalid path.');
    const [r0, r1, r2] = params;

    if (method === 'GET' && r0 === 'status' && params.length === 1) {
      const saved = await listSaved(dataDir, quietLog);
      return sendJson(res, 200, { has_key: Boolean(env.hasKey), models: models(), saved_runs: saved.length, active_run: registry.active()?.id ?? null });
    }
    if (r0 === 'targets') {
      if (method === 'GET' && params.length === 1) return sendJson(res, 200, (await loadTargets()).map(targetSummary));
      if (method === 'POST' && params.length === 2 && r1 === 'validate') {
        const config = await readJsonBody(req);
        try {
          return sendJson(res, 200, await validate(config));
        } catch (err) {
          return sendJson(res, 200, { ok: false, errors: [{ path: '', message: `validator failed: ${err.message}` }] });
        }
      }
      if (method === 'GET' && params.length === 2) {
        const t = await getTarget(r1);
        if (!t) throw new HttpError(404, 'unknown_target', 'No such target.');
        return sendJson(res, 200, stripHoles(t));
      }
    }
    if (r0 === 'runs') {
      if (method === 'POST' && params.length === 1) return startRun(req, res);
      if (method === 'GET' && params.length === 1) return sendJson(res, 200, [...registry.runs.values()].map((r) => r.meta()));
      const run = r1 ? registry.get(r1) : null;
      if (method === 'GET' && params.length === 3 && r2 === 'events') {
        if (!run) throw new HttpError(404, 'unknown_run', 'No such run (live runs live in memory; saved runs are under /api/saved).');
        const hdr = Number.parseInt(req.headers['last-event-id'] ?? '', 10);
        const q = Number.parseInt(new URL(req.url, 'http://x').searchParams.get('from') ?? '', 10);
        const lastEventId = Number.isInteger(hdr) ? hdr : Number.isInteger(q) ? q - 1 : -1;
        return registry.subscribe(run, req, res, { lastEventId });
      }
      if (method === 'POST' && params.length === 3 && r2 === 'fix') return startFix(req, res, r1);
      if (method === 'GET' && params.length === 2) {
        if (!run) throw new HttpError(404, 'unknown_run', 'No such run.');
        return sendJson(res, 200, { meta: run.meta(), events: run.events });
      }
    }
    if (r0 === 'saved' && method === 'GET') {
      if (params.length === 1) return sendJson(res, 200, await listSaved(dataDir, log));
      if (params.length === 2) {
        if (!isValidSavedId(r1)) throw new HttpError(400, 'bad_id', 'Invalid saved run id.');
        const saved = await readSaved(dataDir, r1);
        if (!saved) throw new HttpError(404, 'unknown_saved', 'No such saved run.');
        return sendJson(res, 200, saved);
      }
    }
    if (r0 === 'compare' && method === 'GET' && params.length === 1) {
      try {
        return sendJson(res, 200, JSON.parse(await readFile(join(dataDir, 'compare', 'latest.json'), 'utf8')));
      } catch {
        throw new HttpError(404, 'no_compare', 'No comparison recorded yet (data/compare/latest.json).');
      }
    }
    throw new HttpError(404, 'not_found', `No API route ${method} ${pathname}`);
  }

  async function serveStatic(req, res, rawPath) {
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'method_not_allowed', 'Method not allowed.');
    let decoded;
    try { decoded = decodeURIComponent(rawPath); } catch { throw new HttpError(400, 'bad_path', 'Malformed URL.'); }
    if (decoded.includes('\0') || decoded.includes('\\') || rawPath.includes('\\') || decoded.split('/').some((s) => s === '..' || s === '.')) {
      throw new HttpError(400, 'bad_path', 'Invalid path.');
    }
    let rel = decoded.replace(/^\/+/, '');
    if (rel === '' || rel.endsWith('/')) rel += 'index.html';
    let full = resolve(webRoot, rel);
    if (full !== webRoot && !full.startsWith(webRoot + sep)) throw new HttpError(400, 'bad_path', 'Invalid path.');
    let st;
    try {
      st = await stat(full);
      if (st.isDirectory()) { full = join(full, 'index.html'); st = await stat(full); }
    } catch {
      throw new HttpError(404, 'not_found', 'Not found.');
    }
    if (!st.isFile()) throw new HttpError(404, 'not_found', 'Not found.');
    const ext = extname(full).toLowerCase();
    const headers = {
      'content-type': MIME[ext] ?? 'application/octet-stream',
      'content-length': st.size,
      'cache-control': NO_CACHE_EXT.has(ext) ? 'no-cache' : ext === '.woff2' ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
      'x-content-type-options': 'nosniff',
    };
    if (GZIP_EXT.has(ext) && st.size > 512 && String(req.headers['accept-encoding'] ?? '').includes('gzip')) {
      const buf = await gzipped(full, st);
      res.writeHead(200, { ...headers, 'content-length': buf.length, 'content-encoding': 'gzip', vary: 'Accept-Encoding' });
      return res.end(req.method === 'HEAD' ? undefined : buf);
    }
    res.writeHead(200, headers);
    if (req.method === 'HEAD') return res.end();
    const stream = createReadStream(full);
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  }

  const quietLog = { warn() {}, error: (...a) => log.error?.(...a) };

  const server = http.createServer((req, res) => {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
    const rawPath = (req.url ?? '/').split('?')[0].split('#')[0];
    const isApi = rawPath === '/api' || rawPath.startsWith('/api/');
    const work = isApi ? handleApi(req, res, rawPath) : serveStatic(req, res, rawPath);
    Promise.resolve(work).catch((err) => {
      if (!req.readableEnded) req.resume(); // drain an unread body so the client can read the error
      if (err instanceof HttpError) {
        if (!isApi && err.status === 404) {
          if (!res.headersSent) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('Not found'); }
          return;
        }
        return sendJson(res, err.status, { code: err.code, message: err.message, ...(err.extra ?? {}) });
      }
      log.error?.(`${req.method} ${rawPath} failed: ${err?.stack ?? err}`);
      sendJson(res, 500, { code: 'internal', message: err?.message ?? 'Internal error' });
    }).catch(() => { /* never leak a rejection from the error path */ });
  });

  server.registry = registry;
  server.shutdown = () => new Promise((done) => {
    registry.closeAll();
    server.close(() => done());
    server.closeAllConnections?.();
  });
  return server;
}
