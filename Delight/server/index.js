// Thaw server: static pages, saved articles, and live builds streamed as server-sent events.
import http from 'node:http';
import fs from 'node:fs/promises';
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { runPipeline, slugify } from './pipeline/run.js';
import { hasKey, ModelError, MODELS, PRICES } from './pipeline/claude.js';
import { InputError, MAX_BYTES } from './pipeline/pdf.js';
import { parseArxiv, fetchArxivPdf } from './arxiv.js';
import { articlePage, landingPage, robotsTxt, sitemapXml, llmsTxt } from './pages.js';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const WEB = path.join(ROOT, 'web');
const RUNS = path.join(ROOT, 'data', 'runs');
const ARTICLES = path.join(ROOT, 'data', 'articles');
const PORT = Number(process.env.PORT) || 5317;
const HOST = process.env.HOST || '127.0.0.1';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon', '.pdf': 'application/pdf', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp4': 'video/mp4' };
// The simulation sandbox (web/sandbox.html) is loaded as <iframe sandbox="allow-scripts" srcdoc>,
// which inherits this policy, so its one inline script is allowed by hash and nothing else inline is.
// The sandbox adds its own stricter meta policy (connect-src 'none') on top.
function sandboxHash() {
  try {
    const html = readFileSync(path.join(WEB, 'sandbox.html'), 'utf8');
    const m = html.match(/<script>([\s\S]*?)<\/script>/);
    return m ? ` 'sha256-${crypto.createHash('sha256').update(m[1].replace(/\r\n?/g, '\n'), 'utf8').digest('base64')}'` : '';
  } catch { return ''; }
}
const csp = () => `default-src 'self'; script-src 'self'${sandboxHash()}; worker-src 'self' blob:; frame-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`;

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,80}$/;
const jobs = new Map();
const MAX_ACTIVE = 2;

function send(res, status, body, headers = {}) {
  const isObj = typeof body === 'object' && !Buffer.isBuffer(body);
  res.writeHead(status, { 'Content-Type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(isObj ? JSON.stringify(body) : body);
}
const fail = (res, status, code, message) => send(res, status, { error: { code, message } });

const COMPRESSIBLE = /^(text\/|application\/(javascript|json)|image\/svg)/;
const gzCache = new Map();

async function serveFile(res, file, { cache = false, status = 200 } = {}) {
  try {
    const st = await fs.stat(file);
    if (!st.isFile()) throw new Error('not file');
    const type = TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
    const head = { 'Content-Type': type, 'Cache-Control': cache ? 'public, max-age=3600' : 'no-cache', 'Content-Security-Policy': csp(), 'X-Content-Type-Options': 'nosniff', Vary: 'Accept-Encoding' };
    // a repeat request for an unchanged file gets 304 and no body
    if (status === 200) {
      head.ETag = `W/"${st.size.toString(36)}-${Math.round(st.mtimeMs).toString(36)}"`;
      if (res.req?.headers['if-none-match'] === head.ETag) { res.writeHead(304, head); res.end(); return true; }
    }
    // text assets go gzipped when the browser accepts it (about 70% smaller); compressed once per file version
    if (COMPRESSIBLE.test(type) && st.size > 1024 && /\bgzip\b/.test(res.req?.headers['accept-encoding'] || '')) {
      const key = `${file}:${st.mtimeMs}:${st.size}`;
      let gz = gzCache.get(key);
      if (!gz) { gz = zlib.gzipSync(await fs.readFile(file), { level: 6 }); gzCache.set(key, gz); }
      res.writeHead(status, { ...head, 'Content-Encoding': 'gzip', 'Content-Length': gz.length });
      res.end(gz);
      return true;
    }
    res.writeHead(status, { ...head, 'Content-Length': st.size });
    createReadStream(file).pipe(res);
    return true;
  } catch {
    return false;
  }
}

// Generated text: article pages, robots.txt, the sitemap and llms.txt.
function sendText(res, status, type, body, headers = {}) {
  const head = { 'Content-Type': type, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', Vary: 'Accept-Encoding', ...headers };
  let buf = Buffer.from(body, 'utf8');
  if (buf.length > 1024 && /\bgzip\b/.test(res.req?.headers['accept-encoding'] || '')) { buf = zlib.gzipSync(buf, { level: 6 }); head['Content-Encoding'] = 'gzip'; }
  res.writeHead(status, { ...head, 'Content-Length': buf.length });
  res.end(buf);
}

function inside(base, rel) {
  const full = path.resolve(base, '.' + path.sep + rel);
  return full.startsWith(base + path.sep) ? full : null;
}

async function notFoundPage(res) {
  const file = path.join(WEB, '404.html');
  if (existsSync(file)) {
    const html = await fs.readFile(file);
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': csp() });
    return res.end(html);
  }
  send(res, 404, 'Not found');
}

// Saved runs (committed examples) and the person's own articles.
function articleDir(slug) {
  if (!SLUG_RE.test(slug)) return null;
  const own = path.join(ARTICLES, slug);
  if (existsSync(path.join(own, 'article.json'))) return { dir: own, saved: false };
  const run = path.join(RUNS, slug);
  if (existsSync(path.join(run, 'article.json'))) return { dir: run, saved: true };
  return null;
}

async function loadArticle(slug) {
  const found = articleDir(slug);
  if (!found) return null;
  const a = JSON.parse(await fs.readFile(path.join(found.dir, 'article.json'), 'utf8'));
  a.saved = found.saved;
  a.editable = !found.saved;
  return a;
}

// The list is rebuilt only when a saved run changes on disk: a burst of requests costs one stat per run.
let examplesCache = { key: '', value: [] };
async function listExamples() {
  const names = (await fs.readdir(RUNS, { withFileTypes: true }).catch(() => [])).filter((d) => d.isDirectory()).map((d) => d.name);
  const stamps = await Promise.all(['order.json', ...names.map((n) => path.join(n, 'article.json'))].map((n) => fs.stat(path.join(RUNS, n)).then((st) => `${n}:${st.mtimeMs}`, () => `${n}:-`)));
  const key = stamps.join('|');
  if (examplesCache.key !== key) examplesCache = { key, value: await readExamples() };
  return examplesCache.value;
}
async function readExamples() {
  let order = [];
  try { order = JSON.parse(await fs.readFile(path.join(RUNS, 'order.json'), 'utf8')); } catch {}
  const dirs = (await fs.readdir(RUNS, { withFileTypes: true }).catch(() => [])).filter((d) => d.isDirectory()).map((d) => d.name);
  dirs.sort((a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999));
  const out = [];
  for (const slug of dirs) {
    try {
      const a = JSON.parse(await fs.readFile(path.join(RUNS, slug, 'article.json'), 'utf8'));
      const f = a.figures[0];
      const modelKey = f?.series.find((s) => s.source === 'model')?.key;
      const pts = (f?.digitized?.[modelKey] ?? []).slice().sort((p, q) => p[0] - q[0]);
      out.push({
        slug, title: a.article.title, paperTitle: a.source.title, authors: a.source.authors, year: a.source.year, field: a.source.field,
        figureLabel: f?.paperLabel ?? null, status: f?.verification.status ?? 'failed', nrmse: f?.verification.worstNrmse ?? null,
        figures: a.figures.map((g) => ({ label: g.paperLabel, status: g.verification.status, nrmse: g.verification.worstNrmse })),
        preview: f ? { x: pts.map((p) => p[0]), series: { [modelKey]: pts.map((p) => p[1]) }, axes: f.axes } : null,
        createdAt: a.createdAt, models: a.run.models, totalUsd: a.run.totalUsd, totalSeconds: a.run.totalSeconds,
      });
    } catch { /* a broken saved run is skipped, not fatal */ }
  }
  return out;
}

const CACHE = path.join(ROOT, 'data', 'cache');
const rendering = new Map();
function renderMissingFigure(slug, file) {
  const key = `${slug}/${file}`;
  if (!rendering.has(key)) {
    rendering.set(key, (async () => {
      const cached = path.join(CACHE, 'figures', slug, file);
      if (existsSync(cached)) return fs.readFile(cached);
      const a = await loadArticle(slug);
      const fig = a?.figures.find((f) => f.image === file);
      if (!fig || !a.source.arxivId) return null;
      const pdfFile = path.join(CACHE, 'pdf', `${a.source.arxivId.replace('/', '_')}.pdf`);
      let pdf;
      if (existsSync(pdfFile)) pdf = await fs.readFile(pdfFile);
      else {
        pdf = (await fetchArxivPdf(a.source.arxivId)).pdf;
        await fs.mkdir(path.dirname(pdfFile), { recursive: true });
        await fs.writeFile(pdfFile, pdf);
      }
      const { renderPage, cropPng } = await import('./pipeline/pdf.js');
      const crop = fig.crop ?? { bbox: [0, 0, 1, 1], pad: 0, scale: 3 };
      const png = cropPng(await renderPage(pdf, fig.page, crop.scale ?? 3), crop.bbox, crop.pad ?? 0.02);
      await fs.mkdir(path.dirname(cached), { recursive: true });
      await fs.writeFile(cached, png);
      return png;
    })().finally(() => setTimeout(() => rendering.delete(key), 1000)));
  }
  return rendering.get(key);
}

async function readBody(req, limit) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new InputError(`The upload is larger than ${(limit / 1048576).toFixed(0)} MB.`, 'too_big');
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

function newJob() {
  const id = crypto.randomBytes(6).toString('hex');
  const job = { id, events: [], clients: new Set(), state: 'running', created: Date.now(), controller: new AbortController() };
  job.emit = (e) => {
    const evt = { ...e, at: Date.now() };
    job.events.push(evt);
    for (const c of job.clients) c.write(`data: ${JSON.stringify(evt)}\n\n`);
  };
  jobs.set(id, job);
  // Forget finished jobs after an hour.
  for (const [k, j] of jobs) if (j.state !== 'running' && Date.now() - j.created > 3600e3) jobs.delete(k);
  return job;
}

async function startBuild(req, res) {
  if (!hasKey()) return fail(res, 400, 'no_key', 'Add an Anthropic API key to .env to build new papers. The examples are saved runs and work without one.');
  if ([...jobs.values()].filter((j) => j.state === 'running').length >= MAX_ACTIVE) return fail(res, 429, 'busy', 'Two papers are already being built. Wait for one to finish.');
  const type = (req.headers['content-type'] || '').split(';')[0].trim();
  let source = {}, pdfPromise;
  if (type === 'application/pdf' || type === 'application/octet-stream') {
    const pdf = await readBody(req, MAX_BYTES + 1024);
    const name = decodeURIComponent(String(req.headers['x-file-name'] || 'paper.pdf')).slice(0, 120);
    source = { fileName: name };
    pdfPromise = Promise.resolve(pdf);
  } else {
    if (type !== 'application/json') throw new InputError('Send a JSON body {"arxiv": "..."} or a PDF.', 'bad_type');
    const body = await readBody(req, 4096);
    let parsed;
    try { parsed = JSON.parse(body.toString('utf8') || '{}'); } catch { throw new InputError('The request was not valid JSON.', 'bad_json'); }
    const id = parseArxiv(parsed.arxiv);
    source = { arxivId: id };
    pdfPromise = null;
  }
  const job = newJob();
  const base = slugify(source.arxivId ? `arxiv-${source.arxivId}` : path.basename(source.fileName, '.pdf'));
  job.slug = `${base}-${job.id.slice(0, 4)}`;
  send(res, 202, { jobId: job.id, slug: job.slug });

  (async () => {
    try {
      let pdf;
      if (pdfPromise) pdf = await pdfPromise;
      else {
        job.emit({ type: 'stage', stage: 'fetch', state: 'start', text: `Downloading arXiv:${source.arxivId}` });
        const got = await fetchArxivPdf(source.arxivId, { signal: job.controller.signal });
        pdf = got.pdf;
        Object.assign(source, { absUrl: got.absUrl, pdfUrl: got.pdfUrl });
        job.emit({ type: 'stage', stage: 'fetch', state: 'done' });
      }
      await runPipeline({ pdf, source, slug: job.slug, outDir: path.join(ARTICLES, job.slug), emit: job.emit, signal: job.controller.signal });
      job.state = 'done';
    } catch (e) {
      job.state = 'error';
      const known = e instanceof InputError || e instanceof ModelError;
      if (!known) console.error('[build]', e);
      job.emit({ type: 'error', code: e.code ?? 'internal', message: known ? e.message : 'Something went wrong while building this paper. Try again; if it repeats, try another paper.' });
    } finally {
      for (const c of job.clients) c.end();
      job.clients.clear();
    }
  })();
}

function streamJob(req, res, id) {
  const job = jobs.get(id);
  if (!job) return fail(res, 404, 'no_job', 'This build is not running anymore. Builds are kept for an hour after they finish.');
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.write(`retry: 3000\n\n`);
  for (const e of job.events) res.write(`data: ${JSON.stringify(e)}\n\n`);
  if (job.state !== 'running') return res.end();
  job.clients.add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 15000);
  req.on('close', () => { clearInterval(ping); job.clients.delete(res); });
}

// Author edits: title, dek, text blocks, paper-default overrides. Only on the person's own articles.
async function saveEdits(req, res, slug) {
  const found = articleDir(slug);
  if (!found) return fail(res, 404, 'not_found', 'There is no article with this address.');
  if (found.saved) return fail(res, 403, 'read_only', 'Saved examples cannot be edited. Build the paper yourself to get an editable copy.');
  const body = JSON.parse((await readBody(req, 512 * 1024)).toString('utf8'));
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new InputError('Send the edits as a JSON object.', 'bad_json');
  const file = path.join(found.dir, 'article.json');
  const a = JSON.parse(await fs.readFile(file, 'utf8'));
  const clean = (s, n) => String(s ?? '').slice(0, n);
  if (body.title !== undefined) a.article.title = clean(body.title, 200);
  if (body.dek !== undefined) a.article.dek = clean(body.dek, 600);
  if (Array.isArray(body.blocks)) {
    const ids = new Set(a.figures.map((f) => f.id));
    a.article.blocks = body.blocks.slice(0, 60).map((b) => b?.type === 'figure' && ids.has(b.figureId) ? { type: 'figure', figureId: b.figureId } : { type: 'text', heading: clean(b?.heading, 200), md: clean(b?.md, 6000) });
  }
  if (body.defaults && typeof body.defaults === 'object') {
    for (const f of a.figures) {
      const d = body.defaults[f.id];
      if (!d) continue;
      for (const p of f.params) if (Number.isFinite(d[p.key])) p.authorValue = Math.min(p.max, Math.max(p.min, d[p.key]));
    }
  }
  a.editedAt = new Date().toISOString();
  await fs.writeFile(file, JSON.stringify(a, null, 2));
  send(res, 200, { ok: true, editedAt: a.editedAt });
}

const server = http.createServer(async (req, res) => {
  let url, p;
  try {
    url = new URL(req.url, 'http://localhost');
    p = decodeURIComponent(url.pathname);
    if (/[\0\\:]/.test(p)) throw new URIError('bad path');
  } catch {
    // a malformed address gets an answer at once instead of an open connection
    return fail(res, 400, 'bad_address', 'This address is not valid.');
  }
  const origin = `http://${/^[\w.-]+(:\d+)?$/.test(req.headers.host || '') ? req.headers.host : `${HOST}:${PORT}`}`;
  const reading = req.method === 'GET' || req.method === 'HEAD';
  try {
    // Changes only from this app's own pages: a request from another site or from a sandboxed
    // frame (Origin: null) cannot start a paid build or edit an article.
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers.origin && req.headers.origin !== `http://${req.headers.host}`) {
      return fail(res, 403, 'foreign_origin', 'Requests that change data must come from this app.');
    }
    if (p === '/api/health') return send(res, 200, { ok: true, keyConfigured: hasKey(), models: MODELS, prices: PRICES });
    if (p === '/api/examples' && req.method === 'GET') return send(res, 200, await listExamples());
    if (p === '/api/build' && req.method === 'POST') return await startBuild(req, res);
    let m;
    if ((m = p.match(/^\/api\/build\/([a-f0-9]{12})\/events$/))) return streamJob(req, res, m[1]);
    if ((m = p.match(/^\/api\/build\/([a-f0-9]{12})$/)) && req.method === 'GET') {
      const job = jobs.get(m[1]);
      return job ? send(res, 200, { id: job.id, slug: job.slug, state: job.state }) : fail(res, 404, 'no_job', 'This build is not running anymore.');
    }
    if ((m = p.match(/^\/api\/articles\/([^/]+)$/))) {
      if (req.method === 'PUT') return await saveEdits(req, res, m[1]);
      const a = SLUG_RE.test(m[1]) ? await loadArticle(m[1]) : null;
      return a ? send(res, 200, a) : fail(res, 404, 'not_found', 'There is no article with this address.');
    }
    if ((m = p.match(/^\/files\/([^/]+)\/([\w.-]+\.(png|json))$/))) {
      const found = articleDir(m[1]);
      if (found && m[2] !== 'trace.json' && (await serveFile(res, path.join(found.dir, m[2]), { cache: true }))) return;
      // While a build runs, its figure crops exist before article.json does.
      if (!found && m[3] === 'png' && SLUG_RE.test(m[1]) && [...jobs.values()].some((j) => j.slug === m[1]) && (await serveFile(res, path.join(ARTICLES, m[1], m[2])))) return;
      // Figures of papers whose license does not allow redistribution are not committed:
      // they are cut from the arXiv PDF on first view and cached locally.
      if (found && /^f\d+\.png$/.test(m[2])) {
        const png = await renderMissingFigure(m[1], m[2]).catch((e) => { console.error('[figure]', e.message); return null; });
        if (png) { res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=3600' }); return res.end(png); }
      }
      return notFoundPage(res);
    }
    if (p.startsWith('/api/')) return fail(res, 404, 'not_found', 'Unknown API route.');
    if (!reading) return send(res, 405, { error: { code: 'method_not_allowed', message: 'Pages and files answer GET and HEAD only.' } }, { Allow: 'GET, HEAD' });
    if (p === '/robots.txt') return sendText(res, 200, 'text/plain; charset=utf-8', robotsTxt(origin));
    if (p === '/sitemap.xml') return sendText(res, 200, 'application/xml; charset=utf-8', sitemapXml(origin, await listExamples()));
    if (p === '/llms.txt') return sendText(res, 200, 'text/plain; charset=utf-8', llmsTxt(origin, await listExamples()));
    // The page that runs model-written simulation code in the browser. It is loaded only in an
    // <iframe sandbox="allow-scripts"> (opaque origin, no cookies, no storage) and may not open
    // any connection, so code from a paper cannot call this API or anything else.
    if (p === '/sandbox.html') {
      const html = await fs.readFile(path.join(WEB, 'sandbox.html')).catch(() => null);
      if (!html) return notFoundPage(res);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; worker-src blob:; connect-src 'none'; img-src 'none'; style-src 'none'; form-action 'none'; base-uri 'none'" });
      return res.end(html);
    }
    if (p === '/' || p === '/index.html') {
      const template = await fs.readFile(path.join(WEB, 'index.html'), 'utf8').catch(() => null);
      if (!template) return notFoundPage(res);
      return sendText(res, 200, 'text/html; charset=utf-8', landingPage(template, await listExamples(), origin), { 'Content-Security-Policy': csp() });
    }
    if ((m = p.match(/^\/a\/([^/]+)\/?$/))) {
      // The article address answers with the article itself in the HTML (title, description,
      // structured data, full text), so a parser or a link preview gets the content without scripts.
      const a = SLUG_RE.test(m[1]) ? await loadArticle(m[1]).catch(() => null) : null;
      if (!a) return (await serveFile(res, path.join(WEB, 'a.html'), { status: 404 })) || notFoundPage(res);
      const template = await fs.readFile(path.join(WEB, 'a.html'), 'utf8');
      return sendText(res, 200, 'text/html; charset=utf-8', articlePage(template, a, m[1], origin), { 'Content-Security-Policy': csp() });
    }
    if (/^\/build\/[^/]+\/?$/.test(p)) return (await serveFile(res, path.join(WEB, 'build.html'))) || notFoundPage(res);
    const file = inside(WEB, p);
    if (file && (await serveFile(res, file, { cache: p.startsWith('/fonts/') }))) return;
    return notFoundPage(res);
  } catch (e) {
    if (e instanceof InputError || e instanceof ModelError) return fail(res, 400, e.code, e.message);
    if (e instanceof SyntaxError) return fail(res, 400, 'bad_json', 'The request was not valid JSON.');
    if (e instanceof URIError) return fail(res, 400, 'bad_request', 'The request could not be read.');
    console.error('[server]', e);
    if (!res.headersSent) fail(res, 500, 'internal', 'Something went wrong on the server.');
  }
});

process.on('unhandledRejection', (e) => console.error('[unhandled]', e));
server.listen(PORT, HOST, () => {
  console.log(`Thaw is running at http://${HOST}:${PORT}  (API key ${hasKey() ? 'found' : 'not set: saved examples only'})`);
});
