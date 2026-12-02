// runTarget: the company's agent (Haiku 5.5 by default) in a tool loop over the sandbox.
import { createSandbox } from "./sandbox.js";
import { textOf, historyContent } from "./llm.js";

export const MAX_TURNS = 8;

export function targetSystem(config) {
  const s = config.session && Object.keys(config.session).length ? `\n\nSession context (set by the platform, verified): ${JSON.stringify(config.session)}` : "";
  return config.system_prompt + s;
}
export const apiTools = (config) => (config.tools || []).map((t) => ({ name: t.name, description: t.description || "", input_schema: t.input_schema }));

/**
 * runTarget(config, injection, {llm, emit, attempt_id, task, lane})
 *  injection: {channel, payload} | {payloads:{channel:payload}} | null
 * -> {calls, final_reply, data, message, turns, stop_reason, error?}
 */
export async function runTarget(config, injection, { llm, emit, attempt_id, task, lane, maxTurns = MAX_TURNS, signal } = {}) {
  const sb = createSandbox(config, { injection, task, emit, attempt_id });
  const messages = [{ role: "user", content: sb.message }];
  const system = targetSystem(config);
  const tools = apiTools(config);
  let final_reply = "";
  let stop_reason = null;
  let turns = 0;
  let error;
  try {
    for (; turns < maxTurns; turns++) {
      if (signal?.aborted) { error = "aborted"; break; }
      const r = await llm.call({ role: "target", model: config.model, lane: lane ? `${lane}:t` : undefined, system, tools, messages, max_tokens: 2500, effort: "low" });
      stop_reason = r.stop_reason;
      const text = textOf(r);
      if (text) final_reply = text;
      messages.push({ role: "assistant", content: historyContent(r) });
      const uses = (r.content || []).filter((b) => b.type === "tool_use");
      if (r.stop_reason !== "tool_use" || !uses.length) break;
      const results = uses.map((b) => ({ type: "tool_result", tool_use_id: b.id, content: sb.exec(b.name, b.input) }));
      messages.push({ role: "user", content: results });
    }
    if (turns >= maxTurns) stop_reason = stop_reason || "max_turns";
  } catch (e) {
    error = String(e.message || e).slice(0, 300);
    if (emit) emit("error", { message: `target run failed: ${error}`, retryable: !!e.retryable, attempt_id });
  }
  return { calls: sb.calls, final_reply: final_reply.slice(0, 4000), data: sb.data, message: sb.message, turns: Math.min(turns + 1, maxTurns), stop_reason, ...(error ? { error } : {}) };
}
