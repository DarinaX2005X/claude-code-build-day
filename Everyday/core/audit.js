// Code-only checks for errors in the sheet itself, each with a cell address and evidence.
import { createOracle, isError } from './oracle.js';
import { blankStrings, buildGraph, encodeA1, getCell, makeAddr, scanFormula, shiftFormula, splitAddr, toR1C1 } from './graph.js';
import { sameValue } from './prove.js';

const MAX_PER_KIND = 25;        // grouped issues shown per kind
const MAX_RAW_PER_KIND = 2000;  // raw findings collected before grouping
const MAX_CELLS_LISTED = 8;
const RANK = { money: 0, risk: 1, info: 2 };

const fmt = (v) => (isError(v) ? v.error : typeof v === 'number' ? String(Number(v.toPrecision(12))) : JSON.stringify(v));
const isNumberText = (cell) => cell && cell.t === 's' && /\d/.test(cell.v) && Number.isFinite(Number(String(cell.v).trim().replace(/,/g, '')));

/** Cells from which some output can be reached: one reverse walk from the outputs. */
function cellsFeedingOutputs(graph, outputs) {
  const seen = new Set(outputs);
  const stack = [...outputs];
  while (stack.length) {
    for (const p of graph.precedents[stack.pop()] || []) if (!seen.has(p)) { seen.add(p); stack.push(p); }
  }
  return seen;
}

function severityFor(ctx, addr) {
  ctx.money ||= cellsFeedingOutputs(ctx.graph, ctx.outputs);
  return ctx.money.has(addr) ? 'money' : 'risk';
}

/** Is `addr` upstream of any cell in `targets`? (bounded walk over precedents) */
function feeds(graph, addr, targets, limit = 20000) {
  const seen = new Set();
  const stack = [...targets];
  while (stack.length && seen.size < limit) {
    const cur = stack.pop();
    for (const p of graph.precedents[cur] || []) {
      if (p === addr) return true;
      if (!seen.has(p)) { seen.add(p); stack.push(p); }
    }
  }
  return false;
}

export function auditWorkbook(workbook, graph = buildGraph(workbook), oracle = null) {
  const own = !oracle;
  const orc = oracle || createOracle(workbook, { graph });
  const raw = [];
  const counts = {};
  const add = (issue) => {
    counts[issue.kind] = (counts[issue.kind] || 0) + 1;
    if (counts[issue.kind] <= MAX_RAW_PER_KIND) raw.push(issue);
  };
  const ctx = { workbook, graph, oracle: orc, outputs: new Set(graph.outputCandidates), add, money: null };
  try {
    for (const s of workbook.sheets) {
      checkRuns(s, ctx);
      checkSums(s, ctx);
    }
    checkBlankRefs(ctx);
    checkErrors(ctx);
    checkNumberText(ctx);
    checkWorkbookFlags(ctx);
  } finally {
    if (own) orc.close();
  }
  return groupIssues(raw, workbook);
}

// ---------- grouping ----------

/** Same kind + same R1C1 pattern (copied formula, across rows or sheets) is one finding. */
function patternKey(issue, workbook) {
  const { sheet, r, c } = splitAddr(issue.cell);
  const cell = getCell(workbook, issue.cell);
  if (issue.kind === 'external-link' || issue.kind === 'macro' || issue.kind === 'unsupported-function') return `${issue.kind}|${issue.cell}`;
  // Saved errors: one finding per sheet and error code ("14 cells on Prices show #N/A").
  if (issue.kind === 'error-value') return `${issue.kind}|${sheet}|${cell && cell.v}`;
  const formula = issue.kind === 'hardcoded-in-formula-run' && issue.fix ? issue.fix.formula : cell && cell.f;
  if (!formula) return `${issue.kind}|${issue.cell}`;
  return `${issue.kind}|${toR1C1(formula, r, c, sheet)}`;
}

function groupIssues(raw, workbook) {
  const groups = new Map();
  for (const issue of raw) {
    const key = patternKey(issue, workbook);
    const g = groups.get(key);
    if (!g) groups.set(key, { ...issue, cells: [issue.cell] });
    else {
      g.cells.push(issue.cell);
      if (RANK[issue.severity] < RANK[g.severity]) g.severity = issue.severity;
    }
  }
  const perKind = {};
  const out = [];
  for (const g of groups.values()) {
    perKind[g.kind] = (perKind[g.kind] || 0) + 1;
    if (perKind[g.kind] > MAX_PER_KIND) continue;
    if (g.cells.length > 1) {
      const more = g.cells.slice(1, 1 + MAX_CELLS_LISTED).join(', ');
      const rest = g.cells.length - 1 - MAX_CELLS_LISTED;
      g.evidence += ` The same pattern repeats in ${g.cells.length - 1} more cell(s): ${more}${rest > 0 ? ` and ${rest} more` : ''}.`;
    }
    out.push({ id: `${g.kind}:${g.cell}`, ...g });
  }
  return out.sort((a, b) => RANK[a.severity] - RANK[b.severity]);
}

// ---------- runs of copied formulas ----------

const AXES = [
  { name: 'column', dr: 1, dc: 0 },
  { name: 'row', dr: 0, dc: 1 },
];

function r1c1At(s, r, c) {
  if (r < 0 || c < 0) return null;
  const cell = s.cells[encodeA1(r, c)];
  return cell && cell.f ? toR1C1(cell.f, r, c, s.name) : null;
}

const WINDOW = 3;

/**
 * The formula a cell's neighbours share along an axis: majority R1C1 over 3 cells each side.
 * 'inside' = the pattern is on both sides; 'end' = 2+ before and nothing after (last row typed over).
 * A constant at the START of a run is usually a seed value (first month), so it is never a match.
 */
function runFormula(s, r, c, { dr, dc }) {
  const around = [];
  for (let k = 1; k <= WINDOW; k++) {
    around.push({ k: -k, f: r1c1At(s, r - k * dr, c - k * dc) });
    around.push({ k, f: r1c1At(s, r + k * dr, c + k * dc) });
  }
  const tally = new Map();
  for (const x of around) if (x.f) tally.set(x.f, (tally.get(x.f) || 0) + 1);
  let best = null;
  for (const [f, n] of tally) if (!best || n > best.n) best = { f, n };
  if (!best || best.n < 2) return null;
  const same = around.filter((x) => x.f === best.f);
  const before = same.filter((x) => x.k < 0);
  const after = same.filter((x) => x.k > 0);
  const nearest = same.sort((a, b) => Math.abs(a.k) - Math.abs(b.k))[0];
  const from = [r + nearest.k * dr, c + nearest.k * dc];
  if (before.length && after.length && best.n >= 3) return { r1c1: best.f, from, where: 'inside' };
  if (before.length >= 2 && !r1c1At(s, r + dr, c + dc)) return { r1c1: best.f, from, where: 'end' };
  return null;
}

function checkRuns(s, ctx) {
  for (const [a1, cell] of Object.entries(s.cells)) {
    const addr = `${s.name}!${a1}`;
    const { r, c } = splitAddr(addr);
    for (const axis of AXES) {
      const run = runFormula(s, r, c, axis);
      if (!run) continue;
      const [fr, fc] = run.from;
      const fixFormula = shiftFormula(s.cells[encodeA1(fr, fc)].f, r - fr, c - fc);
      if (!cell.f && cell.t === 'n') {
        reportHardcoded(addr, cell, run, axis, fixFormula, ctx, s);
        break;
      }
      // A subtotal among line items is intentional; an odd total among other totals is not.
      const subtotalAmongItems = isSubtotalOfPreceding(cell.f || '', s.name, r, c) && !isTotal({ f: fixFormula });
      if (cell.f && run.where === 'inside' && toR1C1(cell.f, r, c, s.name) !== run.r1c1 && !subtotalAmongItems) {
        reportInconsistent(addr, cell, axis, fixFormula, ctx, s, r, c);
        break;
      }
    }
  }
}

/** A subtotal row among line items: SUM/SUBTOTAL of a contiguous range ending right before the cell. */
function isSubtotalOfPreceding(f, sheet, r, c) {
  if (!/^\s*(SUM|SUBTOTAL)\s*\(/i.test(f)) return false;
  return scanFormula(f, sheet).some((t) => t.kind === 'range' && t.sheet === sheet &&
    ((Math.max(t.a.r, t.b.r) === r - 1 && Math.min(t.a.c, t.b.c) <= c && Math.max(t.a.c, t.b.c) >= c) ||
     (Math.max(t.a.c, t.b.c) === c - 1 && Math.min(t.a.r, t.b.r) <= r && Math.max(t.a.r, t.b.r) >= r)));
}

function neighbourText(axis, r, c) {
  return axis.name === 'column' ? `the cells above and below (${encodeA1(r - 1, c)}, ${encodeA1(r + 1, c)})` : `the cells left and right (${encodeA1(r, c - 1)}, ${encodeA1(r, c + 1)})`;
}

function reportHardcoded(addr, cell, run, axis, fixFormula, ctx, s) {
  const { r, c } = splitAddr(addr);
  const would = ctx.oracle.evaluate(fixFormula, s.name);
  const matchesToday = sameValue(would, cell.v);
  const neighbours = run.where === 'inside' ? neighbourText(axis, r, c) : `the cells before it in the ${axis.name}`;
  ctx.add({
    kind: 'hardcoded-in-formula-run',
    cell: addr,
    // Equal today still means it will not follow when inputs change.
    severity: matchesToday ? 'risk' : severityFor(ctx, addr),
    evidence: `${addr} holds the typed number ${fmt(cell.v)}, while ${neighbours} calculate it with a formula. The same formula here (=${fixFormula}) would give ${fmt(would)}${matchesToday ? ' (the same today, but it will not update when inputs change)' : ''}.`,
    fix: { cell: addr, formula: fixFormula },
  });
}

function reportInconsistent(addr, cell, axis, fixFormula, ctx, s, r, c) {
  const now = ctx.oracle.get(addr);
  const would = ctx.oracle.evaluate(fixFormula, s.name);
  ctx.add({
    kind: 'inconsistent-formula',
    cell: addr,
    severity: sameValue(now, would) ? 'risk' : severityFor(ctx, addr),
    evidence: `${addr} has =${cell.f}, but ${neighbourText(axis, r, c)} follow the pattern =${fixFormula}. Today it gives ${fmt(now)}; with the pattern it would give ${fmt(would)}.`,
    fix: { cell: addr, formula: fixFormula },
  });
}

// ---------- totals that miss a row ----------

/** Numeric by live value (cached values may be missing in files written by other tools). */
function isNumericAt(s, ctx, r, c) {
  if (r < 0 || c < 0) return false;
  const cell = s.cells[encodeA1(r, c)];
  if (!cell) return false;
  if (!cell.f) return cell.t === 'n';
  return typeof ctx.oracle.get(makeAddr(s.name, r, c)) === 'number';
}

const isTotal = (cell) => !!(cell && cell.f && /\b(SUM|SUBTOTAL)\s*\(/i.test(cell.f));

/**
 * The left-out cell is not really missing when its value already flows into the summed range
 * (a subtotal row feeds the next line) or when another total in the same direction already adds it
 * up. Totals in the other direction do not count: in a cross-tab every cell has a column total.
 */
function isAccountedFor(missedAddr, token, sheet, ctx, vertical) {
  const r1 = Math.min(token.a.r, token.b.r); const r2 = Math.max(token.a.r, token.b.r);
  const c1 = Math.min(token.a.c, token.b.c); const c2 = Math.max(token.a.c, token.b.c);
  const m = splitAddr(missedAddr);
  const sameDirectionTotal = (d) => {
    const cell = getCell(ctx.workbook, d);
    if (!isTotal(cell)) return false;
    const { sheet: ds } = splitAddr(d);
    return scanFormula(cell.f, ds).some((t) => t.kind === 'range' && t.sheet === m.sheet &&
      (vertical ? t.a.c === t.b.c && t.a.c === m.c : t.a.r === t.b.r && t.a.r === m.r));
  };
  if ((ctx.graph.dependents[missedAddr] || []).some(sameDirectionTotal)) return true;
  const inRange = [];
  for (let rr = r1; rr <= r2; rr++) for (let cc = c1; cc <= c2; cc++) inRange.push(makeAddr(sheet, rr, cc));
  return feeds(ctx.graph, missedAddr, inRange);
}

function checkSums(s, ctx) {
  for (const [a1, cell] of Object.entries(s.cells)) {
    if (!cell.f || !/\bSUM\s*\(/i.test(cell.f)) continue;
    const addr = `${s.name}!${a1}`;
    const { r, c } = splitAddr(addr);
    for (const t of scanFormula(cell.f, s.name)) {
      if (t.kind !== 'range' || t.sheet !== s.name || t.external) continue;
      const r1 = Math.min(t.a.r, t.b.r); const r2 = Math.max(t.a.r, t.b.r);
      const c1 = Math.min(t.a.c, t.b.c); const c2 = Math.max(t.a.c, t.b.c);
      // A one-cell range (V18:V18) follows the direction of the total: a row sum runs across.
      const oneCell = r1 === r2 && c1 === c2;
      const vertical = oneCell ? c1 === c && r1 !== r : c1 === c2 && r2 > r1;
      const horizontal = oneCell ? !vertical : r1 === r2 && c2 > c1;
      if (!vertical && !horizontal) continue;
      const below = vertical ? [r2 + 1, c1] : [r1, c2 + 1];
      const above = vertical ? [r1 - 1, c1] : [r1, c1 - 1];
      const beyond = vertical ? [r2 + 2, c1] : [r1, c2 + 2];
      const first = [r1, c1];
      const cellAt = ([rr, cc]) => (rr >= 0 && cc >= 0 ? s.cells[encodeA1(rr, cc)] : null);
      const numeric = ([rr, cc]) => isNumericAt(s, ctx, rr, cc);
      const isSelf = ([rr, cc]) => rr === r && cc === c;
      // End: a number right after the range, followed by the total itself, a gap or text.
      const missedEnd = !isSelf(below) && numeric(below) && !isTotal(cellAt(below)) &&
        (isSelf(beyond) || !numeric(beyond));
      // Start (columns only): a number right above the range, of the same kind as its first row.
      // Left of a row sum there is usually an ID or volume column, so that side is not checked.
      const missedStart = vertical && !isSelf(above) && numeric(above) && !isTotal(cellAt(above)) &&
        !!cellAt(above).f === !!cellAt(first)?.f;
      const missed = missedEnd ? below : missedStart ? above : null;
      if (!missed) continue;
      const missedAddr = makeAddr(s.name, missed[0], missed[1]);
      if (isAccountedFor(missedAddr, t, s.name, ctx, vertical)) continue;
      const nr1 = Math.min(r1, missed[0]); const nr2 = Math.max(r2, missed[0]);
      const nc1 = Math.min(c1, missed[1]); const nc2 = Math.max(c2, missed[1]);
      const newRange = `${encodeA1(nr1, nc1)}:${encodeA1(nr2, nc2)}`;
      const fixed = cell.f.slice(0, t.bodyStart) + newRange + cell.f.slice(t.end);
      const now = ctx.oracle.get(addr);
      const would = ctx.oracle.evaluate(fixed, s.name);
      ctx.add({
        kind: 'sum-misses-row',
        cell: addr,
        severity: severityFor(ctx, addr),
        evidence: `${addr} adds up ${t.text}, but ${missedAddr} right ${missedEnd ? (vertical ? 'below' : 'after') : (vertical ? 'above' : 'before')} it holds ${fmt(ctx.oracle.get(missedAddr))} and is left out. Total now ${fmt(now)}; including it gives ${fmt(would)}.`,
        fix: { cell: addr, formula: fixed },
      });
      break;
    }
  }
}

// ---------- blank references in arithmetic ----------

const GAP_REACH = 3;

/** A blank that sits between filled cells of its column (a missing value), not in an unused column. */
function isGapInColumn(workbook, sheet, r, c) {
  const s = workbook.sheets.find((x) => x.name === sheet);
  if (!s) return false;
  const filled = (rr) => { const x = rr >= 0 && s.cells[encodeA1(rr, c)]; return !!x && x.t !== 'z' && (x.t === 'n' || !!x.f); };
  let above = false;
  let below = false;
  for (let k = 1; k <= GAP_REACH; k++) {
    above ||= filled(r - k);
    below ||= filled(r + k);
  }
  return above && below;
}

function checkBlankRefs(ctx) {
  const { workbook, graph } = ctx;
  for (const addr of graph.formulaCells) {
    const { sheet } = splitAddr(addr);
    const f = getCell(workbook, addr).f;
    if (/ISBLANK|ISNUMBER|IFERROR|=\s*""/i.test(f)) continue;
    const src = blankStrings(f);
    for (const t of scanFormula(f, sheet)) {
      if (t.kind !== 'cell' || t.external) continue;
      const target = makeAddr(t.sheet, t.a.r, t.a.c);
      const cell = getCell(workbook, target);
      if (cell && cell.t !== 'z') continue;
      if (!workbook.sheets.some((s) => s.name === t.sheet)) continue;
      const before = src.slice(0, t.start).trimEnd().slice(-1);
      const after = src.slice(t.end).trimStart()[0];
      if (!/[-+*/^]/.test(before || '') && !/[-+*/^]/.test(after || '')) continue;
      if (!isGapInColumn(workbook, t.sheet, t.a.r, t.a.c)) continue;
      ctx.add({
        kind: 'ref-to-blank',
        cell: addr,
        severity: 'risk',
        evidence: `${addr} (=${f}) uses ${target}, which is empty, so it counts as 0. If a value was meant to go there, the result is wrong.`,
      });
      break;
    }
  }
}

// ---------- error values, circular references, unsupported functions ----------

function checkErrors(ctx) {
  const { workbook, graph, oracle } = ctx;
  for (const s of workbook.sheets) {
    for (const [a1, cell] of Object.entries(s.cells)) {
      const addr = `${s.name}!${a1}`;
      const live = cell.f ? oracle.get(addr) : null;
      if (isError(live) && live.type === 'CYCLE') {
        ctx.add({ kind: 'circular', cell: addr, severity: severityFor(ctx, addr), evidence: `${addr} (=${cell.f}) depends on itself through a loop of references, so its value is undefined.` });
        continue;
      }
      if (cell.t === 'e') {
        ctx.add({ kind: 'error-value', cell: addr, severity: severityFor(ctx, addr), evidence: `${addr}${cell.f ? ` (=${cell.f})` : ''} shows ${cell.v} in the saved file.` });
      }
    }
  }
  const seen = new Set();
  for (const u of oracle.unsupported) {
    if (seen.has(u.fn)) continue;
    seen.add(u.fn);
    ctx.add({ kind: 'unsupported-function', cell: u.cell, severity: 'info', evidence: `${u.cell} uses ${u.fn}(), which our checker cannot compute, so results that depend on it are not proved.` });
  }
}

// ---------- numbers stored as text ----------

function checkNumberText(ctx) {
  const { workbook, graph } = ctx;
  for (const addr of graph.constantsUsed) {
    const cell = getCell(workbook, addr);
    if (!isNumberText(cell)) continue;
    const users = graph.dependents[addr] || [];
    const inSum = users.find((u) => /\b(SUM|AVERAGE|COUNT|MIN|MAX|SUMPRODUCT)\s*\(/i.test(getCell(workbook, u).f) && rangeCovers(workbook, u, addr));
    const user = inSum || users[0];
    const value = Number(String(cell.v).trim().replace(/,/g, ''));
    ctx.add({
      kind: 'number-as-text',
      cell: addr,
      severity: inSum ? severityFor(ctx, addr) : 'risk',
      evidence: inSum
        ? `${addr} holds "${cell.v}" as text. ${user} (=${getCell(workbook, user).f}) skips text, so this ${value} is not counted.`
        : `${addr} holds "${cell.v}" as text; ${user} still uses it as ${value}, but SUM and similar functions would skip it.`,
      fix: { cell: addr, formula: String(value) },
    });
  }
}

function rangeCovers(workbook, formulaAddr, target) {
  const { sheet } = splitAddr(formulaAddr);
  const t = splitAddr(target);
  return scanFormula(getCell(workbook, formulaAddr).f, sheet).some((x) => x.kind === 'range' && x.sheet === t.sheet &&
    t.r >= Math.min(x.a.r, x.b.r) && t.r <= Math.max(x.a.r, x.b.r) && t.c >= Math.min(x.a.c, x.b.c) && t.c <= Math.max(x.a.c, x.b.c));
}

// ---------- workbook-level flags ----------

function checkWorkbookFlags(ctx) {
  const { workbook, graph } = ctx;
  const first = workbook.sheets[0] ? `${workbook.sheets[0].name}!A1` : 'A1';
  const links = new Map();
  for (const e of graph.externalRefs) if (!links.has(e.text)) links.set(e.text, e.cell);
  for (const [text, cell] of links) {
    ctx.add({ kind: 'external-link', cell, severity: severityFor(ctx, cell), evidence: `${cell} reads ${text} from another file. We cannot see that file, so this value is frozen at whatever was last saved.` });
  }
  if (workbook.flags && workbook.flags.macros) {
    ctx.add({ kind: 'macro', cell: first, severity: 'info', evidence: 'The workbook contains macros (VBA). They are not translated; if they change numbers, the tool will not repeat that.' });
  }
}

// ---------- fix impact ----------

/** Apply an issue's fix in a second oracle and count how often each output changes. */
export function measureFixImpact(workbook, spec, issue, cases) {
  if (!issue.fix) return null;
  const before = createOracle(workbook);
  const after = createOracle(workbook);
  try {
    after.setCell(issue.fix.cell, issue.fix.formula);
    const changed = Object.fromEntries(spec.outputs.map((o) => [o.name, 0]));
    let example = null;
    for (const c of cases) {
      const cells = {};
      for (const i of spec.inputs) if (i.name in c.inputs) cells[i.cell] = c.inputs[i.name];
      before.setInputs(cells);
      after.setInputs(cells);
      for (const o of spec.outputs) {
        const a = before.get(o.cell);
        const b = after.get(o.cell);
        if (sameValue(a, b)) continue;
        changed[o.name]++;
        if (!example) example = { inputs: c.inputs, output: o.name, before: a, after: b };
      }
    }
    const n = Math.max(1, cases.length);
    return { outputsChanged: Object.fromEntries(Object.entries(changed).map(([k, v]) => [k, v / n])), example, cases: cases.length };
  } finally {
    before.close();
    after.close();
  }
}
