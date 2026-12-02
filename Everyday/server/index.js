// HTTP server (node:http only): static web/ + JSON API (see .vibemachina/PLAN.md "API").
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { env } from '../agent/claude.js';
import { runPipeline, loadCore } from '../agent/pipeline.js';
import { createStore, newId } from './store.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..');
const WEB = path.join(ROOT, 'web');
export const MAX_UPLOAD = 8 * 1024 * 1024;
const MAX_JSON = 256 * 1024;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.map': 'application/json',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.pdf': 'application/pdf',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '.xls': 'application/vnd.ms-excel',
  '.xlsm': 'application/vnd.ms-excel.sheet.macroEnabled.12', '.ods': 'application/vnd.oasis.opendocument.spreadsheet', '.csv': 'text/csv; charset=utf-8',
};
const SHEET_EXT = new Set(['.xlsx', '.xls', '.xlsm', '.ods', '.csv']);

class HttpError extends Error {
  constructor(status, message, extra = {}) { super(message); this.status = status; this.extra = extra; }
}

// ---------- helpers ----------
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type, x-file-name',
  'access-control-max-age': '600',
};
// Security headers on every response. Static files get a strict CSP (no inline or third-party script).
const SECURITY = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY' };
export const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; media-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
// CORS only for the read-only spec and the calculation API meant for other programs.
export function isPublicApi(method, pathname) {
  const p = pathname.replace(/\/+$/, '');
  if (method === 'GET' && /^\/api\/tools\/[^/]+$/.test(p)) return true;
  if (method === 'POST' && /^\/api\/tools\/[^/]+\/calculate$/.test(p)) return true;
  return false;
}
const LOCAL_NAMES = ['localhost', '127.0.0.1', '[::1]'];
function extraHosts() { return String(env('ALLOWED_HOSTS', '')).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean); }
export function allowedHost(host, port) {
  if (!host) return false;
  if (extraHosts().includes(host)) return true;
  return LOCAL_NAMES.some((n) => host === `${n}:${port}` || (Number(port) === 80 && host === n));
}
function sameOrigin(origin, host) {
  try {
    const o = new URL(origin);
    return (o.protocol === 'http:' || o.protocol === 'https:') && o.host.toLowerCase() === host;
  } catch { return false; }
}
// What a program sees at GET /api: the routes, so that a script or an agent can find its way without the pages.
const API_INDEX = {
  name: 'Tieout',
  about: 'Turns a spreadsheet into a program proved to match the sheet, a form for the team and this API.',
  docs: '/llms.txt',
  endpoints: [
    { method: 'GET', path: '/api/health', returns: 'server mode and whether an API key is set' },
    { method: 'GET', path: '/api/examples', returns: 'saved example runs that open without a key' },
    { method: 'POST', path: '/api/examples/:slug/open', body: '{}', returns: 'toolId of the opened example' },
    { method: 'GET', path: '/api/tools', returns: 'all tools' },
    { method: 'GET', path: '/api/tools/:id', returns: 'the tool with its inputs and results (names, cells, units, ranges)', cors: true },
    { method: 'POST', path: '/api/tools/:id/calculate', body: '{"inputs": {"<name>": <number>}}', returns: 'outputs, version, calcId, proof status', cors: true },
    { method: 'GET', path: '/api/tools/:id/calculations', returns: 'saved calculations, newest first' },
    { method: 'GET', path: '/api/tools/:id/versions', returns: 'versions of the sheet' },
    { method: 'GET', path: '/api/tools/:id/versions/:n', returns: 'the full run: program, proof, errors found in the sheet' },
    { method: 'GET', path: '/api/tools/:id/versions/:n/source', returns: 'the uploaded workbook' },
    { method: 'POST', path: '/api/tools', headers: 'x-file-name', body: 'the workbook bytes', returns: 'toolId and jobId' },
    { method: 'GET', path: '/api/jobs/:id', returns: 'progress of an upload' },
  ],
};
function sendJson(res, status, body) {
  if (res.headersSent) return;
  const data = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...SECURITY, ...(res.corsAllowed ? CORS : {}) });
  res.end(data);
}
function sendError(res, err) {
  const status = err.status || 500;
  if (status >= 500) console.error('[server]', err);
  sendJson(res, status, { error: status >= 500 ? 'Something went wrong on the server.' : err.message, ...(err.extra || {}) });
}

function readBody(req, limit, tooBigMessage) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length']);
    if (Number.isFinite(declared) && declared > limit) {
      req.resume();
      return reject(new HttpError(413, tooBigMessage));
    }
    const chunks = []; let size = 0; let failed = false;
    req.on('data', (c) => {
      if (failed) return;
      size += c.length;
      if (size > limit) { failed = true; req.resume(); reject(new HttpError(413, tooBigMessage)); return; }
      chunks.push(c);
    });
    req.on('end', () => { if (!failed) resolve(Buffer.concat(chunks)); });
    req.on('error', (e) => { if (!failed) { failed = true; reject(new HttpError(400, `Upload interrupted: ${e.message}`)); } });
  });
}
async function readJsonBody(req) {
  requireJson(req);
  const buf = await readBody(req, MAX_JSON, 'Request body is too large (max 256 KB).');
  if (!buf.length) return {};
  try {
    const v = JSON.parse(buf.toString('utf8'));
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('not an object');
    return v;
  } catch { throw new HttpError(400, 'Request body must be a JSON object.'); }
}

function requireJson(req) {
  const ct = String(req.headers['content-type'] || '').toLowerCase();
  if (!ct.startsWith('application/json')) throw new HttpError(415, 'Send this request with content-type: application/json.');
}
/** Uploads must carry x-file-name: a custom header forces a CORS preflight, so other sites cannot trigger paid runs. */
function requireFileName(req) {
  const name = fileNameFrom(req);
  if (!name) { req.resume(); throw new HttpError(400, 'Missing file name: send it in the x-file-name header (e.g. quote.xlsx).'); }
  return name;
}
function fileNameFrom(req) {
  let name = req.headers['x-file-name'];
  if (Array.isArray(name)) name = name[0];
  if (!name) return '';
  try { name = decodeURIComponent(name); } catch { /* keep raw */ }
  return path.basename(String(name)).slice(0, 200);
}

/** Cheap checks before a job starts: empty, too big (done in readBody), not a spreadsheet. */
export function checkUpload(buffer, fileName) {
  if (!buffer || !buffer.length) throw new HttpError(400, 'The file is empty. Choose the spreadsheet file and upload again.');
  if (!fileName) throw new HttpError(400, 'Missing file name: send it in the x-file-name header (e.g. quote.xlsx).');
  const ext = path.extname(fileName).toLowerCase();
  if (!SHEET_EXT.has(ext)) throw new HttpError(415, `"${fileName}" is not a spreadsheet. Upload an .xlsx, .xls, .xlsm, .ods or .csv file.`);
  const zip = buffer[0] === 0x50 && buffer[1] === 0x4b;
  const cfb = buffer[0] === 0xd0 && buffer[1] === 0xcf && buffer[2] === 0x11 && buffer[3] === 0xe0;
  if (ext === '.csv') {
    const head = buffer.subarray(0, 4096);
    let bad = 0; for (const b of head) if (b === 0 || (b < 9)) bad++;
    if (bad > 0 || zip || cfb) throw new HttpError(415, `"${fileName}" does not look like a CSV text file.`);
  } else if (!zip && !cfb) {
    // xlsx/xlsm/ods are zip; xls is CFB (some .xls are really HTML/XML: let the parser try those)
    const head = buffer.subarray(0, 512).toString('utf8').trimStart().toLowerCase();
    if (!(ext === '.xls' && (head.startsWith('<') || head.includes('<html') || head.includes('<?xml')))) {
      throw new HttpError(415, `"${fileName}" is not a valid ${ext.slice(1)} file (it may be damaged or renamed). Open it in Excel, save as .xlsx and upload again.`);
    }
  }
}

// ---------- input validation for calculate ----------
export function validateInputs(spec, given = {}, { allowOutOfRange = false } = {}) {
  const errors = {}; const warnings = {}; const values = {}; const defaulted = [];
  if (given === null || typeof given !== 'object' || Array.isArray(given)) return { errors: { inputs: 'inputs must be an object of { name: value }' }, values, warnings, defaulted };
  const byName = new Map(spec.inputs.map((i) => [i.name, i]));
  for (const k of Object.keys(given)) if (!byName.has(k)) errors[k] = `Unknown input "${k}". Expected one of: ${[...byName.keys()].join(', ')}.`;
  for (const inp of spec.inputs) {
    const label = inp.label || inp.name;
    let v = given[inp.name];
    if (v === undefined || v === null || v === '') { values[inp.name] = inp.value; defaulted.push(inp.name); continue; }
    if (['number', 'integer', 'percent'].includes(inp.kind)) {
      if (typeof v === 'string') {
        const s = v.trim().replace(/\s/g, '').replace(/,(?=\d{3}\b)/g, '');
        let n = Number(s.endsWith('%') ? s.slice(0, -1) : s.replace(',', '.'));
        if (s.endsWith('%') && Number.isFinite(n)) n /= 100;
        if (!Number.isFinite(n)) { errors[inp.name] = `${label} must be a number.`; continue; }
        v = n;
      }
      if (typeof v !== 'number' || !Number.isFinite(v)) { errors[inp.name] = `${label} must be a number.`; continue; }
      if (inp.kind === 'integer' && !Number.isInteger(v)) { errors[inp.name] = `${label} must be a whole number.`; continue; }
      const lo = inp.min; const hi = inp.max;
      const fmt = (x) => (inp.kind === 'percent' ? `${+(x * 100).toFixed(4)}%` : x.toLocaleString('en-US'));
      if ((typeof lo === 'number' && v < lo) || (typeof hi === 'number' && v > hi)) {
        const msg = `${label} must be between ${fmt(lo)} and ${fmt(hi)} (the range the program was proven on).`;
        if (allowOutOfRange) warnings[inp.name] = msg; else { errors[inp.name] = msg; continue; }
      }
      values[inp.name] = v;
    } else if (inp.kind === 'choice') {
      const opts = (inp.options || []).map(String);
      const s = typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : String(v);
      if (opts.length && !opts.includes(s)) { errors[inp.name] = `${label} must be one of: ${opts.join(', ')}.`; continue; }
      if (typeof inp.value === 'number') values[inp.name] = Number(s);
      else if (typeof inp.value === 'boolean') values[inp.name] = s === 'TRUE';
      else values[inp.name] = s;
    } else {
      if (typeof v !== 'string' && typeof v !== 'number') { errors[inp.name] = `${label} must be text.`; continue; }
      values[inp.name] = String(v).slice(0, 1000);
    }
  }
  return { errors, warnings, values, defaulted };
}

// ---------- app ----------
export function createApp({ store = createStore(), pipeline = runPipeline, core: coreOverride } = {}) {
  const jobs = new Map();
  const reserved = new Map(); // toolId → highest version handed out
  const compiled = new Map(); // `${toolId}@${version}` → calculate fn
  const getCore = async () => coreOverride || loadCore();

  function startJob({ toolId, buffer, fileName, previous }) {
    let previousBuffer = null; let previousFileName = null;
    if (previous) {
      const p = store.sourcePath(toolId, previous.version);
      if (p) { try { previousBuffer = fs.readFileSync(p); previousFileName = previous.workbookMeta?.fileName || path.basename(p); } catch { /* diff is optional */ } }
    }
    // reserve the version number so two uploads in a row never collide
    const version = Math.max(store.nextVersion(toolId), (reserved.get(toolId) || 0) + 1);
    reserved.set(toolId, version);
    store.saveSource(toolId, version, fileName, buffer);
    const job = { id: newId('j'), status: 'running', stage: 'queued', progress: 0, message: 'Starting', toolId, version, startedAt: Date.now() };
    jobs.set(job.id, job);
    Promise.resolve()
      .then(() => pipeline({ buffer, fileName, toolId, version, previous, previousBuffer, previousFileName }, (p) => {
        job.stage = p.stage; job.progress = Math.max(job.progress, Math.min(1, p.progress ?? job.progress)); job.message = p.message || job.message;
        if (p.round !== undefined) job.round = p.round;
      }))
      .then((run) => {
        run.toolId = toolId; run.version = version;
        store.saveRun(run);
        Object.assign(job, { status: 'done', stage: 'done', progress: 1, message: run.statusLine, runStatus: run.status, finishedAt: Date.now() });
      })
      .catch((err) => {
        console.error(`[job ${job.id}] ${err.stage || ''} ${err.message}`);
        Object.assign(job, {
          status: 'error', finishedAt: Date.now(),
          message: err.userMessage || 'Something went wrong.',
          error: { userMessage: err.userMessage || 'Something went wrong while processing this sheet.', retryHint: err.retryHint || 'Try again.', stage: err.stage || job.stage, code: err.code || 'internal' },
        });
        store.markFailed(toolId, job.error);
      });
    // forget old jobs
    if (jobs.size > 500) { const first = jobs.keys().next().value; jobs.delete(first); }
    return job;
  }

  async function calculateFor(toolId, body) {
    const tool = store.getTool(toolId);
    if (!tool) throw new HttpError(404, 'No such tool.');
    let run;
    if (body.version !== undefined && body.version !== null) {
      run = store.getRun(toolId, body.version);
      if (!run) throw new HttpError(404, `Version ${body.version} does not exist.`);
    } else run = store.latestRun(toolId, { withProgram: true });
    if (!run || !run.program) throw new HttpError(409, 'This tool has no working program yet.');
    // Input names sent at the top level would otherwise be ignored silently and the sheet's values used.
    const stray = Object.keys(body).filter((k) => !['inputs', 'version', 'allowOutOfRange'].includes(k));
    if (stray.length) throw new HttpError(400, `Unknown field ${stray.map((k) => `"${k}"`).join(', ')}. Send the values inside "inputs", for example {"inputs":{"${stray[0]}":1}}.`);
    if (body.inputs !== undefined && body.inputs !== null && (typeof body.inputs !== 'object' || Array.isArray(body.inputs))) throw new HttpError(400, '"inputs" must be an object of input names and numbers.');
    const { errors, warnings, values, defaulted } = validateInputs(run.spec, body.inputs || {}, { allowOutOfRange: !!body.allowOutOfRange });
    if (Object.keys(errors).length) throw new HttpError(400, 'Some inputs are not valid.', { fields: errors });
    const key = `${toolId}@${run.version}`;
    let fn = compiled.get(key);
    if (!fn) {
      const core = await getCore();
      let c;
      try { c = await core.compileProgram(run.program); } catch (err) { throw new HttpError(409, `This version's program does not run: ${err.userMessage || err.message}`); }
      fn = typeof c === 'function' ? c : typeof c?.run === 'function' ? (i) => c.run(i) : c?.calculate;
      if (typeof fn !== 'function') throw new HttpError(500, 'Program could not be compiled.');
      compiled.set(key, fn);
    }
    let outputs;
    try {
      try { outputs = await fn(values); } catch (err) {
        if (!/timeout/i.test(err.message)) throw err;
        outputs = await fn(values); // the sandbox has a tiny per-call limit; one retry absorbs a GC pause
      }
    } catch (err) {
      const what = err.isExcelError ? `the sheet gives ${err.message} for these inputs` : err.message;
      throw new HttpError(422, `The calculation failed: ${what}.`);
    }
    const clean = {};
    for (const o of run.spec.outputs) clean[o.name] = outputs?.[o.name] ?? null;
    // The same inputs on the same version as the last saved calculation (opening the form again,
    // a repeated request) reuse that record instead of filling the log with copies.
    const last = store.listCalculations(toolId, { limit: 1 })[0];
    const same = last && last.version === run.version && JSON.stringify(last.inputs) === JSON.stringify(values);
    const calc = same ? last : { id: newId('c'), at: new Date().toISOString(), version: run.version, inputs: values, outputs: clean };
    if (!same) store.logCalculation(toolId, calc);
    const resp = { outputs: clean, version: run.version, calcId: calc.id, status: run.status, statusLine: run.statusLine };
    if (run.status !== 'proved') resp.warning = `This version is not fully proved: ${run.statusLine}`;
    if (Object.keys(warnings).length) resp.warnings = warnings;
    if (defaulted.length) resp.defaulted = defaulted;
    return resp;
  }

  async function handleApi(req, res, url) {
    const parts = url.pathname.split('/').filter(Boolean).slice(1); // drop "api"
    const m = req.method;
    if (parts.length === 0 && (m === 'GET' || m === 'HEAD')) return sendJson(res, 200, API_INDEX);
    if (parts[0] === 'health' && m === 'GET') {
      return sendJson(res, 200, { ok: true, mode: env('CLAUDE_MODE', 'live'), hasKey: !!env('ANTHROPIC_API_KEY', '') });
    }
    if (parts[0] === 'tools') {
      if (parts.length === 1 && m === 'POST') {
        const fileName = requireFileName(req);
        const buffer = await readBody(req, MAX_UPLOAD, 'This file is larger than 8 MB. Upload the sheet without archived data or pictures.');
        checkUpload(buffer, fileName);
        const tool = store.createTool({ fileName });
        const job = startJob({ toolId: tool.id, buffer, fileName });
        return sendJson(res, 202, { toolId: tool.id, jobId: job.id, version: job.version });
      }
      if (parts.length === 1 && m === 'GET') return sendJson(res, 200, { tools: store.listTools().map(({ id, name, fileName, source, createdAt, updatedAt, latestVersion, latestProvedVersion, status, pending, failed }) => ({ id, name, fileName, source, createdAt, updatedAt, latestVersion, latestProvedVersion, status, pending: !!pending, failed: !!failed })) });
      if (parts.length === 1) throw new HttpError(405, 'Use GET (list tools) or POST (upload a sheet) on /api/tools.');
      const id = parts[1];
      const tool = store.getTool(id);
      if (!tool) throw new HttpError(404, 'No such tool.');
      if (parts.length === 2 && m === 'GET') {
        const latest = store.latestRun(id);
        return sendJson(res, 200, { ...tool, spec: latest?.spec || null });
      }
      if (parts[2] === 'versions' && parts.length === 3 && m === 'POST') {
        const fileName = requireFileName(req);
        const buffer = await readBody(req, MAX_UPLOAD, 'This file is larger than 8 MB. Upload the sheet without archived data or pictures.');
        checkUpload(buffer, fileName);
        const previous = store.latestRun(id, { withProgram: true });
        const job = startJob({ toolId: id, buffer, fileName, previous });
        return sendJson(res, 202, { toolId: id, jobId: job.id, version: job.version });
      }
      if (parts[2] === 'versions' && parts.length === 3 && m === 'GET') return sendJson(res, 200, { versions: tool.versions || [] });
      if (parts[2] === 'versions' && parts.length === 4 && m === 'GET') {
        const run = store.getRun(id, parts[3]);
        if (!run) throw new HttpError(404, `Version ${parts[3]} does not exist.`);
        return sendJson(res, 200, run);
      }
      if (parts[2] === 'versions' && parts[4] === 'source' && m === 'GET') {
        const file = store.sourcePath(id, Number(parts[3]));
        if (!file) throw new HttpError(404, 'Source file not found.');
        const safeName = encodeURIComponent(tool.fileName || path.basename(file));
        res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename="source${path.extname(file)}"; filename*=UTF-8''${safeName}`, ...SECURITY });
        return fs.createReadStream(file).pipe(res);
      }
      if (parts[2] === 'calculate' && m === 'POST') {
        const body = await readJsonBody(req);
        return sendJson(res, 200, await calculateFor(id, body));
      }
      if (parts[2] === 'calculations' && m === 'GET') {
        const limit = Math.min(1000, Math.max(1, Number(url.searchParams.get('limit')) || 200));
        return sendJson(res, 200, { calculations: store.listCalculations(id, { limit }) });
      }
    }
    if (parts[0] === 'jobs' && parts.length === 2 && m === 'GET') {
      const job = jobs.get(parts[1]);
      if (!job) throw new HttpError(404, 'No such job (the server may have restarted). Upload the sheet again.');
      const { id, status, stage, progress, message, toolId, version, error, runStatus, round } = job;
      return sendJson(res, 200, { id, status, stage, progress, message, toolId, version, error, runStatus, round, elapsedMs: (job.finishedAt || Date.now()) - job.startedAt });
    }
    if (parts[0] === 'examples') {
      if (parts.length === 1 && m === 'GET') return sendJson(res, 200, { examples: store.listExamples() });
      if (parts.length === 3 && parts[2] === 'open' && m === 'POST') {
        requireJson(req);
        const tool = store.openExample(parts[1]);
        if (!tool) throw new HttpError(404, 'No such example.');
        return sendJson(res, 200, { toolId: tool.id, version: tool.latestVersion, source: 'saved' });
      }
    }
    throw new HttpError(404, `No API route ${m} ${url.pathname}`);
  }

  function serveStatic(req, res, url) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'Method not allowed' });
    let rel;
    try { rel = decodeURIComponent(url.pathname); } catch { return sendJson(res, 400, { error: 'Bad path' }); }
    if (rel === '/favicon.ico') rel = '/assets/favicon.svg';
    const appRoute = rel === '/' || /^\/(t|tool)\/[^/]+\/?$/.test(rel) || /^\/(t|tool)\/[^/]+\/.+$/.test(rel) && !path.extname(rel);
    let file = appRoute ? path.join(WEB, 'index.html') : path.join(WEB, path.normalize(rel));
    if (!file.startsWith(WEB)) return sendJson(res, 403, { error: 'Forbidden' });
    try { if (fs.statSync(file).isDirectory()) file = path.join(file, 'index.html'); } catch { /* handled below */ }
    if (!fs.existsSync(file) && appRoute) file = path.join(WEB, 'dev.html');
    // Unknown page paths (no file extension) get the app, which shows its own not-found screen,
    // with a real 404 status so that links checkers and crawlers see the page does not exist.
    let status = 200;
    if (!fs.existsSync(file) && !path.extname(rel)) { file = path.join(WEB, 'index.html'); status = 404; }
    const idm = /^\/(?:t|tool)\/([^/]+)/.exec(rel);
    if (appRoute && idm && idm[1] !== 'new' && !store.getTool(idm[1])
      && !(idm[1].startsWith('saved-') && fs.existsSync(path.join(store.savedDir, idm[1].slice(6))))) status = 404;
    if (!fs.existsSync(file)) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8', ...SECURITY });
      return res.end('Not found');
    }
    const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    res.writeHead(status, { 'content-type': type, 'cache-control': type.startsWith('text/html') ? 'no-cache' : 'public, max-age=300', 'content-security-policy': CSP, ...SECURITY });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).on('error', () => res.end()).pipe(res);
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      // DNS-rebinding guard: only answer to our own host names.
      const port = server.address()?.port;
      const host = String(req.headers.host || '').toLowerCase();
      if (!allowedHost(host, port)) return sendJson(res, 403, { error: 'Unknown host. Open the app at http://localhost.' });
      if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
        const pub = isPublicApi(req.method === 'OPTIONS' ? String(req.headers['access-control-request-method'] || '').toUpperCase() : req.method, url.pathname);
        const origin = req.headers.origin;
        if (pub) res.corsAllowed = true;
        if (origin && !pub && !sameOrigin(origin, host)) {
          return sendJson(res, 403, { error: 'This endpoint can only be used from the app itself. Other programs can call GET /api/tools/:id and POST /api/tools/:id/calculate.' });
        }
        if (req.method === 'OPTIONS') {
          res.writeHead(204, pub ? { ...SECURITY, ...CORS } : SECURITY);
          return res.end();
        }
        return await handleApi(req, res, url);
      }
      return serveStatic(req, res, url);
    } catch (err) {
      if (!(err instanceof HttpError)) console.error('[server]', err);
      sendError(res, err instanceof HttpError ? err : Object.assign(err, { status: 500 }));
    }
  });
  server.requestTimeout = 120000;
  return { server, jobs, store };
}

export function start(port = Number(env('PORT', 5178)), host = env('HOST', '127.0.0.1')) {
  const { server } = createApp();
  server.on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? `Port ${port} is busy: stop the other server or set PORT in .env.` : e);
    process.exitCode = 1;
  });
  // "localhost" resolves to ::1 first on many systems; a client that tries it (curl, scripts) would wait about
  // 0.2 s per request before falling back to 127.0.0.1. Answer on the IPv6 loopback too. No IPv6: nothing changes.
  if (host === '127.0.0.1') {
    const v6 = http.createServer((req, res) => server.emit('request', req, res));
    v6.on('error', () => {});
    server.on('listening', () => v6.listen(port, '::1'));
    server.on('close', () => v6.close());
  }
  server.listen(port, host, () => console.log(`Everyday: http://localhost:${port}  (listening on ${host}, CLAUDE_MODE=${env('CLAUDE_MODE', 'live')})`));
  return server;
}

process.on('unhandledRejection', (e) => console.error('[unhandledRejection]', e));
process.on('uncaughtException', (e) => console.error('[uncaughtException]', e));

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) start();
