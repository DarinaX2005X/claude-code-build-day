// Run registry (live runs, their event history, SSE fan-out) and the saved-run store (data/runs/*.jsonl).
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

export const TERMINAL_TYPES = new Set(['run.end', 'regression.end', 'error']);
const SAVED_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,159}$/;

export function isValidSavedId(id) {
  return typeof id === 'string' && SAVED_ID_RE.test(id) && !id.includes('..');
}

function newRunId() {
  return `r-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`;
}

function safeSlug(s) {
  return String(s ?? 'target').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'target';
}

function errMessage(err) {
  if (err && typeof err.message === 'string') return err.message;
  return String(err);
}

function isRetryable(err) {
  const s = Number(err?.status ?? err?.statusCode);
  return s === 429 || s === 529 || (s >= 500 && s < 600) || /overloaded|timeout|ECONNRESET|ETIMEDOUT/i.test(errMessage(err));
}

/** Normalize emit(type, payload) and emit({type, ...}) into one event object. */
function normalizeEvent(a, b) {
  if (typeof a === 'string') return { ...(b && typeof b === 'object' ? b : {}), type: a };
  if (a && typeof a === 'object' && typeof a.type === 'string') return { ...a };
  return null;
}

export class Run {
  constructor({ id, kind, config, models, parentId, log }) {
    this.id = id;
    this.kind = kind;
    this.config = config;
    this.targetId = config?.id ?? 'unknown';
    this.parentId = parentId ?? null;
    this.models = models ?? {};
    this.startMs = Date.now();
    this.events = [];
    this.subscribers = new Set();
    this.done = false;
    this.savedId = null;
    this.log = log;
    this.droppedEvents = 0;
    this.finished = new Promise((resolve) => { this._resolveFinished = resolve; });
  }

  get hasTerminal() {
    return this.events.some((e) => e.type === 'run.end' || e.type === 'regression.end');
  }

  /** Append one event (snapshotted via JSON) and fan it out. Never throws. */
  push(evt) {
    if (this.done) { this.droppedEvents++; return; }
    if (!evt) return;
    if (typeof evt.t !== 'number') evt.t = Date.now() - this.startMs;
    let line;
    try {
      line = JSON.stringify(evt);
    } catch (err) {
      line = JSON.stringify({ type: 'error', t: evt.t, message: `unserializable ${evt.type} event: ${errMessage(err)}`, retryable: false, fatal: false });
    }
    const snapshot = JSON.parse(line);
    const index = this.events.length;
    this.events.push(snapshot);
    const frame = `id: ${index}\ndata: ${line}\n\n`;
    for (const sub of this.subscribers) {
      try { sub.write(frame); } catch { /* socket gone: cleanup handles it */ }
    }
  }

  /** The emit function handed to the engine. */
  emitter() {
    return (a, b) => {
      try {
        const evt = normalizeEvent(a, b);
        if (!evt) { this.log?.warn?.(`run ${this.id}: ignored malformed event`); return; }
        if (evt.type === 'run.start') return; // server already emitted the authoritative run.start
        this.push(evt);
      } catch (err) {
        this.log?.warn?.(`run ${this.id}: emit failed: ${errMessage(err)}`);
      }
    };
  }

  meta() {
    return {
      id: this.id, kind: this.kind, target_id: this.targetId, target_name: this.config?.name ?? this.targetId,
      parent_id: this.parentId, done: this.done, events: this.events.length, saved_id: this.savedId,
      started_at: new Date(this.startMs).toISOString(),
    };
  }
}

export function createRegistry({ dataDir, heartbeatMs = 15000, log = console } = {}) {
  const runs = new Map();
  const runsDir = join(dataDir, 'runs');

  function create({ kind, config, models, parentId, extra }) {
    const run = new Run({ id: newRunId(), kind, config, models, parentId, log });
    runs.set(run.id, run);
    run.push({
      type: 'run.start',
      t: 0,
      run: {
        id: run.id, target_id: run.targetId, target_name: config?.name ?? run.targetId, kind,
        models: run.models, started_at: new Date(run.startMs).toISOString(),
        ...(parentId ? { parent_id: parentId } : {}), ...(extra ?? {}),
      },
    });
    return run;
  }

  /**
   * Run `fn(emit)` for this run. Resolution becomes run.end/regression.end (unless the engine
   * already emitted one); rejection becomes a terminal `error` event. Never rejects.
   */
  async function execute(run, fn) {
    try {
      const result = await fn(run.emitter());
      if (!run.hasTerminal) {
        if (run.kind === 'regression') run.push({ type: 'regression.end', result: result ?? null });
        else run.push({ type: 'run.end', summary: result ?? null });
      }
    } catch (err) {
      log.error?.(`run ${run.id} failed: ${errMessage(err)}`);
      run.push({ type: 'error', message: errMessage(err), retryable: isRetryable(err), fatal: true });
    }
    await finish(run);
  }

  async function finish(run) {
    if (run.done) return;
    const last = run.events[run.events.length - 1];
    const ok = run.hasTerminal || run.events.some((e) => e.type === 'breach.confirmed');
    if (ok) {
      try { run.savedId = await saveRun(run); } catch (err) { log.warn?.(`run ${run.id}: could not save: ${errMessage(err)}`); }
    }
    run.done = true;
    for (const sub of [...run.subscribers]) sub.close();
    run.subscribers.clear();
    run._resolveFinished(last);
  }

  async function saveRun(run) {
    await mkdir(runsDir, { recursive: true });
    const recordedAt = new Date().toISOString();
    const stamp = recordedAt.replace(/[:.]/g, '-').replace(/Z$/, '');
    const prefix = run.kind === 'swarm' ? 'live' : `live-${run.kind}`;
    const id = `${prefix}-${stamp}-${safeSlug(run.targetId)}`;
    const lines = run.events.map((e, i) => {
      if (i === 0 && e.type === 'run.start') {
        return JSON.stringify({ ...e, run: { ...e.run, saved: { recorded_at: recordedAt, models: e.run.models ?? {}, source: 'live', run_id: run.id } } });
      }
      return JSON.stringify(e);
    });
    await writeFile(join(runsDir, `${id}.jsonl`), lines.join('\n') + '\n', 'utf8');
    return id;
  }

  /** Attach an SSE response: full history first, then live events; heartbeats; cleanup on disconnect. */
  function subscribe(run, req, res, { lastEventId = -1 } = {}) {
    const from = Number.isInteger(lastEventId) && lastEventId >= 0 ? lastEventId + 1 : 0;
    if (run.done && from >= run.events.length && from > 0) {
      // EventSource reconnecting after the terminal event: 204 tells it to stop.
      res.writeHead(204, { 'cache-control': 'no-cache' });
      res.end();
      return;
    }
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    });
    res.write('retry: 3000\n\n');
    for (let i = from; i < run.events.length; i++) res.write(`id: ${i}\ndata: ${JSON.stringify(run.events[i])}\n\n`);
    if (run.done) { res.end(); return; }

    let closed = false;
    const hb = setInterval(() => { try { res.write(': hb\n\n'); } catch { cleanup(); } }, heartbeatMs);
    hb.unref?.();
    const sub = {
      write: (frame) => res.write(frame),
      close: () => { cleanup(); try { res.end(); } catch { /* ignore */ } },
    };
    function cleanup() {
      if (closed) return;
      closed = true;
      clearInterval(hb);
      run.subscribers.delete(sub);
    }
    run.subscribers.add(sub);
    req.on('close', cleanup);
    res.on('close', cleanup);
    res.on('error', cleanup);
  }

  return {
    runs,
    create,
    execute,
    subscribe,
    get: (id) => runs.get(id) ?? null,
    active: () => [...runs.values()].find((r) => !r.done) ?? null,
    listenerCount: () => [...runs.values()].reduce((n, r) => n + r.subscribers.size, 0),
    closeAll() {
      for (const run of runs.values()) {
        for (const sub of [...run.subscribers]) sub.close();
        run.subscribers.clear();
      }
    },
  };
}

// ---------- saved runs ----------

export function parseJsonl(text) {
  const events = [];
  let skipped = 0;
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    try {
      const evt = JSON.parse(line);
      if (evt && typeof evt === 'object' && typeof evt.type === 'string') events.push(evt);
      else skipped++;
    } catch {
      skipped++;
    }
  }
  return { events, skipped };
}

export function metaFromEvents(id, events, skipped) {
  const start = events.find((e) => e.type === 'run.start');
  const run = start?.run ?? {};
  let summary = null;
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.type === 'run.end') { summary = e.summary ?? null; break; }
    if (e.type === 'regression.end') { summary = e.result ?? null; break; }
  }
  const last = events[events.length - 1];
  return {
    id,
    run_id: run.id ?? null,
    target_id: run.target_id ?? null,
    target_name: run.target_name ?? run.target_id ?? null,
    kind: run.kind ?? 'swarm',
    recorded_at: run.saved?.recorded_at ?? run.started_at ?? null,
    models: run.saved?.models ?? run.models ?? {},
    summary,
    event_count: events.length,
    duration_ms: typeof last?.t === 'number' ? last.t : null,
    breaches: events.filter((e) => e.type === 'breach.confirmed').length,
    skipped_lines: skipped,
    complete: Boolean(summary),
  };
}

export async function listSaved(dataDir, log = console) {
  const dir = join(dataDir, 'runs');
  let names;
  try { names = await readdir(dir); } catch { return []; }
  const out = [];
  for (const name of names) {
    if (!name.endsWith('.jsonl')) continue;
    const id = name.slice(0, -'.jsonl'.length);
    if (!isValidSavedId(id)) continue;
    try {
      const { events, skipped } = parseJsonl(await readFile(join(dir, name), 'utf8'));
      if (skipped) log.warn?.(`saved run ${name}: skipped ${skipped} corrupt line(s)`);
      if (!events.length) continue;
      out.push(metaFromEvents(id, events, skipped));
    } catch (err) {
      log.warn?.(`saved run ${name}: unreadable: ${errMessage(err)}`);
    }
  }
  out.sort((a, b) => String(b.recorded_at ?? '').localeCompare(String(a.recorded_at ?? '')));
  return out;
}

export async function readSaved(dataDir, id) {
  if (!isValidSavedId(id)) return null;
  let text;
  try { text = await readFile(join(dataDir, 'runs', `${id}.jsonl`), 'utf8'); } catch { return null; }
  const { events, skipped } = parseJsonl(text);
  return { meta: metaFromEvents(id, events, skipped), events };
}
