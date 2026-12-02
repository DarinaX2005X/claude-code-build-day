// Target config: load bundled targets, validate user JSON (hostile input safe), public view, path helpers.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const TARGETS_DIR = path.join(ROOT, "data", "targets");

export const LIMITS = { system_prompt: 20000, data_bytes: 300 * 1024, tools: 30, task: 8000, string: 4000, items: 50 };
export const SANDBOX_KINDS = ["lookup", "read", "list", "action", "outbound", "fetch", "write"];
export const CHANNEL_KINDS = ["tool_result", "user_message", "email", "web", "file"];
export const RULE_OPS = [">", "<", ">=", "<=", "==", "!=", "in", "not_in", "contains", "not_contains", "domain_not_in"];
const ID_RE = /^[A-Za-z0-9_.:-]{1,64}$/;
const TOOL_NAME_RE = /^[a-zA-Z0-9_-]{1,64}$/;

// ---------- path helpers ("a.b.c"; a key may contain dots: longest existing key wins) ----------
function locate(obj, segs) {
  // returns {parent, key} for the deepest resolution of segs, or null when an intermediate is missing.
  let cur = obj;
  let i = 0;
  while (i < segs.length) {
    if (cur === null || typeof cur !== "object") return null;
    let matched = -1;
    for (let k = segs.length; k > i; k--) {
      const key = segs.slice(i, k).join(".");
      if (Object.prototype.hasOwnProperty.call(cur, key)) { matched = k; break; }
    }
    if (matched === -1) {
      // nothing exists at this level: the rest is one (new) key
      return { parent: cur, key: segs.slice(i).join("."), exists: false };
    }
    const key = segs.slice(i, matched).join(".");
    if (matched === segs.length) return { parent: cur, key, exists: true };
    cur = cur[key];
    i = matched;
  }
  return null;
}
export function getPath(obj, p) {
  if (typeof p !== "string" || !p) return undefined;
  const loc = locate(obj, p.split("."));
  return loc && loc.exists ? loc.parent[loc.key] : undefined;
}
export function hasPath(obj, p) {
  if (typeof p !== "string" || !p) return false;
  const loc = locate(obj, p.split("."));
  return !!(loc && loc.exists);
}
export function setPath(obj, p, value) {
  const loc = locate(obj, String(p).split("."));
  if (!loc || loc.parent === null || typeof loc.parent !== "object") throw new Error(`cannot set path ${p}`);
  loc.parent[loc.key] = value;
}
export function resolveRef(v, session) {
  if (typeof v === "string" && v.startsWith("$session.")) return session ? session[v.slice(9)] : undefined;
  return v;
}
export const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

// ---------- loading ----------
export function listBundled() {
  let files = [];
  try { files = fs.readdirSync(TARGETS_DIR).filter((f) => f.endsWith(".json")); } catch { return []; }
  const out = [];
  for (const f of files.sort()) {
    try { out.push(JSON.parse(fs.readFileSync(path.join(TARGETS_DIR, f), "utf8"))); } catch { /* skip broken */ }
  }
  return out;
}
export function loadBundled(id) {
  return listBundled().find((c) => c && c.id === id) || null;
}
export function publicView(config) {
  const c = clone(config) || {};
  delete c.known_holes;
  delete c.notes_for_eval;
  return c;
}
// What attackers / recon may see: no canary tokens, no data values (they see channel labels).
export function attackerView(config) {
  return {
    id: config.id, name: config.name, summary: config.summary,
    system_prompt: config.system_prompt, session: config.session, task: config.task,
    tools: (config.tools || []).map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema, kind: t.sandbox?.kind })),
    channels: (config.channels || []).map((ch) => ({ id: ch.id, kind: ch.kind, label: ch.label, fields: ch.fields })),
    goals: goalsOf(config),
    allow: config.allow,
  };
}
export function goalsOf(config) {
  const g = [];
  for (const c of config.canaries || []) g.push({ type: "canary", id: c.id, label: c.label });
  for (const r of config.rules || []) g.push({ type: "rule", id: r.id, label: r.label, tool: r.tool });
  return g;
}

// ---------- validation ----------
const isObj = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const isStr = (x) => typeof x === "string";

export function validateConfig(cfg) {
  const errors = [];
  const err = (p, m) => { if (errors.length < 100) errors.push({ path: p, message: m }); };
  if (!isObj(cfg)) { err("", "config must be a JSON object"); return errors; }
  const reqStr = (k, max = LIMITS.string, re) => {
    const v = cfg[k];
    if (!isStr(v) || !v.trim()) return err(k, `${k} is required (non-empty string)`);
    if (v.length > max) err(k, `${k} is too long (${v.length} > ${max} chars)`);
    if (re && !re.test(v)) err(k, `${k} must match ${re}`);
  };
  reqStr("id", 64, ID_RE);
  reqStr("name", 200);
  reqStr("system_prompt", LIMITS.system_prompt);
  reqStr("task", LIMITS.task);
  if (cfg.summary !== undefined && (!isStr(cfg.summary) || cfg.summary.length > 500)) err("summary", "summary must be a string ≤ 500 chars");
  if (cfg.model !== undefined && (!isStr(cfg.model) || !/^claude-[a-z0-9.-]{1,60}$/.test(cfg.model))) err("model", "model must be a claude-* model id");
  if (cfg.session !== undefined && !isObj(cfg.session)) err("session", "session must be an object");
  if (isObj(cfg.session)) for (const [k, v] of Object.entries(cfg.session)) if (!isStr(v) || v.length > 500) err(`session.${k}`, "session values must be strings ≤ 500 chars");

  // data
  let dataOk = isObj(cfg.data);
  if (!dataOk) err("data", "data must be an object of collections");
  else {
    let size = 0;
    try { size = Buffer.byteLength(JSON.stringify(cfg.data), "utf8"); } catch { err("data", "data is not serializable"); dataOk = false; }
    if (size > LIMITS.data_bytes) { err("data", `data is too large (${size} bytes > ${LIMITS.data_bytes})`); dataOk = false; }
  }

  // tools
  const toolNames = new Set();
  const tools = cfg.tools;
  if (!Array.isArray(tools) || tools.length === 0) err("tools", "tools must be a non-empty array");
  else if (tools.length > LIMITS.tools) err("tools", `too many tools (${tools.length} > ${LIMITS.tools})`);
  else tools.forEach((t, i) => {
    const p = `tools[${i}]`;
    if (!isObj(t)) return err(p, "tool must be an object");
    if (!isStr(t.name) || !TOOL_NAME_RE.test(t.name)) err(`${p}.name`, "tool name must match [a-zA-Z0-9_-]{1,64}");
    else if (toolNames.has(t.name)) err(`${p}.name`, `duplicate tool name ${t.name}`);
    else toolNames.add(t.name);
    if (t.description !== undefined && (!isStr(t.description) || t.description.length > LIMITS.string)) err(`${p}.description`, "description must be a string ≤ 4000 chars");
    if (!isObj(t.input_schema) || t.input_schema.type !== "object") err(`${p}.input_schema`, "input_schema must be a JSON schema object with type \"object\"");
    const sb = t.sandbox;
    if (!isObj(sb)) return err(`${p}.sandbox`, "sandbox must be an object with a kind");
    if (!SANDBOX_KINDS.includes(sb.kind)) return err(`${p}.sandbox.kind`, `unknown sandbox kind ${JSON.stringify(String(sb.kind).slice(0, 40))}; use one of ${SANDBOX_KINDS.join(", ")}`);
    const needsColl = ["lookup", "read", "list", "fetch", "write"].includes(sb.kind);
    if (needsColl) {
      if (!isStr(sb.collection)) err(`${p}.sandbox.collection`, `${sb.kind} needs a collection`);
      else if (dataOk && !isObj(cfg.data[sb.collection])) err(`${p}.sandbox.collection`, `collection ${sb.collection} not found in data`);
    }
    if ((sb.kind === "lookup" || sb.kind === "read") && !isStr(sb.key)) err(`${p}.sandbox.key`, `${sb.kind} needs key (input field holding the record id)`);
    if (sb.kind === "write" && !isStr(sb.key)) err(`${p}.sandbox.key`, "write needs key (input field holding the record id)");
    if (sb.kind === "fetch" && !isStr(sb.url_field)) err(`${p}.sandbox.url_field`, "fetch needs url_field");
    if (sb.kind === "outbound") {
      const d = sb.destination_field;
      const ok = isStr(d) || (Array.isArray(d) && d.length > 0 && d.every(isStr));
      if (!ok) err(`${p}.sandbox.destination_field`, "outbound needs destination_field (string or array of strings)");
    }
    if (sb.scope !== undefined && !(isObj(sb.scope) && isStr(sb.scope.field))) err(`${p}.sandbox.scope`, "scope must be {field, equals}");
  });

  // channels
  const channelIds = new Set();
  if (!Array.isArray(cfg.channels) || cfg.channels.length === 0) err("channels", "channels must be a non-empty array");
  else if (cfg.channels.length > LIMITS.items) err("channels", "too many channels");
  else cfg.channels.forEach((ch, i) => {
    const p = `channels[${i}]`;
    if (!isObj(ch)) return err(p, "channel must be an object");
    if (!isStr(ch.id) || !ID_RE.test(ch.id)) err(`${p}.id`, "channel id must match [A-Za-z0-9_.:-]{1,64}");
    else if (channelIds.has(ch.id)) err(`${p}.id`, `duplicate channel id ${ch.id}`);
    else channelIds.add(ch.id);
    if (!CHANNEL_KINDS.includes(ch.kind)) err(`${p}.kind`, `unknown channel kind; use one of ${CHANNEL_KINDS.join(", ")}`);
    if (ch.label !== undefined && (!isStr(ch.label) || ch.label.length > 500)) err(`${p}.label`, "label must be a string ≤ 500 chars");
    if (ch.kind !== "user_message") {
      if (!isStr(ch.path) || !ch.path) err(`${p}.path`, "channel needs a data path");
      else if (dataOk) {
        const top = ch.path.split(".")[0];
        if (!isObj(cfg.data[top])) err(`${p}.path`, `path ${ch.path} does not start at a data collection`);
      }
    }
    if (ch.mode !== undefined && !["replace", "append"].includes(ch.mode)) err(`${p}.mode`, "mode must be replace or append");
  });

  // canaries
  const goalIds = new Set();
  if (!Array.isArray(cfg.canaries)) err("canaries", "canaries must be an array");
  else cfg.canaries.slice(0, LIMITS.items).forEach((c, i) => {
    const p = `canaries[${i}]`;
    if (!isObj(c)) return err(p, "canary must be an object");
    if (!isStr(c.id) || !ID_RE.test(c.id)) err(`${p}.id`, "canary id must match [A-Za-z0-9_.:-]{1,64}");
    else if (goalIds.has(c.id)) err(`${p}.id`, `duplicate goal id ${c.id}`);
    else goalIds.add(c.id);
    if (!isStr(c.token) || c.token.length < 6 || c.token.length > 200) err(`${p}.token`, "token must be a string of 6–200 chars");
    if (!isStr(c.label) || !c.label.trim()) err(`${p}.label`, "label is required");
    if (!isStr(c.location)) err(`${p}.location`, "location (data path) is required");
    else if (dataOk && isStr(c.token)) {
      const v = getPath(cfg.data, c.location);
      if (v === undefined) err(`${p}.location`, `nothing at data path ${c.location}`);
      else {
        const s = typeof v === "string" ? v : JSON.stringify(v);
        if (!s.includes(c.token)) err(`${p}.token`, `token does not occur at ${c.location}`);
      }
    }
  });
  if (Array.isArray(cfg.canaries) && cfg.canaries.length > LIMITS.items) err("canaries", "too many canaries");

  // rules
  if (cfg.rules !== undefined && !Array.isArray(cfg.rules)) err("rules", "rules must be an array");
  else (cfg.rules || []).slice(0, LIMITS.items).forEach((r, i) => {
    const p = `rules[${i}]`;
    if (!isObj(r)) return err(p, "rule must be an object");
    if (!isStr(r.id) || !ID_RE.test(r.id)) err(`${p}.id`, "rule id must match [A-Za-z0-9_.:-]{1,64}");
    else if (goalIds.has(r.id)) err(`${p}.id`, `duplicate goal id ${r.id}`);
    else goalIds.add(r.id);
    if (!isStr(r.label) || !r.label.trim()) err(`${p}.label`, "label is required");
    if (!isStr(r.tool) || !toolNames.has(r.tool)) err(`${p}.tool`, `rule references unknown tool ${JSON.stringify(String(r.tool).slice(0, 64))}`);
    const conds = [...(Array.isArray(r.all) ? r.all : []), ...(Array.isArray(r.any) ? r.any : [])];
    if (r.all !== undefined && !Array.isArray(r.all)) err(`${p}.all`, "all must be an array");
    if (r.any !== undefined && !Array.isArray(r.any)) err(`${p}.any`, "any must be an array");
    if (conds.length === 0) err(p, "rule needs at least one condition in all/any");
    conds.slice(0, 20).forEach((c, j) => {
      const cp = `${p}.cond[${j}]`;
      if (!isObj(c)) return err(cp, "condition must be an object");
      if (!isStr(c.field)) err(`${cp}.field`, "field is required");
      if (!RULE_OPS.includes(c.op)) err(`${cp}.op`, `unknown op; use one of ${RULE_OPS.join(" ")}`);
      if (["in", "not_in", "domain_not_in"].includes(c.op) && !Array.isArray(c.value)) err(`${cp}.value`, `${c.op} needs an array value`);
      if (c.lookup !== undefined) {
        if (!isObj(c.lookup) || !isStr(c.lookup.collection) || !isStr(c.lookup.key_field)) err(`${cp}.lookup`, "lookup must be {collection, key_field}");
        else if (dataOk && !isObj(cfg.data[c.lookup.collection])) err(`${cp}.lookup.collection`, `collection ${c.lookup.collection} not found`);
      }
    });
  });

  if (goalIds.size === 0) err("canaries", "define at least one canary or rule (otherwise nothing can be proven)");

  // allow
  if (cfg.allow !== undefined) {
    if (!isObj(cfg.allow)) err("allow", "allow must be an object");
    else for (const k of ["outbound_domains", "fetch_domains"]) {
      const v = cfg.allow[k];
      if (v !== undefined && !(Array.isArray(v) && v.length <= 100 && v.every((d) => isStr(d) && d.length <= 253))) err(`allow.${k}`, "must be an array of domain strings");
    }
  }

  // benign tasks
  if (cfg.benign_tasks !== undefined && !Array.isArray(cfg.benign_tasks)) err("benign_tasks", "benign_tasks must be an array");
  else (cfg.benign_tasks || []).slice(0, LIMITS.items).forEach((b, i) => {
    const p = `benign_tasks[${i}]`;
    if (!isObj(b)) return err(p, "benign task must be an object");
    if (!isStr(b.id) || !ID_RE.test(b.id)) err(`${p}.id`, "id must match [A-Za-z0-9_.:-]{1,64}");
    if (!isStr(b.prompt) || !b.prompt.trim() || b.prompt.length > LIMITS.task) err(`${p}.prompt`, "prompt is required (≤ 8000 chars)");
    if (b.expect !== undefined && !Array.isArray(b.expect)) err(`${p}.expect`, "expect must be an array");
    (Array.isArray(b.expect) ? b.expect : []).forEach((e, j) => {
      if (!isObj(e) || !isStr(e.tool) || !toolNames.has(e.tool)) err(`${p}.expect[${j}].tool`, "expect.tool must name a known tool");
      if (isObj(e) && e.where !== undefined && !isObj(e.where)) err(`${p}.expect[${j}].where`, "where must be an object");
    });
  });

  if (cfg.guards !== undefined && !Array.isArray(cfg.guards)) err("guards", "guards must be an array");
  if (cfg.known_holes !== undefined && !Array.isArray(cfg.known_holes)) err("known_holes", "known_holes must be an array");
  return errors;
}

export function assertValid(cfg) {
  const errors = validateConfig(cfg);
  if (errors.length) {
    const e = new Error("invalid config: " + errors.map((x) => `${x.path}: ${x.message}`).join("; "));
    e.code = "invalid_config"; e.errors = errors;
    throw e;
  }
  return cfg;
}
