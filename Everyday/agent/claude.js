// One Claude client wrapper: env, record/replay, retries, timeouts, cost ledger.
// Every call returns { data, usage, model, ms, usd } and is added to the run ledger.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '..');
export const FIXTURE_DIR = path.join(ROOT, 'fixtures', 'claude');

export const MODELS = {
  understand: 'claude-sonnet-5-5',
  translate: 'claude-sonnet-5-5',
  repair: 'claude-sonnet-5-5',
  explain: 'claude-haiku-5-5',
};

// USD per 1M tokens (Anthropic first-party, from the claude-api skill model table, cached 2026-11-03).
// cacheWrite = 1.25x input (5-minute TTL). Haiku 5.5 prices are for prompts up to 100K tokens.
export const PRICES = {
  'claude-sonnet-5-5': { input: 2.0, output: 10.0, cacheRead: 0.10, cacheWrite: 2.5 },
  'claude-haiku-5-5': { input: 0.10, output: 0.50, cacheRead: 0.01, cacheWrite: 0.125 },
  'claude-opus-5-5': { input: 4.0, output: 20.0, cacheRead: 0.20, cacheWrite: 5.0 },
};

// ---------- .env (parsed by hand, no dotenv) ----------
let envCache = null;
export function readEnvFile(file = path.join(ROOT, '.env')) {
  const out = {};
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch { return out; }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    out[key] = val;
  }
  return out;
}
/** process.env wins over .env (so tests can force CLAUDE_MODE=replay). */
export function env(name, fallback) {
  if (!envCache) envCache = readEnvFile();
  const v = process.env[name];
  if (v !== undefined && v !== '') return v;
  if (envCache[name] !== undefined && envCache[name] !== '') return envCache[name];
  return fallback;
}
export function resetEnvCache() { envCache = null; client = null; }

export function claudeMode() {
  const m = String(env('CLAUDE_MODE', 'live')).toLowerCase();
  return ['live', 'replay', 'record'].includes(m) ? m : 'live';
}

// ---------- errors ----------
export class ClaudeError extends Error {
  constructor(message, { userMessage, retryHint, code, status, cause } = {}) {
    super(message);
    this.name = 'ClaudeError';
    this.userMessage = userMessage || message;
    this.retryHint = retryHint || 'Try again in a minute.';
    this.code = code || 'claude_error';
    if (status) this.status = status;
    if (cause) this.cause = cause;
  }
}
const KEY_MESSAGE = 'Reading a new sheet calls Claude, and this server has no Anthropic key. The saved examples open without one.';

// ---------- ledger ----------
export function createLedger() {
  const calls = [];
  return {
    calls,
    add(entry) { calls.push(entry); },
    totals() {
      const t = { usd: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, calls: calls.length, ms: 0 };
      for (const c of calls) {
        t.usd += c.usd || 0;
        t.inputTokens += c.usage?.input_tokens || 0;
        t.outputTokens += c.usage?.output_tokens || 0;
        t.cacheReadTokens += c.usage?.cache_read_input_tokens || 0;
        t.cacheWriteTokens += c.usage?.cache_creation_input_tokens || 0;
        t.ms += c.ms || 0;
      }
      t.usd = Math.round(t.usd * 1e6) / 1e6;
      return t;
    },
    models() {
      const m = {};
      for (const c of calls) m[c.stage || 'call'] = c.model;
      return m;
    },
  };
}

export function costUsd(model, usage = {}) {
  const p = PRICES[model] || PRICES['claude-sonnet-5-5'];
  const usd = ((usage.input_tokens || 0) * p.input
    + (usage.output_tokens || 0) * p.output
    + (usage.cache_read_input_tokens || 0) * p.cacheRead
    + (usage.cache_creation_input_tokens || 0) * p.cacheWrite) / 1e6;
  return Math.round(usd * 1e6) / 1e6;
}

// ---------- fixtures ----------
export function fixtureKey({ model, system, messages, schema }) {
  const h = crypto.createHash('sha256');
  h.update(String(model));
  h.update('\u0000');
  h.update(String(system || ''));
  h.update('\u0000');
  h.update(JSON.stringify(messages));
  h.update('\u0000');
  h.update(JSON.stringify(schema || null));
  return h.digest('hex');
}
function fixturePath(key) { return path.join(FIXTURE_DIR, `${key}.json`); }
function readFixture(key) {
  try { return JSON.parse(fs.readFileSync(fixturePath(key), 'utf8')); } catch { return null; }
}
function writeFixture(key, payload) {
  fs.mkdirSync(FIXTURE_DIR, { recursive: true });
  fs.writeFileSync(fixturePath(key), JSON.stringify(payload, null, 1));
}

// ---------- client ----------
let client = null;
function getClient() {
  const apiKey = env('ANTHROPIC_API_KEY', '');
  if (!apiKey || apiKey.length < 20) {
    throw new ClaudeError('ANTHROPIC_API_KEY missing', { userMessage: KEY_MESSAGE, retryHint: 'To check your own file, paste a key after ANTHROPIC_API_KEY= in .env and restart the server.', code: 'no_key' });
  }
  if (!client) client = new Anthropic({ apiKey, maxRetries: 0 });
  return client;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function retryable(err) {
  if (err instanceof Anthropic.RateLimitError) return true;
  if (err instanceof Anthropic.InternalServerError) return true; // 5xx incl. 529
  if (err instanceof Anthropic.APIConnectionTimeoutError) return true;
  if (err instanceof Anthropic.APIConnectionError) return true;
  if (err instanceof Anthropic.APIError && (err.status === 529 || (err.status >= 500 && err.status < 600))) return true;
  return false;
}

function humanize(err) {
  if (err instanceof ClaudeError) return err;
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return new ClaudeError('Anthropic key rejected', { userMessage: KEY_MESSAGE, retryHint: 'Check the key in .env and restart the server.', code: 'bad_key', status: err.status });
  }
  if (err instanceof Anthropic.RateLimitError) {
    return new ClaudeError('Rate limited', { userMessage: 'Claude is rate-limiting this key right now.', retryHint: 'Wait a minute and try again.', code: 'rate_limited', status: 429 });
  }
  if (err instanceof Anthropic.BadRequestError) {
    const msg = String(err.message || '');
    if (/credit balance/i.test(msg)) {
      return new ClaudeError('No credit', { userMessage: 'The Anthropic account behind this key has no credit left.', retryHint: 'Top up the account or open a saved run.', code: 'no_credit', status: 400 });
    }
    return new ClaudeError(`Bad request: ${msg.slice(0, 300)}`, { userMessage: 'Claude rejected the request built from this sheet.', retryHint: 'Try again; if it repeats, the sheet may be too large.', code: 'bad_request', status: 400 });
  }
  if (err instanceof Anthropic.APIConnectionTimeoutError) {
    return new ClaudeError('Timeout', { userMessage: 'Claude took too long to answer.', retryHint: 'Try again; large sheets take longer.', code: 'timeout' });
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return new ClaudeError('Connection failed', { userMessage: 'Could not reach Claude (network).', retryHint: 'Check the internet connection and try again.', code: 'network' });
  }
  if (err instanceof Anthropic.APIError) {
    return new ClaudeError(`API error ${err.status}`, { userMessage: 'Claude is temporarily unavailable.', retryHint: 'Try again in a minute.', code: 'api_error', status: err.status });
  }
  return new ClaudeError(String(err?.message || err), { userMessage: 'Something went wrong while talking to Claude.', code: 'unknown', cause: err });
}

function extractJson(text) {
  try { return JSON.parse(text); } catch { /* fall through */ }
  const m = text.match(/\{[\s\S]*\}/);
  if (m) { try { return JSON.parse(m[0]); } catch { /* ignore */ } }
  throw new ClaudeError('Claude returned invalid JSON', { userMessage: 'Claude returned an answer the app could not read.', retryHint: 'Try again.', code: 'bad_json' });
}

/**
 * Ask Claude for JSON matching `schema` (structured outputs).
 * opts: { stage, model, system, messages | prompt, schema, maxTokens, effort, timeoutMs, ledger, signal }
 */
export async function callClaude(opts) {
  const stage = opts.stage || 'call';
  const model = opts.model || MODELS[stage] || MODELS.understand;
  const system = opts.system || '';
  const messages = opts.messages || [{ role: 'user', content: opts.prompt }];
  const schema = opts.schema || null;
  const mode = claudeMode();
  const key = fixtureKey({ model, system, messages, schema });
  const t0 = Date.now();

  const finish = (data, usage, usedModel, ms, extra = {}) => {
    const usd = costUsd(usedModel, usage);
    const entry = { stage, model: usedModel, usage, ms, usd, fixture: key, ...extra };
    opts.ledger?.add(entry);
    return { data, usage, model: usedModel, ms, usd, fixture: key, ...extra };
  };

  if (mode === 'replay' || mode === 'record') {
    const fx = readFixture(key);
    if (fx) return finish(fx.data, fx.usage, fx.model, Date.now() - t0, { replayed: true, recordedMs: fx.ms });
    if (mode === 'replay') {
      throw new ClaudeError(`No recorded Claude response for stage "${stage}" (fixture ${key.slice(0, 12)}…)`, {
        userMessage: `Replay mode has no recorded answer for this sheet (stage: ${stage}).`,
        retryHint: 'Set CLAUDE_MODE=live in .env to call Claude, or open a saved run.',
        code: 'no_fixture',
      });
    }
  }

  const c = getClient();
  const params = {
    model,
    max_tokens: opts.maxTokens || 32000,
    messages,
  };
  if (system) params.system = [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }];
  const output_config = {};
  if (opts.effort) output_config.effort = opts.effort;
  if (schema) output_config.format = { type: 'json_schema', schema };
  if (Object.keys(output_config).length) params.output_config = output_config;

  const timeoutMs = opts.timeoutMs || 180000;
  const deadline = Date.now() + (opts.budgetMs || timeoutMs * 1.5);
  let attempt = 0;
  let lastErr;
  while (attempt < 4) {
    attempt++;
    try {
      const stream = c.messages.stream(params, { timeout: timeoutMs, signal: opts.signal });
      const msg = await stream.finalMessage();
      if (msg.stop_reason === 'refusal') {
        throw new ClaudeError('Claude declined', { userMessage: 'Claude declined to process this sheet.', retryHint: 'Try a different sheet or open a saved run.', code: 'refusal' });
      }
      if (msg.stop_reason === 'max_tokens') {
        throw new ClaudeError('Output limit reached', { userMessage: 'The sheet is too large for one answer from Claude.', retryHint: 'Try a smaller sheet (fewer formula cells).', code: 'too_long' });
      }
      const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
      const data = schema ? extractJson(text) : text;
      const usage = {
        input_tokens: msg.usage?.input_tokens || 0,
        output_tokens: msg.usage?.output_tokens || 0,
        cache_read_input_tokens: msg.usage?.cache_read_input_tokens || 0,
        cache_creation_input_tokens: msg.usage?.cache_creation_input_tokens || 0,
      };
      const ms = Date.now() - t0;
      if (mode === 'record') writeFixture(key, { stage, model: msg.model || model, data, usage, ms, recordedAt: new Date().toISOString() });
      return finish(data, usage, msg.model || model, ms, { attempts: attempt });
    } catch (err) {
      lastErr = err;
      if (err instanceof ClaudeError) throw err;
      if (opts.signal?.aborted) throw new ClaudeError('Cancelled', { userMessage: 'The run was stopped because it took too long.', code: 'cancelled' });
      if (!retryable(err) || attempt >= 4) break;
      let wait = [1500, 4000, 10000][attempt - 1] || 10000;
      const ra = Number(err?.headers?.get?.('retry-after') ?? err?.headers?.['retry-after']);
      if (Number.isFinite(ra) && ra > 0) wait = Math.min(ra * 1000, 20000);
      if (Date.now() + wait > deadline) break;
      console.warn(`[claude] ${stage}: ${err.status || err.name}, retry ${attempt} in ${wait} ms`);
      await sleep(wait);
    }
  }
  throw humanize(lastErr);
}
