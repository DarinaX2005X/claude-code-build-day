// HyperFormula-backed oracle: computes the ORIGINAL sheet for any set of inputs.
import { HyperFormula } from 'hyperformula';
import { blankStrings, buildGraph, decodeA1, getCell, splitAddr } from './graph.js';

const HF_CONFIG = {
  licenseKey: 'gpl-v3',
  evaluateNullToZero: true,          // =A1 on a blank cell is 0, like Excel
  leapYear1900: true,                // Excel serial dates
  nullDate: { year: 1899, month: 12, day: 30 },
  useColumnIndex: false,             // the index costs more on every write than it saves on lookups
  smartRounding: true,
};

patchExcelRounding();

/**
 * HyperFormula deviates from Excel in rounding: ROUND(2157.615,2) gives 2157.61 (binary noise is
 * not removed) and INT(-2.5) gives -2. Excel rounds to 15 significant digits first and INT floors.
 */
function patchExcelRounding() {
  const Plugin = HyperFormula.getFunctionPlugin('ROUND');
  if (!Plugin || Plugin.prototype.__excelRounding) return;
  const fix = (x) => Number(x.toPrecision(15));
  const withDigits = (fn) => (x, places) => {
    const p = Math.trunc(places);
    const s = 10 ** Math.abs(p);
    const raw = p >= 0 ? Math.abs(x) * s : Math.abs(x) / s;
    const fr = raw - Math.floor(raw);
    const v = fr < 1e-6 || fr > 1 - 1e-6 || Math.abs(fr - 0.5) < 1e-6 ? fix(raw) : raw; // toPrecision only near a boundary
    const r = fn(v);
    return Math.sign(x) * (p >= 0 ? r / s : r * s);
  };
  const define = (method, id, impl) => {
    Plugin.prototype[method] = function patched(ast, state) {
      return this.runFunction(ast.args, state, this.metadata(id), impl);
    };
  };
  define('round', 'ROUND', withDigits(Math.round));
  define('roundup', 'ROUNDUP', withDigits(Math.ceil));
  define('rounddown', 'ROUNDDOWN', withDigits(Math.floor));
  define('intFunc', 'INT', (x) => Math.floor(fix(x)));
  Plugin.prototype.__excelRounding = true;
}

const KNOWN_FUNCTIONS =new Set(HyperFormula.getRegisteredFunctionNames('enGB'));

export const isError = (v) => !!v && typeof v === 'object' && typeof v.error === 'string';

/** Convert a SheetJS formula (no '=') into text HyperFormula accepts. */
export function toHfFormula(f) {
  // HyperFormula has no boolean literals, only TRUE()/FALSE(); rewrite outside string literals.
  const parts = f.replace(/_xl(fn|ws|udf)\./gi, '').split(/("(?:[^"]|"")*")/);
  const out = parts.map((p, i) => (i % 2 ? p : p.replace(/(?<![\w.$'!\]])(TRUE|FALSE)(?![\w(!.])/gi, '$1()')));
  return '=' + out.join('');
}

/** Function names used in a formula that HyperFormula does not implement. */
export function unsupportedFunctions(f) {
  const out = new Set();
  for (const m of blankStrings(toHfFormula(f)).matchAll(/([A-Za-z_][A-Za-z0-9._]*)\s*\(/g)) {
    const fn = m[1].toUpperCase();
    if (!KNOWN_FUNCTIONS.has(fn)) out.add(fn);
  }
  return [...out];
}

/** Raw cell content as HyperFormula input. Strings get a ' prefix so "100" stays text. */
export function toHfContent(cell) {
  if (!cell) return null;
  if (cell.f) return toHfFormula(cell.f);
  switch (cell.t) {
    case 'n': return typeof cell.v === 'number' ? cell.v : Number(cell.v);
    case 'b': return !!cell.v;
    case 'e': return String(cell.v);
    case 's': return "'" + String(cell.v ?? '');
    default: return null;
  }
}

function inputContent(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return "'" + value;
  return value;
}

/** Normalise an HF cell value: numbers/strings/booleans pass through, errors become { error }. */
export function fromHfValue(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'object') return { error: v.value || '#ERROR!', type: v.type };
  return v;
}

function sheetArrays(workbook) {
  const out = {};
  for (const s of workbook.sheets) {
    const rows = [];
    for (const [a1, cell] of Object.entries(s.cells)) {
      const rc = decodeA1(a1);
      if (!rc) continue;
      const content = toHfContent(cell);
      if (content === null) continue;
      while (rows.length <= rc.r) rows.push([]);
      rows[rc.r][rc.c] = content;
    }
    for (const row of rows) for (let c = 0; c < row.length; c++) if (row[c] === undefined) row[c] = null;
    out[s.name] = rows.length ? rows : [[]];
  }
  return out;
}

function namedExpressions(workbook) {
  return (workbook.names || [])
    .filter((n) => n.ref && /^[A-Za-z_\\][\w.]*$/.test(n.name))
    .map((n) => ({ name: n.name, expression: '=' + n.ref })); // sheet scope ignored: names become global
}

export function createOracle(workbook, { graph } = {}) {
  const sheets = sheetArrays(workbook);
  const warnings = [];
  let hf;
  const names = namedExpressions(workbook);
  let invalidFormulas = [];
  try {
    hf = HyperFormula.buildFromSheets(sheets, HF_CONFIG, names);
  } catch (err) {
    // A bad defined name or one formula HF cannot parse should not kill the oracle.
    warnings.push(`Rebuilt without defined names: ${err.message}`);
    try {
      hf = HyperFormula.buildFromSheets(sheets, HF_CONFIG);
    } catch (err2) {
      invalidFormulas = neutraliseInvalidFormulas(workbook, sheets);
      warnings.push(`${invalidFormulas.length} formula(s) could not be parsed and were frozen at their saved values.`);
      hf = HyperFormula.buildFromSheets(sheets, HF_CONFIG);
    }
  }

  const sheetIds = new Map(workbook.sheets.map((s) => [s.name, hf.getSheetId(s.name)]));
  const addrCache = new Map();
  const toSimple = (addr) => {
    let a = addrCache.get(addr);
    if (!a) {
      const { sheet, r, c } = splitAddr(addr);
      const id = sheetIds.get(sheet);
      if (id === undefined || r < 0) throw new Error(`Unknown cell address: ${addr}`);
      a = { sheet: id, row: r, col: c };
      addrCache.set(addr, a);
    }
    return a;
  };

  const unsupported = [];
  for (const s of workbook.sheets) {
    for (const [a1, cell] of Object.entries(s.cells)) {
      if (!cell.f) continue;
      for (const fn of unsupportedFunctions(cell.f)) unsupported.push({ cell: `${s.name}!${a1}`, fn });
    }
  }

  const lastWritten = new Map();
  let cachedGraph = graph || null;
  const getGraph = () => (cachedGraph ||= buildGraph(workbook));

  const oracle = {
    hf,
    warnings,
    unsupported,
    invalidFormulas,
    setInputs(values) {
      // Only write what changed, and write vertical runs as one block: HF cost is per call.
      const changed = [];
      for (const [addr, value] of Object.entries(values || {})) {
        const content = inputContent(value);
        if (lastWritten.has(addr) && lastWritten.get(addr) === content) continue;
        lastWritten.set(addr, content);
        changed.push({ at: toSimple(addr), content });
      }
      if (!changed.length) return;
      const blocks = toBlocks(changed);
      if (blocks.length === 1) {
        hf.setCellContents(blocks[0].at, blocks[0].rows);
        return;
      }
      hf.suspendEvaluation();
      try {
        for (const b of blocks) hf.setCellContents(b.at, b.rows);
      } finally {
        hf.resumeEvaluation();
      }
    },
    /** Replace a cell's content: formula text (with or without '=') or a literal value. */
    setCell(addr, content) {
      lastWritten.delete(addr);
      hf.setCellContents(toSimple(addr), [[cellContent(content)]]);
    },
    get(addr) {
      return fromHfValue(hf.getCellValue(toSimple(addr)));
    },
    getMany(addrs) {
      return addrs.map((a) => oracle.get(a));
    },
    /** Evaluate a formula (no cell placement) in the context of a sheet. */
    evaluate(formula, sheetName) {
      const id = sheetIds.get(sheetName) ?? 0;
      try {
        const v = hf.calculateFormula(toHfFormula(String(formula).replace(/^=/, '')), id);
        return fromHfValue(Array.isArray(v) ? v[0]?.[0] : v); // array results: top-left, like Excel
      } catch (err) {
        return { error: '#ERROR!', type: 'PARSE', message: err.message };
      }
    },
    /** The precedent chain of a cell with current values, breadth-first, capped. */
    trace(addr, limit = 40) {
      const g = getGraph();
      const out = [];
      const seen = new Set([addr]);
      const queue = [addr];
      while (queue.length && out.length < limit) {
        const cur = queue.shift();
        const cell = getCell(workbook, cur);
        out.push({ cell: cur, formula: cell && cell.f ? '=' + cell.f : null, value: safeGet(oracle, cur) });
        for (const p of g.precedents[cur] || []) {
          if (!seen.has(p)) { seen.add(p); queue.push(p); }
        }
      }
      return out;
    },
    close() {
      hf.destroy();
    },
  };
  return oracle;
}

/** Replace formulas HF cannot parse with their cached value, in place. Returns their addresses. */
function neutraliseInvalidFormulas(workbook, sheets) {
  const probe = HyperFormula.buildEmpty(HF_CONFIG);
  const bad = [];
  try {
    for (const s of workbook.sheets) {
      const rows = sheets[s.name];
      for (const [a1, cell] of Object.entries(s.cells)) {
        if (!cell.f) continue;
        const rc = decodeA1(a1);
        const text = rows[rc.r][rc.c];
        let ok = false;
        try { ok = probe.validateFormula(text); } catch { ok = false; }
        if (ok) continue;
        bad.push(`${s.name}!${a1}`);
        rows[rc.r][rc.c] = typeof cell.v === 'number' || typeof cell.v === 'boolean' ? cell.v : cell.v == null ? null : "'" + cell.v;
      }
    }
  } finally {
    probe.destroy();
  }
  return bad;
}

/** Group single-cell writes into vertical blocks of consecutive rows. */
function toBlocks(changed) {
  changed.sort((x, y) => (x.at.sheet - y.at.sheet) || (x.at.col - y.at.col) || (x.at.row - y.at.row));
  const blocks = [];
  let cur = null;
  for (const { at, content } of changed) {
    if (cur && at.sheet === cur.at.sheet && at.col === cur.at.col && at.row === cur.at.row + cur.rows.length) {
      cur.rows.push([content]);
    } else {
      cur = { at, rows: [[content]] };
      blocks.push(cur);
    }
  }
  return blocks;
}

/** Fix content: "=..." or bare formula text become formulas, numeric text becomes a number. */
function cellContent(content) {
  if (typeof content !== 'string') return content ?? null;
  const t = content.trim();
  if (t !== '' && Number.isFinite(Number(t))) return Number(t);
  return toHfFormula(t.replace(/^=/, ''));
}

function safeGet(oracle, addr) {
  try { return oracle.get(addr); } catch { return null; }
}
