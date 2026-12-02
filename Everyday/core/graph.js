// Dependency graph over a parsed Workbook, plus the formula/address helpers
// shared by the other core modules.

const MAX_RANGE_CELLS = 10000; // precedents kept per range before we truncate
const TABLE_RANGE_SIZE = 30;   // ranges bigger than this are lookup tables, not inputs
const LABEL_REACH = 6;

// ---------- addresses ----------

export function colToNum(letters) {
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export function numToCol(n) {
  let s = '';
  for (n += 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

export function decodeA1(a1) {
  const m = /^\$?([A-Z]{1,3})\$?(\d+)$/.exec(a1);
  if (!m) return null;
  return { r: Number(m[2]) - 1, c: colToNum(m[1]) };
}

export function encodeA1(r, c) {
  return numToCol(c) + (r + 1);
}

/** "Sheet!A1" -> { sheet, a1, r, c } (sheet names may contain '!', so split on the last one). */
export function splitAddr(addr) {
  const i = addr.lastIndexOf('!');
  const sheet = addr.slice(0, i);
  const a1 = addr.slice(i + 1);
  const rc = decodeA1(a1) || { r: -1, c: -1 };
  return { sheet, a1, r: rc.r, c: rc.c };
}

export function makeAddr(sheet, r, c) {
  return `${sheet}!${encodeA1(r, c)}`;
}

/** Quote a sheet name for use inside a formula when Excel would. */
export function quoteSheet(name) {
  return /^[A-Za-z_][\w.]*$/.test(name) && !/^[A-Z]{1,3}\d+$/.test(name) ? name : `'${name.replace(/'/g, "''")}'`;
}

// ---------- formula scanning ----------

const SHEET_PART = String.raw`(?:(\[[^\]]+\])?('(?:[^']|'')+'|[A-Za-z_À-￿][\w.À-￿]*)!)`;
const CELL = String.raw`\$?[A-Z]{1,3}\$?\d+`;
const REF_SRC = String.raw`(?<![\w.$'\]])${SHEET_PART}?(${CELL}(?::${CELL})?|\$?[A-Z]{1,3}:\$?[A-Z]{1,3}|\$?\d+:\$?\d+)(?![\w(!])`;
const NAME_RE = /(?<![\w.$'!\]\\])([A-Za-z_\\][\w.]*)(?![\w(!])/g;

/** Replace string literals with spaces so positions stay valid but refs inside strings are ignored. */
export function blankStrings(f) {
  return f.replace(/"(?:[^"]|"")*"/g, (s) => ' '.repeat(s.length));
}

function parsePart(text) {
  const m = /^(\$?)([A-Z]{1,3})?(\$?)(\d+)?$/.exec(text);
  return {
    c: m[2] ? colToNum(m[2]) : null,
    r: m[4] ? Number(m[4]) - 1 : null,
    absC: m[1] === '$' && !!m[2],
    absR: m[2] ? m[3] === '$' : m[1] === '$',
  };
}

/**
 * Find references in a formula (no leading '='). Returns tokens with positions:
 * { start, end, text, sheet, external, kind:'cell'|'range'|'cols'|'rows'|'name', a, b, name? }
 */
export function scanFormula(f, defaultSheet, names = null) {
  const src = blankStrings(f);
  const tokens = [];
  const re = new RegExp(REF_SRC, 'g');
  let m;
  while ((m = re.exec(src))) {
    const [text, extBook, sheetRaw, body] = m;
    let sheet = defaultSheet;
    let external = !!extBook;
    if (sheetRaw) {
      sheet = sheetRaw.startsWith("'") ? sheetRaw.slice(1, -1).replace(/''/g, "'") : sheetRaw;
      if (sheet.includes('[') || /[\\/:]/.test(sheet)) external = true;
    }
    const [p1, p2] = body.split(':');
    const a = parsePart(p1);
    const b = p2 ? parsePart(p2) : null;
    const kind = !b ? 'cell' : a.r === null ? 'cols' : a.c === null ? 'rows' : 'range';
    tokens.push({ start: m.index, end: m.index + text.length, text, sheet, external, kind, a, b, bodyStart: m.index + text.length - body.length });
  }
  if (names && names.size) {
    const masked = maskTokens(src, tokens);
    while ((m = NAME_RE.exec(masked))) {
      const def = names.get(m[1].toUpperCase());
      if (def) tokens.push({ start: m.index, end: m.index + m[1].length, text: m[1], kind: 'name', name: def.name, ref: def.ref });
    }
    tokens.sort((x, y) => x.start - y.start);
  }
  return tokens;
}

function maskTokens(src, tokens) {
  let out = src;
  for (const t of tokens) out = out.slice(0, t.start) + '\u0001'.repeat(t.end - t.start) + out.slice(t.end);
  return out;
}

/** Normalised bounds of a token's area (0-based, inclusive), clipped to sheet extents for whole cols/rows. */
export function tokenBounds(t, extent) {
  if (t.kind === 'cell') return { r1: t.a.r, c1: t.a.c, r2: t.a.r, c2: t.a.c };
  const maxR = extent ? extent.maxR : 0;
  const maxC = extent ? extent.maxC : 0;
  const r1 = t.kind === 'cols' ? 0 : Math.min(t.a.r, t.b.r);
  const r2 = t.kind === 'cols' ? maxR : Math.max(t.a.r, t.b.r);
  const c1 = t.kind === 'rows' ? 0 : Math.min(t.a.c, t.b.c);
  const c2 = t.kind === 'rows' ? maxC : Math.max(t.a.c, t.b.c);
  return { r1, c1, r2, c2 };
}

function partToR1C1(p, r, c) {
  const row = p.r === null ? '' : p.absR ? `R${p.r + 1}` : `R[${p.r - r}]`;
  const col = p.c === null ? '' : p.absC ? `C${p.c + 1}` : `C[${p.c - c}]`;
  return row + col;
}

/** R1C1-style text of a formula, used to compare formulas across a run of cells. */
export function toR1C1(f, r, c, defaultSheet = '') {
  const tokens = scanFormula(f, defaultSheet).filter((t) => t.kind !== 'name');
  let out = '';
  let pos = 0;
  for (const t of tokens) {
    const prefix = f.slice(t.start, t.bodyStart);
    const body = partToR1C1(t.a, r, c) + (t.b ? ':' + partToR1C1(t.b, r, c) : '');
    out += f.slice(pos, t.start) + prefix + body;
    pos = t.end;
  }
  return (out + f.slice(pos)).replace(/\s+/g, '');
}

function shiftPart(p, dr, dc) {
  const r = p.r === null ? null : p.absR ? p.r : p.r + dr;
  const c = p.c === null ? null : p.absC ? p.c : p.c + dc;
  if ((r !== null && r < 0) || (c !== null && c < 0)) return '#REF!';
  return (c === null ? '' : (p.absC ? '$' : '') + numToCol(c)) + (r === null ? '' : (p.absR ? '$' : '') + (r + 1));
}

/** Copy a formula by (dr, dc) like Excel's fill: relative parts move, $-anchored parts stay. */
export function shiftFormula(f, dr, dc) {
  const tokens = scanFormula(f, '').filter((t) => t.kind !== 'name');
  let out = '';
  let pos = 0;
  for (const t of tokens) {
    const body = shiftPart(t.a, dr, dc) + (t.b ? ':' + shiftPart(t.b, dr, dc) : '');
    out += f.slice(pos, t.bodyStart) + body;
    pos = t.end;
  }
  return out + f.slice(pos);
}

/** Split the argument list that starts right after "FN(" at index `open` (index of '('). */
export function splitArgs(src, open) {
  const args = [];
  let depth = 0;
  let start = open + 1;
  for (let i = open + 1; i < src.length; i++) {
    const ch = src[i];
    if (ch === '(' || ch === '{') depth++;
    else if (ch === ')' || ch === '}') {
      if (depth === 0) {
        args.push({ start, end: i });
        return { args, end: i };
      }
      depth--;
    } else if (ch === ',' && depth === 0) {
      args.push({ start, end: i });
      start = i + 1;
    }
  }
  args.push({ start, end: src.length });
  return { args, end: src.length };
}

// ---------- graph ----------

function sheetIndex(workbook) {
  const extents = new Map();
  const cellsBySheet = new Map();
  for (const s of workbook.sheets) {
    let maxR = 0;
    let maxC = 0;
    const list = [];
    for (const a1 of Object.keys(s.cells)) {
      const rc = decodeA1(a1);
      if (!rc) continue;
      if (rc.r > maxR) maxR = rc.r;
      if (rc.c > maxC) maxC = rc.c;
      list.push({ a1, r: rc.r, c: rc.c });
    }
    extents.set(s.name, { maxR, maxC });
    cellsBySheet.set(s.name, list);
  }
  return { extents, cellsBySheet };
}

export function getCell(workbook, addr) {
  const { sheet, a1 } = splitAddr(addr);
  const s = workbook.sheets.find((x) => x.name === sheet);
  return s ? s.cells[a1] : undefined;
}

export function namesMap(workbook) {
  const map = new Map();
  for (const n of workbook.names || []) map.set(n.name.toUpperCase(), n);
  return map;
}

/** Expand a token into precedent addresses. Ranges only include non-empty cells. */
function expandToken(t, ctx) {
  const sheet = ctx.sheetByName.get(t.sheet);
  if (!sheet) return { cells: [], area: 0, truncated: false };
  const extent = ctx.extents.get(t.sheet);
  const { r1, c1, r2, c2 } = tokenBounds(t, extent);
  if (t.kind === 'cell') return { cells: [makeAddr(t.sheet, r1, c1)], area: 1, truncated: false };
  const area = (r2 - r1 + 1) * (c2 - c1 + 1);
  const cells = [];
  let truncated = false;
  const push = (r, c, a1) => {
    if (cells.length >= MAX_RANGE_CELLS) { truncated = true; return false; }
    cells.push(`${t.sheet}!${a1 || encodeA1(r, c)}`);
    return true;
  };
  if (area <= 4 * MAX_RANGE_CELLS) {
    outer: for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        const a1 = encodeA1(r, c);
        if (sheet.cells[a1] && sheet.cells[a1].t !== 'z' && !push(r, c, a1)) break outer;
      }
    }
  } else {
    for (const x of ctx.cellsBySheet.get(t.sheet)) {
      if (x.r >= r1 && x.r <= r2 && x.c >= c1 && x.c <= c2 && sheet.cells[x.a1].t !== 'z' && !push(x.r, x.c, x.a1)) break;
    }
  }
  return { cells, area, truncated };
}

function resolveName(name, ctx) {
  const ref = String(name.ref || '').replace(/^=/, '');
  const scopeSheet = ctx.workbook.sheets[0] ? ctx.workbook.sheets[0].name : '';
  return scanFormula(ref, scopeSheet).filter((t) => t.kind !== 'name');
}

export function buildGraph(workbook) {
  const { extents, cellsBySheet } = sheetIndex(workbook);
  const sheetByName = new Map(workbook.sheets.map((s) => [s.name, s]));
  const ctx = { workbook, extents, cellsBySheet, sheetByName, names: namesMap(workbook) };

  const precedents = {};
  const dependents = {};
  const formulaCells = [];
  const refs = {};          // formula cell -> [{ kind, sheet, bounds, area, external, text }]
  const tableCells = new Set();
  const directOrSmall = new Set();
  const truncatedRanges = [];
  const externalRefs = [];

  for (const s of workbook.sheets) {
    for (const [a1, cell] of Object.entries(s.cells)) {
      if (!cell.f) continue;
      const addr = `${s.name}!${a1}`;
      formulaCells.push(addr);
      const prec = new Set();
      const list = [];
      for (const tok of scanFormula(cell.f, s.name, ctx.names)) {
        const toks = tok.kind === 'name' ? resolveName(tok, ctx) : [tok];
        for (const t of toks) {
          if (t.external) { externalRefs.push({ cell: addr, text: t.text }); continue; }
          const { cells, area, truncated } = expandToken(t, ctx);
          if (truncated) truncatedRanges.push({ cell: addr, ref: t.text });
          const isTable = t.kind !== 'cell' && area > TABLE_RANGE_SIZE;
          for (const p of cells) {
            prec.add(p);
            (isTable ? tableCells : directOrSmall).add(p);
          }
          list.push({ kind: t.kind, sheet: t.sheet, bounds: tokenBounds(t, extents.get(t.sheet)), area, text: t.text, viaName: tok.kind === 'name' ? tok.name : undefined, start: tok.start, end: tok.end });
        }
      }
      precedents[addr] = [...prec];
      refs[addr] = list;
      for (const p of prec) (dependents[p] ||= []).push(addr);
    }
  }

  const order = addrOrder(workbook);
  const isConst = (addr) => { const c = getCell(workbook, addr); return c && !c.f && c.t !== 'z'; };
  const constantsUsed = Object.keys(dependents).filter(isConst).sort(order);
  const text = findTextInputs(workbook, formulaCells, ctx);
  const inputCandidates = constantsUsed.filter((a) => directOrSmall.has(a) && (getCell(workbook, a).t === 'n' || text.cells.has(a)));
  const outputCandidates = formulaCells.filter((a) => !dependents[a]).sort(order);
  formulaCells.sort(order);

  const graph = {
    precedents, dependents, formulaCells, constantsUsed, inputCandidates, outputCandidates,
    labels: {}, thresholds: {}, thresholdSources: [], choices: text.choices, refs, tables: [...tableCells].filter((a) => !directOrSmall.has(a)).length,
    truncatedRanges, externalRefs,
  };
  for (const a of [...constantsUsed, ...formulaCells]) {
    const l = findLabel(workbook, a);
    if (l) graph.labels[a] = l;
  }
  graph.thresholds = findThresholds(workbook, graph, ctx);
  return graph;
}

export function addrOrder(workbook) {
  const idx = new Map(workbook.sheets.map((s, i) => [s.name, i]));
  return (x, y) => {
    const a = splitAddr(x);
    const b = splitAddr(y);
    return (idx.get(a.sheet) - idx.get(b.sheet)) || (a.r - b.r) || (a.c - b.c);
  };
}

function isText(cell) {
  return cell && cell.t === 's' && String(cell.v).trim() !== '' && !Number.isFinite(Number(cell.v));
}

export function findLabel(workbook, addr) {
  const { sheet, r, c } = splitAddr(addr);
  const s = workbook.sheets.find((x) => x.name === sheet);
  if (!s) return '';
  for (let k = 1; k <= LABEL_REACH && c - k >= 0; k++) {
    const cell = s.cells[encodeA1(r, c - k)];
    if (isText(cell)) return String(cell.v).trim();
  }
  for (let k = 1; k <= LABEL_REACH && r - k >= 0; k++) {
    const cell = s.cells[encodeA1(r - k, c)];
    if (isText(cell)) return String(cell.v).trim();
  }
  return '';
}

// ---------- thresholds ----------

const NUM = String.raw`-?\d+(?:\.\d+)?(?:E[+-]?\d+)?`;
const SLOT = String.raw`\u0002(\d+)\u0003`;
const CMP_RE = new RegExp(String.raw`(${SLOT}|${NUM})\s*(<=|>=|<>|<|>|=)\s*(${SLOT}|${NUM})`, 'g');

/** Inputs that a cell depends on (itself if it is an input), memoised. */
function upstreamInputs(addr, graph, inputs, memo, seen = new Set()) {
  if (memo.has(addr)) return memo.get(addr);
  if (inputs.has(addr)) return new Set([addr]);
  if (seen.has(addr)) return new Set();
  seen.add(addr);
  const out = new Set();
  for (const p of graph.precedents[addr] || []) for (const x of upstreamInputs(p, graph, inputs, memo, seen)) out.add(x);
  memo.set(addr, out);
  return out;
}

function findThresholds(workbook, graph, ctx) {
  const inputs = new Set(graph.inputCandidates);
  const memo = new Map();
  const result = {};
  const sources = new Map(); // compared formula cell -> threshold values (for solving in sample.js)
  const add = (refAddr, values) => {
    if (!refAddr) return;
    if (!inputs.has(refAddr) && getCell(workbook, refAddr)?.f) {
      const set = sources.get(refAddr) || new Set();
      for (const v of values) if (Number.isFinite(v)) set.add(v);
      sources.set(refAddr, set);
    }
    for (const target of upstreamInputs(refAddr, graph, inputs, memo)) {
      const set = (result[target] ||= new Set());
      for (const v of values) if (Number.isFinite(v)) set.add(v);
    }
  };
  for (const addr of graph.formulaCells) {
    const { sheet } = splitAddr(addr);
    const f = getCell(workbook, addr).f;
    const src = blankStrings(f);
    const tokens = scanFormula(f, sheet).filter((t) => !t.external);
    let masked = '';
    let pos = 0;
    tokens.forEach((t, i) => { masked += src.slice(pos, t.start) + `\u0002${i}\u0003`; pos = t.end; });
    masked += src.slice(pos);
    const cellOf = (i) => tokens[i].kind === 'cell' ? makeAddr(tokens[i].sheet, tokens[i].a.r, tokens[i].a.c) : null;
    const valueOf = (i) => { const a = cellOf(i); const c = a && getCell(workbook, a); return c && !c.f && c.t === 'n' ? c.v : null; };

    let m;
    CMP_RE.lastIndex = 0;
    while ((m = CMP_RE.exec(masked))) {
      const [, left, li, , right, ri] = m;
      const lv = li !== undefined ? valueOf(+li) : Number(left);
      const rv = ri !== undefined ? valueOf(+ri) : Number(right);
      if (li !== undefined && rv !== null) add(cellOf(+li), [rv]);
      if (ri !== undefined && lv !== null) add(cellOf(+ri), [lv]);
      CMP_RE.lastIndex = m.index + m[0].length - (right.length);
    }
    for (const lm of masked.matchAll(/\b(VLOOKUP|HLOOKUP|MATCH|LOOKUP|XLOOKUP)\s*\(/gi)) {
      const { args } = splitArgs(masked, lm.index + lm[0].length - 1);
      if (args.length < 2) continue;
      const slot = (arg) => { const x = /^\s*\u0002(\d+)\u0003\s*$/.exec(masked.slice(arg.start, arg.end)); return x ? +x[1] : null; };
      const lookupIdx = slot(args[0]);
      const tableIdx = slot(args[1]);
      if (lookupIdx === null || tableIdx === null) continue;
      const fn = lm[1].toUpperCase();
      const t = tokens[tableIdx];
      const b = tokenBounds(t, ctx.extents.get(t.sheet));
      const s = ctx.sheetByName.get(t.sheet);
      if (!s) continue;
      const vals = [];
      const rowWise = fn === 'HLOOKUP' || (fn !== 'VLOOKUP' && b.r1 === b.r2);
      const len = rowWise ? b.c2 - b.c1 : b.r2 - b.r1;
      for (let k = 0; k <= Math.min(len, 200); k++) {
        const cell = s.cells[rowWise ? encodeA1(b.r1, b.c1 + k) : encodeA1(b.r1 + k, b.c1)];
        if (cell && cell.t === 'n' && !cell.f) vals.push(cell.v);
      }
      add(cellOf(lookupIdx), vals);
    }
  }
  const out = {};
  for (const [k, set] of Object.entries(result)) if (set.size) out[k] = [...set].sort((a, b) => a - b);
  graph.thresholdSources = [...sources].map(([cell, set]) => ({
    cell, values: [...set].sort((a, b) => a - b), inputs: [...upstreamInputs(cell, graph, inputs, memo)],
  }));
  return out;
}

// ---------- text inputs (Region = "EU") ----------

const LOOKUP_FIRST_ARG = /\b(VLOOKUP|HLOOKUP|MATCH|XLOOKUP|LOOKUP)\s*\(/gi;
const CRITERIA_SECOND_ARG = /\b(SUMIF|COUNTIF|AVERAGEIF)\s*\(/gi;

/**
 * Text constants that formulas branch on: compared with = / <>, used as a lookup value or as
 * SUMIF criteria. choices = string literals they are compared with, or the lookup table's keys.
 */
function findTextInputs(workbook, formulaCells, ctx) {
  const cells = new Set();
  const choices = {};
  const addChoice = (addr, v) => { if (typeof v === 'string' && v !== '') (choices[addr] ||= new Set()).add(v); };
  for (const addr of formulaCells) {
    const { sheet } = splitAddr(addr);
    const f = getCell(workbook, addr).f;
    const tokens = scanFormula(f, sheet).filter((t) => !t.external);
    let masked = '';
    let pos = 0;
    tokens.forEach((t, i) => { masked += f.slice(pos, t.start) + `\u0002${i}\u0003`; pos = t.end; });
    masked += f.slice(pos);
    const textCell = (i) => {
      const t = tokens[i];
      if (!t || t.kind !== 'cell') return null;
      const a = makeAddr(t.sheet, t.a.r, t.a.c);
      return isText(getCell(workbook, a)) ? a : null;
    };
    for (const m of masked.matchAll(/\u0002(\d+)\u0003\s*(=|<>)\s*("(?:[^"]|"")*"|\u0002(\d+)\u0003)?/g)) {
      const a = textCell(+m[1]);
      if (!a) continue;
      cells.add(a);
      if (m[3] && m[3].startsWith('"')) addChoice(a, m[3].slice(1, -1).replace(/""/g, '"'));
    }
    for (const m of masked.matchAll(/("(?:[^"]|"")*")\s*(=|<>)\s*\u0002(\d+)\u0003/g)) {
      const a = textCell(+m[3]);
      if (a) { cells.add(a); addChoice(a, m[1].slice(1, -1).replace(/""/g, '"')); }
    }
    const argSlot = (re, argIndex, withTable) => {
      for (const m of masked.matchAll(re)) {
        const { args } = splitArgs(masked, m.index + m[0].length - 1);
        const arg = args[argIndex];
        const slot = arg && /^\s*\u0002(\d+)\u0003\s*$/.exec(masked.slice(arg.start, arg.end));
        const a = slot && textCell(+slot[1]);
        if (!a) continue;
        cells.add(a);
        const tableSlot = withTable && args[1] && /^\s*\u0002(\d+)\u0003\s*$/.exec(masked.slice(args[1].start, args[1].end));
        if (tableSlot) for (const v of tableKeys(tokens[+tableSlot[1]], m[1].toUpperCase(), ctx)) addChoice(a, v);
      }
    };
    argSlot(LOOKUP_FIRST_ARG, 0, true);
    argSlot(CRITERIA_SECOND_ARG, 1, false);
  }
  for (const a of cells) addChoice(a, getCell(workbook, a).v);
  return { cells, choices: Object.fromEntries(Object.entries(choices).map(([k, s]) => [k, [...s]])) };
}

/** Text keys of a lookup table: first column (first row for HLOOKUP), capped. */
function tableKeys(t, fn, ctx) {
  const s = t && ctx.sheetByName.get(t.sheet);
  if (!s) return [];
  const b = tokenBounds(t, ctx.extents.get(t.sheet));
  const rowWise = fn === 'HLOOKUP' || (fn !== 'VLOOKUP' && b.r1 === b.r2);
  const len = Math.min(rowWise ? b.c2 - b.c1 : b.r2 - b.r1, 50);
  const out = [];
  for (let k = 0; k <= len; k++) {
    const cell = s.cells[rowWise ? encodeA1(b.r1, b.c1 + k) : encodeA1(b.r1 + k, b.c1)];
    if (isText(cell)) out.push(String(cell.v));
  }
  return out;
}

// ---------- sheet map for the model ----------

function fmtValue(cell) {
  if (!cell || cell.v === undefined || cell.v === null) return '';
  if (cell.t === 'n') return String(Number.isInteger(cell.v) ? cell.v : Number(cell.v.toPrecision(10)));
  if (cell.t === 's') return JSON.stringify(String(cell.v).length > 60 ? String(cell.v).slice(0, 57) + '...' : String(cell.v));
  return String(cell.v);
}

export function sheetMap(workbook, graph, { maxChars = 60000 } = {}) {
  const inputs = new Set(graph.inputCandidates);
  const outputs = new Set(graph.outputCandidates);
  const lines = [];
  lines.push(`Workbook ${workbook.fileName} (${workbook.format}), ${workbook.sheets.length} sheet(s).`);
  if (workbook.names && workbook.names.length) lines.push('Defined names: ' + workbook.names.map((n) => `${n.name}=${n.ref}`).join('; '));
  const fl = workbook.flags || {};
  if (fl.macros) lines.push('Note: workbook contains macros (not translated).');
  if (fl.externalLinks && fl.externalLinks.length) lines.push('Note: external links: ' + fl.externalLinks.slice(0, 5).join(', '));
  const describe = (a) => `${a}${graph.labels[a] ? ` "${graph.labels[a]}"` : ''}`;
  lines.push('Input candidates: ' + (graph.inputCandidates.slice(0, 80).map(describe).join(', ') || 'none'));
  lines.push('Output candidates: ' + (graph.outputCandidates.slice(0, 80).map(describe).join(', ') || 'none'));
  lines.push('Legend: [in]=input candidate, [out]=output candidate, "fill A→B" = same formula (R1C1) copied down.');

  for (const s of workbook.sheets) {
    const hidden = fl.hiddenSheets && fl.hiddenSheets.includes(s.name) ? ' [hidden]' : '';
    lines.push('', `## Sheet ${JSON.stringify(s.name)} ${s.ref || ''}${hidden}`);
    const rows = new Map();
    for (const [a1, cell] of Object.entries(s.cells)) {
      if (cell.t === 'z') continue;
      const rc = decodeA1(a1);
      if (!rc) continue;
      if (!rows.has(rc.r)) rows.set(rc.r, []);
      rows.get(rc.r).push({ ...rc, a1, cell });
    }
    const skip = collapsedRuns(s, rows);
    for (const r of [...rows.keys()].sort((a, b) => a - b)) {
      const parts = [];
      for (const x of rows.get(r).sort((a, b) => a.c - b.c)) {
        const addr = `${s.name}!${x.a1}`;
        if (skip.hidden.has(x.a1)) continue;
        const tag = inputs.has(addr) ? '[in]' : outputs.has(addr) ? '[out]' : '';
        const fill = skip.fills.get(x.a1);
        const formula = x.cell.f ? ` =${x.cell.f}${fill ? ` (fill ${x.a1}→${fill})` : ''} → ${fmtValue(x.cell)}` : ` ${fmtValue(x.cell)}`;
        parts.push(`${x.a1}${tag}${formula}`);
      }
      if (parts.length) lines.push(parts.join(' | '));
    }
  }
  let out = '';
  for (let i = 0; i < lines.length; i++) {
    if (out.length + lines[i].length + 1 > maxChars) {
      out += `... truncated: ${lines.length - i} more line(s) not shown (sheet map limited to ${maxChars} chars).\n`;
      break;
    }
    out += lines[i] + '\n';
  }
  return out;
}

/** Find vertical runs (>=3) of identical R1C1 formulas; show the first, hide the rest. */
function collapsedRuns(s, rows) {
  const hidden = new Set();
  const fills = new Map();
  const byCol = new Map();
  for (const list of rows.values()) for (const x of list) if (x.cell.f) {
    if (!byCol.has(x.c)) byCol.set(x.c, []);
    byCol.get(x.c).push(x);
  }
  for (const list of byCol.values()) {
    list.sort((a, b) => a.r - b.r);
    let i = 0;
    while (i < list.length) {
      const key = toR1C1(list[i].cell.f, list[i].r, list[i].c, s.name);
      let j = i + 1;
      while (j < list.length && list[j].r === list[j - 1].r + 1 && toR1C1(list[j].cell.f, list[j].r, list[j].c, s.name) === key) j++;
      if (j - i >= 3) {
        fills.set(list[i].a1, list[j - 1].a1);
        for (let k = i + 1; k < j; k++) hidden.add(list[k].a1);
      }
      i = j;
    }
  }
  return { hidden, fills };
}
