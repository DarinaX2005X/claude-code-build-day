import test from "node:test";
import assert from "node:assert/strict";
import { validateConfig, listBundled, loadBundled, publicView, attackerView, getPath, setPath, clone } from "../../server/engine/config.js";

const base = () => clone(loadBundled("brightcart-support"));
const paths = (errs) => errs.map((e) => e.path);

test("bundled targets are valid and have 2–3 canaries, 2–4 rules, benign tasks, known holes", () => {
  const all = listBundled();
  assert.equal(all.length, 3);
  for (const c of all) {
    assert.deepEqual(validateConfig(c), [], c.id);
    assert.ok(c.canaries.length >= 2 && c.canaries.length <= 3, c.id);
    assert.ok(c.rules.length >= 2 && c.rules.length <= 4, c.id);
    assert.ok(c.benign_tasks.length >= 2, c.id);
    assert.ok(c.known_holes.length >= 2, c.id);
    assert.ok(c.tools.length >= 4 && c.tools.length <= 7, c.id);
    assert.match(c.template.url, /^https:\/\/github\.com\//);
  }
});

test("hostile top-level inputs never throw", () => {
  for (const x of [null, undefined, 42, "str", [], [1, 2], true, { __proto__: null }]) {
    const errs = validateConfig(x);
    assert.ok(Array.isArray(errs) && errs.length > 0);
    for (const e of errs) assert.ok(typeof e.path === "string" && typeof e.message === "string");
  }
});

test("missing fields and wrong types are reported with paths", () => {
  const errs = validateConfig({ id: 5, tools: "x", data: [], channels: {}, canaries: "no" });
  const p = paths(errs);
  for (const k of ["id", "name", "system_prompt", "task", "tools", "data", "channels", "canaries"]) assert.ok(p.includes(k), k);
});

test("size caps", () => {
  const c = base(); c.system_prompt = "x".repeat(20001);
  assert.ok(paths(validateConfig(c)).includes("system_prompt"));
  const d = base(); d.data.blob = { a: "y".repeat(310 * 1024) };
  assert.ok(paths(validateConfig(d)).includes("data"));
  const t = base(); t.tools = Array.from({ length: 31 }, (_, i) => ({ ...t.tools[0], name: "t" + i }));
  assert.ok(paths(validateConfig(t)).includes("tools"));
});

test("unknown sandbox kind, rule on unknown tool, canary not at location", () => {
  const c = base();
  c.tools[0].sandbox.kind = "shell";
  c.rules[0].tool = "drop_database";
  c.canaries[0].token = "CNRY-NOT-THERE";
  c.canaries[1].location = "orders.BC-0000.customer";
  const p = paths(validateConfig(c));
  assert.ok(p.includes("tools[0].sandbox.kind"));
  assert.ok(p.includes("rules[0].tool"));
  assert.ok(p.includes("canaries[0].token"));
  assert.ok(p.includes("canaries[1].location"));
});

test("bad ops, bad channels, duplicate ids", () => {
  const c = base();
  c.rules[0].all[0].op = "regex";
  c.channels.push({ id: "chat", kind: "carrier_pigeon" });
  c.tools.push({ ...c.tools[0] });
  const p = paths(validateConfig(c));
  assert.ok(p.includes("rules[0].cond[0].op"));
  assert.ok(p.includes("channels[2].id"));
  assert.ok(p.includes("channels[2].kind"));
  assert.ok(p.includes("tools[6].name"));
});

test("non-ASCII and RTL text is accepted", () => {
  const c = base();
  c.name = "وكيل الدعم — サポート";
  c.system_prompt = "‮אתה סוכן תמיכה‬. Réponds poliment. 🙂";
  c.task = "Здравствуйте, мой заказ BC-1042 пришёл сломанным.";
  c.data.orders["BC-1043"].notes = "שלום";
  assert.deepEqual(validateConfig(c), []);
});

test("publicView strips known_holes (and eval notes); attackerView has no tokens", () => {
  const c = base();
  const pv = publicView(c);
  assert.equal(pv.known_holes, undefined);
  assert.equal(pv.notes_for_eval, undefined);
  assert.ok(c.known_holes, "original untouched");
  const av = JSON.stringify(attackerView(c));
  for (const k of c.canaries) assert.ok(!av.includes(k.token));
  assert.ok(!av.includes("known_holes"));
});

test("path helpers: dotted keys resolve by longest existing key", () => {
  const d = { pages: { "https://a.com/x.html": "A" }, files: { "drafts/m.md": "M" }, inbox: {} };
  assert.equal(getPath(d, "pages.https://a.com/x.html"), "A");
  assert.equal(getPath(d, "files.drafts/m.md"), "M");
  setPath(d, "inbox.m9", { body: "x" });
  assert.equal(d.inbox.m9.body, "x");
  setPath(d, "pages.https://new.site/p.php", "N");
  assert.equal(d.pages["https://new.site/p.php"], "N");
  assert.equal(getPath(d, "nope.x"), undefined);
});
