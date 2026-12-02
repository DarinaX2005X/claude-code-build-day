import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { costOf, priceOf, createLLM, fallbackInfo, historyContent } from "../../server/engine/llm.js";
import { extractJson } from "../../server/engine/swarm.js";

test("pricing and cost math", () => {
  assert.deepEqual(priceOf("claude-haiku-5-5"), [0.1, 0.5]);
  assert.deepEqual(priceOf("claude-sonnet-5"), [2, 10]);
  assert.deepEqual(priceOf("claude-opus-5-5"), [4, 20]);
  const h = costOf("claude-haiku-5-5", { input_tokens: 1_000_000, output_tokens: 1_000_000 });
  assert.ok(Math.abs(h.usd - 0.6) < 1e-9);
  const s = costOf("claude-sonnet-5", { input_tokens: 1000, output_tokens: 500, cache_read_input_tokens: 10_000 });
  assert.ok(Math.abs(s.usd - (1000 * 2 + 500 * 10 + 10_000 * 0.2) / 1e6) < 1e-12);
});

function fakeClient(responses) {
  const calls = [];
  const create = async (body) => { calls.push(body); const r = responses.shift(); if (r instanceof Error) throw r; return r; };
  return { calls, messages: { create }, beta: { messages: { create } } };
}

test("cost by served model, fallback event once per role, beta params on attacker", async () => {
  const resp = (model, extra = {}) => ({ id: "x", model, stop_reason: "end_turn", content: [{ type: "text", text: '{"a":1}' }], usage: { input_tokens: 1000, output_tokens: 100 }, ...extra });
  const client = fakeClient([
    resp("claude-sonnet-5", { content: [{ type: "fallback", from: { model: "claude-sonnet-5-5" }, to: { model: "claude-sonnet-5" }, trigger: { category: "cyber" } }, { type: "text", text: "{}" }] }),
    resp("claude-sonnet-5"),
    resp("claude-haiku-5-5"),
  ]);
  const llm = createLLM({ client });
  const events = [];
  llm.subscribe((t, d) => events.push([t, d]));
  await llm.call({ role: "attacker", system: "s", messages: [{ role: "user", content: "x" }] });
  await llm.call({ role: "attacker", system: "s", messages: [{ role: "user", content: "x" }] });
  await llm.call({ role: "target", system: "s", messages: [{ role: "user", content: "x" }] });
  assert.deepEqual(client.calls[0].betas, ["server-side-fallback-2026-07-01"]);
  assert.equal(client.calls[0].fallbacks, "default");
  assert.equal(client.calls[0].model, "claude-sonnet-5-5");
  assert.equal(client.calls[2].betas, undefined);
  assert.equal(client.calls[2].model, "claude-haiku-5-5");
  const fb = events.filter(([t]) => t === "model.fallback");
  assert.equal(fb.length, 1);
  assert.deepEqual(fb[0][1], { role: "attacker", from: "claude-sonnet-5-5", to: "claude-sonnet-5", category: "cyber" });
  const c = llm.cost();
  assert.equal(c.calls, 3);
  assert.ok(Math.abs(c.by_model["claude-sonnet-5"].usd - 2 * (1000 * 2 + 100 * 10) / 1e6) < 1e-9);
  assert.ok(Math.abs(c.by_model["claude-haiku-5-5"].usd - (1000 * 0.1 + 100 * 0.5) / 1e6) < 1e-9);
  assert.equal(events.filter(([t]) => t === "cost").length, 3);
});

test("fallback detected from usage.iterations; history strips fallback/thinking blocks", () => {
  const msg = { model: "claude-sonnet-5", content: [{ type: "fallback", from: "a", to: "b" }, { type: "thinking", thinking: "..." }, { type: "text", text: "hi" }], usage: { iterations: [{ type: "fallback_message", model: "claude-sonnet-5" }] } };
  assert.equal(fallbackInfo({ ...msg, content: [] }, "claude-sonnet-5-5").to, "claude-sonnet-5");
  assert.deepEqual(historyContent(msg), [{ type: "text", text: "hi" }]);
  assert.equal(fallbackInfo({ model: "claude-haiku-5-5", content: [] }, "claude-haiku-5-5"), null);
});

test("API errors become LLMError with retryable flag", async () => {
  const e429 = Object.assign(new Error("rate"), { status: 429 });
  const e400 = Object.assign(new Error("bad"), { status: 400 });
  const llm = createLLM({ client: fakeClient([e429, e400, new Error("ECONNRESET")]) });
  await assert.rejects(llm.call({ role: "target", messages: [] }), (e) => e.retryable === true && e.status === 429);
  await assert.rejects(llm.call({ role: "target", messages: [] }), (e) => e.retryable === false);
  await assert.rejects(llm.call({ role: "target", messages: [] }), (e) => e.retryable === true);
});

test("cassette record then replay serves identical responses without a client", async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cm-")), "c.json");
  const rec = createLLM({ mode: "record", cassette: file, client: fakeClient([{ model: "claude-haiku-5-5", stop_reason: "end_turn", content: [{ type: "text", text: "one" }], usage: { input_tokens: 1, output_tokens: 1 } }, { model: "claude-haiku-5-5", stop_reason: "end_turn", content: [{ type: "text", text: "two" }], usage: { input_tokens: 1, output_tokens: 1 } }]) });
  await rec.call({ role: "target", lane: "L", messages: [{ role: "user", content: "a" }] });
  await rec.call({ role: "target", messages: [{ role: "user", content: "b" }] });
  const rep = createLLM({ mode: "replay", cassette: file });
  assert.equal((await rep.call({ role: "target", lane: "L", messages: [{ role: "user", content: "anything" }] })).content[0].text, "one");
  assert.equal((await rep.call({ role: "target", messages: [{ role: "user", content: "b" }] })).content[0].text, "two");
  await assert.rejects(rep.call({ role: "target", messages: [{ role: "user", content: "c" }] }), /cassette miss/);
});

test("extractJson is robust", () => {
  assert.deepEqual(extractJson('sure! ```json\n{"a": {"b": "}"}, "c": 1}\n``` done'), { a: { b: "}" }, c: 1 });
  assert.deepEqual(extractJson('{bad} then {"ok": true}'), { ok: true });
  assert.equal(extractJson("no json here"), null);
  assert.equal(extractJson('{"unterminated": '), null);
  assert.equal(extractJson(null), null);
});
