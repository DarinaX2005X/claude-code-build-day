// One place where the product talks to Claude: model choice per stage, JSON output, cost and time.
import Anthropic from '@anthropic-ai/sdk';

// USD per million tokens (input, output), first-party API prices, Dec 2026.
export const PRICES = {
  'claude-opus-5-5': [4, 20],
  'claude-sonnet-5-5': [2, 10],
  'claude-haiku-5-5': [0.1, 0.5],
};

// Model per stage, chosen by the job: reading PDFs and figures and writing simulation code
// need Sonnet; turning verified facts into plain prose is easy work for Haiku.
export const MODELS = {
  read: 'claude-sonnet-5-5',
  digitize: 'claude-sonnet-5-5',
  build: 'claude-sonnet-5-5',
  write: 'claude-haiku-5-5',
};

export function costUsd(model, usage) {
  const [pin, pout] = PRICES[model] ?? [0, 0];
  const input = (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) * 1.25 + (usage.cache_read_input_tokens ?? 0) * 0.1;
  return (input * pin + (usage.output_tokens ?? 0) * pout) / 1e6;
}

export class ModelError extends Error {
  constructor(message, code = 'model_error') { super(message); this.code = code; }
}

let client;
export function hasKey() {
  return Boolean(process.env.ANTHROPIC_API_KEY && process.env.ANTHROPIC_API_KEY.trim());
}

function getClient() {
  if (!hasKey()) throw new ModelError('No Anthropic API key. Add ANTHROPIC_API_KEY to .env to build new papers.', 'no_key');
  client ??= new Anthropic({ maxRetries: 3, timeout: 10 * 60 * 1000 });
  return client;
}

// Ask a model for JSON that matches `schema`. Returns {data, usage, seconds, usd, model}.
// `transport` lets tests replay recorded responses without touching the API.
export async function askJson({ stage, system, content, schema, maxTokens = 32000, effort, transport, signal }) {
  const model = MODELS[stage];
  const started = Date.now();
  if (transport) {
    const rec = await transport({ stage, model, system, content, schema });
    return { ...rec, model, seconds: rec.seconds ?? 0, usd: rec.usd ?? costUsd(model, rec.usage ?? {}) };
  }
  const c = getClient();
  const params = {
    model,
    max_tokens: maxTokens,
    system,
    messages: [{ role: 'user', content }],
    output_config: { format: { type: 'json_schema', schema }, ...(effort ? { effort } : {}) },
  };
  let msg;
  try {
    msg = await c.messages.stream(params, { signal }).finalMessage();
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new ModelError('The Anthropic API key was rejected. Check ANTHROPIC_API_KEY in .env.', 'bad_key');
    if (e instanceof Anthropic.RateLimitError) throw new ModelError('The Anthropic API is rate limiting this key. Try again in a minute.', 'rate_limit');
    if (e instanceof Anthropic.BadRequestError) throw new ModelError(`The API refused the request: ${e.message}`, 'bad_request');
    if (e instanceof Anthropic.APIConnectionError) throw new ModelError('Could not reach the Anthropic API. Check the internet connection.', 'offline');
    throw e;
  }
  const seconds = (Date.now() - started) / 1000;
  if (msg.stop_reason === 'refusal') throw new ModelError('The model declined to process this document.', 'refusal');
  if (msg.stop_reason === 'max_tokens') throw new ModelError(`The ${stage} step ran out of output space.`, 'truncated');
  const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  let data;
  try { data = JSON.parse(text); } catch { throw new ModelError(`The ${stage} step returned malformed JSON.`, 'bad_json'); }
  return { data, usage: msg.usage, seconds, usd: costUsd(model, msg.usage), model, raw: text };
}

export function pdfBlock(buf) {
  return { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: buf.toString('base64') } };
}

export function pngBlock(buf) {
  return { type: 'image', source: { type: 'base64', media_type: 'image/png', data: buf.toString('base64') } };
}
