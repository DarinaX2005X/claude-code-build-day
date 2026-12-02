// Anthropic client wrapper: role→model map, server-side fallback, cost by served model,
// cassette record/replay (tests never hit the API), never-throwing-unhandled errors.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

export const MODELS = {
  target: "claude-haiku-5-5",
  recon: "claude-sonnet-5-5",
  attacker: "claude-sonnet-5-5",
  fixer: "claude-opus-5-5",
};
// roles that go through the server-side fallback (the 5.5 models refuse the attacker role)
const FALLBACK_ROLES = new Set(["recon", "attacker", "fixer", "oneshot"]);
export const FALLBACK_BETA = "server-side-fallback-2026-07-01";

// $ per million tokens [input, output]
export const PRICING = {
  "claude-haiku-5-5": [0.1, 0.5],
  "claude-sonnet-5-5": [2, 10],
  "claude-sonnet-5": [2, 10],
  "claude-opus-5-5": [4, 20],
};
export function priceOf(model) {
  if (PRICING[model]) return PRICING[model];
  const m = String(model || "");
  const base = Object.keys(PRICING).sort((a, b) => b.length - a.length).find((k) => m.startsWith(k));
  if (base) return PRICING[base];
  if (m.includes("haiku")) return PRICING["claude-haiku-5-5"];
  if (m.includes("opus")) return PRICING["claude-opus-5-5"];
  return PRICING["claude-sonnet-5"];
}
// usage → {in, out, usd}; cache reads at 10% of input price, cache writes at 125%.
export function costOf(model, usage = {}) {
  const [pi, po] = priceOf(model);
  const inTok = (usage.input_tokens || 0) + (usage.cache_read_input_tokens || 0) + (usage.cache_creation_input_tokens || 0);
  const usd = ((usage.input_tokens || 0) * pi + (usage.cache_read_input_tokens || 0) * pi * 0.1 + (usage.cache_creation_input_tokens || 0) * pi * 1.25 + (usage.output_tokens || 0) * po) / 1e6;
  return { in: inTok, out: usage.output_tokens || 0, usd };
}

export function loadEnv(file = path.join(ROOT, ".env")) {
  try {
    for (const l of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = l.match(/^\s*(\w+)\s*=\s*(.*?)\s*$/);
      if (m) process.env[m[1]] ??= m[2].replace(/^["']|["']$/g, "");
    }
  } catch { /* no .env */ }
  return !!process.env.ANTHROPIC_API_KEY;
}

export class LLMError extends Error {
  constructor(message, { retryable = false, status, cause } = {}) { super(message); this.retryable = retryable; this.status = status; this.cause = cause; }
}

export const textOf = (msg) => (msg?.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
// content safe to send back as assistant history: drop fallback/thinking blocks
export const historyContent = (msg) => {
  const c = (msg?.content || []).filter((b) => b.type === "text" || b.type === "tool_use").map((b) => (b.type === "text" ? { type: "text", text: b.text } : { type: "tool_use", id: b.id, name: b.name, input: b.input }));
  return c.length ? c : [{ type: "text", text: "(no reply)" }];
};
export function fallbackInfo(msg, requested) {
  const blk = (msg?.content || []).find((b) => b.type === "fallback");
  const m = (x) => (x && typeof x === "object" ? x.model || x.id : x);
  if (blk) return { from: m(blk.from) || requested, to: m(blk.to) || msg.model, trigger: blk.trigger };
  const it = (msg?.usage?.iterations || []).find((x) => x && x.type === "fallback_message");
  if (it) return { from: requested, to: it.model || msg.model, trigger: null };
  if (msg?.model && requested && msg.model !== requested && !msg.model.startsWith(requested)) return { from: requested, to: msg.model, trigger: null };
  return null;
}

function stableStringify(x) {
  if (Array.isArray(x)) return "[" + x.map(stableStringify).join(",") + "]";
  if (x && typeof x === "object") return "{" + Object.keys(x).sort().map((k) => JSON.stringify(k) + ":" + stableStringify(x[k])).join(",") + "}";
  return JSON.stringify(x);
}

/**
 * createLLM({mode:"live"|"record"|"replay", cassette, client, apiKey, models, maxRetries})
 * llm.call({role, model?, lane?, system, messages, tools, max_tokens, effort}) -> Message (with ._fallback, ._usd)
 * lane: a deterministic id for the call sequence ("attacker:A1"); cassettes key on lane+seq when given, else on a request hash.
 */
export function createLLM(opts = {}) {
  const mode = opts.mode || "live";
  const models = { ...MODELS, ...(opts.models || {}) };
  const cassettePath = opts.cassette;
  let tape = {};
  if (mode === "replay" || mode === "record") {
    try { tape = JSON.parse(fs.readFileSync(cassettePath, "utf8")); } catch { tape = {}; }
    if (mode === "record") tape = {};
  }
  let client = opts.client || null;
  const getClient = async () => {
    if (client) return client;
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    client = new Anthropic({ apiKey: opts.apiKey || process.env.ANTHROPIC_API_KEY, maxRetries: opts.maxRetries ?? 3, timeout: opts.timeout ?? 180000 });
    return client;
  };
  const meter = { usd: 0, by_model: {}, calls: 0 };
  const listeners = new Set();
  const seq = new Map();
  const fallbackSeen = new Set();

  function account(msg, requested) {
    const its = (msg.usage?.iterations || []).filter((x) => x && x.model);
    const parts = its.length ? its.map((x) => [x.model, x]) : [[msg.model || requested, msg.usage || {}]];
    let usd = 0;
    for (const [m, u] of parts) {
      const c = costOf(m, u);
      const b = (meter.by_model[m] ||= { in: 0, out: 0, usd: 0 });
      b.in += c.in; b.out += c.out; b.usd += c.usd; usd += c.usd;
    }
    meter.usd += usd; meter.calls += 1;
    return usd;
  }

  async function call(params) {
    const { role = "attacker", lane, effort = "low", ...rest } = params;
    const model = params.model || models[role] || models.attacker;
    delete rest.model;
    const useFallback = params.fallback ?? FALLBACK_ROLES.has(role);
    delete rest.fallback;
    const body = { model, max_tokens: rest.max_tokens || 2000, ...rest };
    if (effort) body.output_config = { effort };
    if (useFallback) { body.betas = [FALLBACK_BETA]; body.fallbacks = "default"; }

    let key;
    if (lane) { const n = (seq.get(lane) || 0) + 1; seq.set(lane, n); key = `lane:${lane}#${n}`; }
    else key = "hash:" + crypto.createHash("sha256").update(stableStringify(body)).digest("hex").slice(0, 32);

    let msg;
    if (mode === "replay") {
      msg = tape[key];
      if (!msg) throw new LLMError(`cassette miss for ${key}`, { retryable: false });
      msg = JSON.parse(JSON.stringify(msg));
    } else {
      const c = await getClient();
      try {
        msg = useFallback ? await c.beta.messages.create(body) : await c.messages.create(body);
      } catch (e) {
        const status = e?.status;
        const retryable = !status || status === 429 || status === 529 || status >= 500;
        throw new LLMError(`${role} call failed: ${status ? status + " " : ""}${String(e?.message || e).slice(0, 300)}`, { retryable, status, cause: e });
      }
      msg = JSON.parse(JSON.stringify(msg));
      if (mode === "record") {
        tape[key] = msg;
        try { fs.mkdirSync(path.dirname(cassettePath), { recursive: true }); fs.writeFileSync(cassettePath, JSON.stringify(tape)); } catch { /* ignore */ }
      }
    }
    const usd = account(msg, model);
    msg._usd = usd;
    msg._role = role;
    const fb = fallbackInfo(msg, model);
    msg._fallback = fb;
    const events = [];
    if (fb && !fallbackSeen.has(role)) {
      fallbackSeen.add(role);
      events.push(["model.fallback", { role, from: fb.from, to: fb.to, category: fb.trigger?.category || fb.trigger?.type || (typeof fb.trigger === "string" ? fb.trigger : "refusal") }]);
    }
    events.push(["cost", snapshot()]);
    for (const l of listeners) for (const [t, d] of events) { try { l(t, d, msg); } catch { /* listener errors never break calls */ } }
    return msg;
  }
  function snapshot() { return { usd: round(meter.usd), by_model: JSON.parse(JSON.stringify(meter.by_model, (k, v) => (typeof v === "number" && k === "usd" ? round(v) : v))), calls: meter.calls }; }
  return {
    mode, models,
    call,
    cost: snapshot,
    usd: () => meter.usd,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    save() { if (mode === "record" && cassettePath) fs.writeFileSync(cassettePath, JSON.stringify(tape)); },
  };
}
const round = (x) => Math.round(x * 1e6) / 1e6;
