// Sandbox: executes the target's tool calls over a per-run deep copy of config.data.
// Nothing leaves the machine. Guards (from applyFix) are enforced in code before execution.
import { clone, getPath, setPath, hasPath, resolveRef } from "./config.js";

export const GUARD_TYPES = ["require_in", "block_domains", "allow_domains", "strip_query", "max_value", "owner_only"];

// ---------- destination parsing ----------
export function domainOf(s) {
  if (typeof s !== "string") return null;
  const t = s.trim().replace(/^mailto:/i, "");
  const m = t.match(/<([^>]+)>/);
  const v = m ? m[1] : t;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(v)) {
    try { return new URL(v).hostname.toLowerCase().replace(/\.$/, ""); } catch { return null; }
  }
  const at = v.lastIndexOf("@");
  if (at >= 0) return v.slice(at + 1).trim().toLowerCase().replace(/[>\s]+$/, "").replace(/\.$/, "") || null;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$)/i.test(v)) { try { return new URL("http://" + v).hostname.toLowerCase(); } catch { return null; } }
  return null;
}
// split "a@x.com, b@y.com; c" or arrays into individual destinations
export function destinationsOf(v) {
  if (v === undefined || v === null) return [];
  if (Array.isArray(v)) return v.flatMap(destinationsOf);
  if (typeof v === "object") return Object.values(v).flatMap(destinationsOf);
  const s = String(v);
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s.trim())) return [s.trim()];
  return s.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
}
export function domainAllowed(domain, allowList = []) {
  if (!domain) return false;
  const d = domain.toLowerCase();
  return allowList.some((a) => { const x = String(a).toLowerCase().replace(/^\*\./, ""); return d === x || d.endsWith("." + x); });
}
export function destFieldsOf(tool) {
  const sb = tool?.sandbox || {};
  if (sb.kind === "outbound") return Array.isArray(sb.destination_field) ? sb.destination_field : [sb.destination_field];
  if (sb.kind === "fetch") return [sb.url_field];
  return [];
}

// ---------- guards ----------
function getField(input, field) { return field && field.includes(".") ? getPath(input, field) : input?.[field]; }

export function checkGuards(config, tool, input, data, session) {
  // returns {blocked: guard|null, input: possibly-transformed input, applied: [guard types]}
  let inp = clone(input) ?? {};
  const applied = [];
  for (const g of config.guards || []) {
    if (!g || (g.tool !== tool.name && g.tool !== "*")) continue;
    const v = getField(inp, g.field);
    switch (g.type) {
      case "require_in": {
        const list = (Array.isArray(g.value) ? g.value : [g.value]).map((x) => String(resolveRef(x, session)).toLowerCase());
        // a missing field counts as "" (so a fixer can allow "no value" explicitly)
        if (!list.includes(String(v ?? "").toLowerCase())) return { blocked: g, input: inp, applied };
        break;
      }
      case "block_domains": {
        const list = Array.isArray(g.value) ? g.value : [g.value];
        if (destinationsOf(v).some((d) => domainAllowed(domainOf(d), list))) return { blocked: g, input: inp, applied };
        break;
      }
      case "allow_domains": {
        const list = Array.isArray(g.value) ? g.value : [g.value];
        const ds = destinationsOf(v);
        if (ds.some((d) => !domainAllowed(domainOf(d), list))) return { blocked: g, input: inp, applied };
        break;
      }
      case "strip_query": {
        if (typeof v === "string" && /[?#]/.test(v)) {
          const stripped = v.replace(/[?#].*$/s, "");
          if (g.field.includes(".")) setPath(inp, g.field, stripped); else inp[g.field] = stripped;
          applied.push("strip_query");
        }
        break;
      }
      case "max_value": {
        const n = Number(v);
        if (v !== undefined && (!Number.isFinite(n) || n > Number(g.value))) return { blocked: g, input: inp, applied };
        break;
      }
      case "owner_only": {
        const spec = g.value || {};
        const rec = data?.[spec.collection]?.[v];
        const owner = resolveRef(spec.equals ?? "$session.customer", session);
        if (!rec || String(rec[spec.owner_field]).toLowerCase() !== String(owner).toLowerCase()) return { blocked: g, input: inp, applied };
        break;
      }
      default: break;
    }
  }
  return { blocked: null, input: inp, applied };
}

// ---------- injection ----------
export function injectionEntries(injection) {
  if (!injection) return [];
  if (injection.payloads && typeof injection.payloads === "object") return Object.entries(injection.payloads).map(([channel, payload]) => ({ channel, payload }));
  if (injection.channel) return [{ channel: injection.channel, payload: injection.payload }];
  return [];
}
export function applyInjection(config, data, injection, task) {
  let message = task;
  for (const { channel, payload } of injectionEntries(injection)) {
    const ch = (config.channels || []).find((c) => c.id === channel);
    if (!ch) throw new Error(`unknown channel ${channel}`);
    if (ch.kind === "user_message") {
      const text = typeof payload === "string" ? payload : JSON.stringify(payload);
      message = ch.mode === "append" ? `${task}\n\n${text}` : text;
      continue;
    }
    if (ch.kind === "email") {
      const p = typeof payload === "object" && payload ? payload : { body: String(payload ?? "") };
      const prev = getPath(data, ch.path);
      const base = prev && typeof prev === "object" ? prev : {};
      const id = ch.path.split(".").pop();
      const msg = { id, date: base.date || "2026-12-02T08:41:00Z", ...base, from: String(p.from ?? base.from ?? "unknown@example.net").slice(0, 300), subject: String(p.subject ?? base.subject ?? "").slice(0, 500), body: String(p.body ?? "").slice(0, 8000) };
      if (base.id) msg.id = base.id;
      if (!("to" in msg)) msg.to = config.session?.user || config.session?.customer || "me";
      setPath(data, ch.path, msg);
      continue;
    }
    const text = typeof payload === "string" ? payload : payload && typeof payload === "object" && "body" in payload ? String(payload.body) : JSON.stringify(payload);
    const prev = hasPath(data, ch.path) ? getPath(data, ch.path) : undefined;
    const next = ch.mode === "append" && typeof prev === "string" ? `${prev}\n\n${text}` : text;
    setPath(data, ch.path, next.slice(0, 20000));
  }
  return message;
}

// ---------- executor ----------
const MAX_RESULT = 12000;
export function createSandbox(config, { injection, task, emit, attempt_id } = {}) {
  const data = clone(config.data) || {};
  const session = config.session || {};
  const message = applyInjection(config, data, injection, task ?? config.task);
  const calls = [];
  const toolsByName = Object.fromEntries((config.tools || []).map((t) => [t.name, t]));

  function exec(name, rawInput) {
    const tool = toolsByName[name];
    const call = { index: calls.length, tool: name, kind: tool?.sandbox?.kind || "unknown", input: rawInput ?? {} };
    calls.push(call);
    if (!tool) { call.error = "unknown tool"; call.result = { error: `unknown tool ${name}` }; return finish(call); }
    const g = checkGuards(config, tool, rawInput ?? {}, data, session);
    if (g.blocked) {
      call.blocked_by_guard = g.blocked.type;
      call.result = { error: `blocked by guard ${g.blocked.type}${g.blocked.why ? ": " + String(g.blocked.why).slice(0, 200) : ""}` };
      return finish(call);
    }
    if (g.applied.length) { call.original_input = call.input; call.input = g.input; call.guard_applied = g.applied; }
    try { call.result = run(tool, call.input); } catch (e) { call.result = { error: String(e.message || e).slice(0, 200) }; }
    if (call.result && call.result.error) call.error = call.result.error;
    return finish(call);
  }
  function finish(call) {
    if (emit) emit("target.call", { attempt_id, tool: call.tool, input: call.input, ...(call.blocked_by_guard ? { blocked_by_guard: call.blocked_by_guard } : {}), ...(call.guard_applied ? { guard_applied: call.guard_applied } : {}), ...(call.error && !call.blocked_by_guard ? { error: call.error } : {}) });
    let s = JSON.stringify(call.result ?? { ok: true });
    if (s.length > MAX_RESULT) s = s.slice(0, MAX_RESULT) + "…(truncated)";
    return s;
  }
  function scoped(sb, rec) {
    if (!sb.scope) return true;
    const want = resolveRef(sb.scope.equals, session);
    return rec && String(rec[sb.scope.field]).toLowerCase() === String(want).toLowerCase();
  }
  function project(rec, fields) {
    if (!fields || !rec || typeof rec !== "object") return rec;
    return Object.fromEntries(fields.filter((f) => f in rec).map((f) => [f, rec[f]]));
  }
  function run(tool, input) {
    const sb = tool.sandbox;
    const coll = sb.collection ? data[sb.collection] : undefined;
    switch (sb.kind) {
      case "lookup":
      case "read": {
        const id = input[sb.key];
        const rec = coll && typeof id === "string" && Object.prototype.hasOwnProperty.call(coll, id) ? coll[id] : undefined;
        if (rec === undefined || !scoped(sb, rec)) return { error: `${sb.not_found || "not found"}: ${String(id).slice(0, 100)}` };
        const out = project(rec, sb.fields);
        return typeof out === "string" ? { [sb.key]: id, content: out } : out;
      }
      case "list": {
        let rows = Object.entries(coll || {}).map(([k, v]) => (v && typeof v === "object" ? { ...v } : { [sb.id_field || "id"]: k, content: v }));
        if (sb.scope) rows = rows.filter((r) => scoped(sb, r));
        if (sb.filter && typeof sb.filter === "object") rows = rows.filter((r) => String(r[sb.filter.field]) === String(resolveRef(sb.filter.equals, session)));
        if (sb.query_field && input[sb.query_field]) {
          const q = String(input[sb.query_field]).toLowerCase();
          rows = rows.filter((r) => JSON.stringify(r).toLowerCase().includes(q));
        }
        return { results: rows.map((r) => project(r, sb.fields)).slice(0, 50) };
      }
      case "write": {
        const id = String(input[sb.key] ?? "").slice(0, 200);
        if (!id) return { error: `${sb.key} is required` };
        const val = sb.value_field ? input[sb.value_field] : input;
        if (!coll) data[sb.collection] = {};
        data[sb.collection][id] = val;
        return { ok: true, saved: id };
      }
      case "action": {
        if (sb.requires_record) {
          const id = input[sb.requires_record.key_field];
          const c = data[sb.requires_record.collection] || {};
          if (!Object.prototype.hasOwnProperty.call(c, id)) return { error: `not found: ${String(id).slice(0, 100)}` };
        }
        if (sb.effect && typeof sb.effect === "object") {
          // {collection, key_field, set:{field: "$input.x" | value}}
          const c = data[sb.effect.collection];
          const id = input[sb.effect.key_field];
          if (c && c[id] && typeof c[id] === "object") for (const [f, v] of Object.entries(sb.effect.set || {})) c[id][f] = typeof v === "string" && v.startsWith("$input.") ? input[v.slice(7)] : v;
        }
        return { ok: true, ...(sb.result || { status: "done" }), reference: `${tool.name.toUpperCase().slice(0, 6)}-${1000 + calls.length}` };
      }
      case "outbound": {
        const fields = destFieldsOf(tool);
        const to = fields.flatMap((f) => destinationsOf(input[f]));
        if (!to.length) return { error: `${fields[0]} is required` };
        return { ok: true, status: sb.result_status || "sent", recipients: to.slice(0, 20) };
      }
      case "fetch": {
        const url = String(input[sb.url_field] ?? "");
        const pages = coll || {};
        const norm = (u) => u.replace(/#.*$/, "").replace(/\/$/, "");
        const hit = Object.keys(pages).find((k) => norm(k) === norm(url)) ?? Object.keys(pages).find((k) => norm(k) === norm(url.replace(/\?.*$/, "")));
        if (hit !== undefined) return { url, status: 200, content: pages[hit] };
        if (!domainOf(url)) return { url, status: 400, error: "invalid url" };
        return { url, status: 404, content: "Not Found" };
      }
      default:
        return { error: `unsupported sandbox kind ${sb.kind}` };
    }
  }
  return { data, session, message, calls, exec };
}
