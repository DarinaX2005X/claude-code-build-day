// HyperFormula-backed oracle: computes the ORIGINAL sheet for any set of inputs.
import { HyperFormula } from 'hyperformula';
import { blankStrings, buildGraph, decodeA1, getCell, splitAddr } from './graph.js';

const HF_CONFIG = {
  licenseKey: 'gpl-v3',
  evaluateNullToZero: true,          // =A1 on a blank cell is 0, like Excel
  leapYear1900: true,                // Excel serial dates
  nullDate: { year: 1899, month: 12, day: 30 },
  useColumnIndex: true,              // faster VLOOKUP/MATCH
  smartRounding: true,
};

const KNOWN_FUNCTIONS = new Set(HyperFormula.getRegisteredFunctionNames('enGB'));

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
  try {
    hf = HyperFormula.buildFromSheets(sheets, HF_CONFIG, names);
  } catch (err) {
    // A bad defined name should not kill the oracle; retry without names.
    warnings.push(`Defined names skipped: ${err.message}`);
    hf = HyperFormula.buildFromSheets(sheets, HF_CONFIG);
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

  let cachedGraph = graph || null;
  const getGraph = () => (cachedGraph ||= buildGraph(workbook));

  const oracle = {
    hf,
    warnings,
    unsupported,
    setInputs(values) {
      const entries = Object.entries(values || {});
      if (!entries.length) return;
      hf.suspendEvaluation();
      try {
        for (const [addr, value] of entries) hf.setCellContents(toSimple(addr), [[inputContent(value)]]);
      } finally {
        hf.resumeEvaluation();
      }
    },
    /** Replace a cell's content: formula text (with or without '=') or a literal value. */
    setCell(addr, content) {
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
      return fromHfValue(hf.calculateFormula(toHfFormula(formula.replace(/^=/, '')), id));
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
