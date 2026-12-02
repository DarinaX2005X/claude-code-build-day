// Run model-written calculation programs safely, with Excel-compatible helpers.
import vm from 'node:vm';

const CALL_TIMEOUT_MS = 50;

const BANNED = [
  [/\brequire\b/, 'require'],
  [/\bimport\b/, 'import'],
  [/\bprocess\b/, 'process'],
  [/\bglobalThis\b/, 'globalThis'],
  [/\bFunction\b/, 'Function'],
  [/\beval\b/, 'eval'],
  [/\bconstructor\b/, 'constructor'],
  [/__proto__/, '__proto__'],
  [/\bprototype\b/, 'prototype'],
  [/\bfetch\b/, 'fetch'],
  [/\b(setTimeout|setInterval|setImmediate|queueMicrotask)\b/, 'timers'],
  [/\b(Reflect|Proxy|WebAssembly|Atomics|SharedArrayBuffer)\b/, 'reflection'],
  [/while\s*\(\s*(true|1)\s*\)/, 'while(true)'],
  [/for\s*\(\s*;\s*;\s*\)/, 'for(;;)'],
];

export class ProgramError extends Error {
  constructor(message, userMessage) {
    super(message);
    this.userMessage = userMessage || message;
  }
}

/**
 * Excel-compatible helpers. Must stay self-contained (no outer references):
 * its source is evaluated again inside the sandbox realm.
 */
function defineXl() {
  class XlError extends Error {
    constructor(code) { super(code); this.xlError = code; }
  }
  const fail = (code) => { throw new XlError(code); };
  const fix = (x) => Number(Number(x).toPrecision(15)); // strip binary noise like 2.675*100 = 267.49999

  function num(x) {
    if (typeof x === 'number') return x;
    if (typeof x === 'boolean') return x ? 1 : 0;
    if (x === null || x === undefined || x === '') return 0;
    if (typeof x === 'string') {
      const t = x.trim().replace(/,/g, '');
      const pct = /%$/.test(t);
      const n = Number(pct ? t.slice(0, -1) : t);
      if (t === '' || !Number.isFinite(n)) fail('#VALUE!');
      return pct ? n / 100 : n;
    }
    return fail('#VALUE!');
  }
  const flat = (args) => {
    const out = [];
    const walk = (v, top) => {
      if (Array.isArray(v)) v.forEach((x) => walk(x, false));
      else out.push({ v, top });
    };
    args.forEach((a) => walk(a, true));
    return out;
  };
  // Like Excel: values typed directly are coerced; text/booleans inside ranges are ignored.
  const nums = (args) => flat(args).filter(({ v, top }) => typeof v === 'number' || (top && v !== null && v !== undefined && v !== '')).map(({ v, top }) => (top ? num(v) : v));
  const scale = (d) => 10 ** Math.abs(Math.trunc(d));
  const applyDigits = (x, d, fn) => {
    const s = scale(d);
    const v = d >= 0 ? fix(Math.abs(x) * s) : fix(Math.abs(x) / s);
    const r = fn(v);
    return Math.sign(x) * (d >= 0 ? r / s : r * s);
  };
  const eq = (a, b) => (typeof a === 'string' && typeof b === 'string' ? a.toLowerCase() === b.toLowerCase() : a === b);
  const lt = (a, b) => {
    if (typeof a === typeof b) return typeof a === 'string' ? a.toLowerCase() < b.toLowerCase() : a < b;
    const rank = (v) => (typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2);
    return rank(a) < rank(b);
  };
  const col = (table, i) => table.map((row) => (Array.isArray(row) ? row[i] : row));

  function match(value, arr, type = 1) {
    const list = Array.isArray(arr[0]) ? (arr.length === 1 ? arr[0] : arr.map((r) => r[0])) : arr;
    if (type === 0) {
      const i = list.findIndex((x) => eq(x, value));
      return i < 0 ? fail('#N/A') : i + 1;
    }
    let found = -1;
    for (let i = 0; i < list.length; i++) {
      const x = list[i];
      if (x === null || x === undefined) continue;
      if (type > 0 ? !lt(value, x) : !lt(x, value)) found = i;
      else break;
    }
    return found < 0 ? fail('#N/A') : found + 1;
  }

  function criteria(c) {
    if (typeof c !== 'string') return (v) => eq(v, c) || (typeof v === 'string' && Number(v) === c);
    const m = /^(<=|>=|<>|<|>|=)?(.*)$/.exec(c);
    const op = m[1] || '=';
    const rhs = m[2] !== '' && Number.isFinite(Number(m[2])) ? Number(m[2]) : m[2];
    return (v) => {
      if (typeof rhs === 'number' && typeof v !== 'number') return op === '<>';
      switch (op) {
        case '=': return eq(v, rhs);
        case '<>': return !eq(v, rhs);
        case '<': return v < rhs;
        case '>': return v > rhs;
        case '<=': return v <= rhs;
        default: return v >= rhs;
      }
    };
  }

  const xl = {
    XlError,
    error: (code) => fail(code),
    num,
    value: num,
    n: (x) => (typeof x === 'number' ? x : typeof x === 'boolean' ? (x ? 1 : 0) : 0),
    text: (x) => (x === null || x === undefined ? '' : String(x)),
    isNumber: (x) => typeof x === 'number' && Number.isFinite(x),
    isBlank: (x) => x === null || x === undefined || x === '',
    round: (x, d = 0) => applyDigits(num(x), num(d), Math.round),
    roundUp: (x, d = 0) => applyDigits(num(x), num(d), Math.ceil),
    roundDown: (x, d = 0) => applyDigits(num(x), num(d), Math.floor),
    int: (x) => Math.floor(fix(num(x))),
    trunc: (x, d = 0) => applyDigits(num(x), num(d), Math.floor),
    mod: (a, b) => {
      const x = num(a); const y = num(b);
      if (y === 0) fail('#DIV/0!');
      return fix(x - y * Math.floor(x / y));
    },
    ceiling: (x, sig = 1) => (num(sig) === 0 ? 0 : Math.ceil(fix(num(x) / num(sig))) * num(sig)),
    floor: (x, sig = 1) => (num(sig) === 0 ? fail('#DIV/0!') : Math.floor(fix(num(x) / num(sig))) * num(sig)),
    abs: (x) => Math.abs(num(x)),
    power: (x, y) => num(x) ** num(y),
    sqrt: (x) => (num(x) < 0 ? fail('#NUM!') : Math.sqrt(num(x))),
    div: (a, b) => (num(b) === 0 ? fail('#DIV/0!') : num(a) / num(b)),
    sum: (...args) => nums(args).reduce((s, x) => s + x, 0),
    product: (...args) => nums(args).reduce((s, x) => s * x, 1),
    min: (...args) => { const v = nums(args); return v.length ? Math.min(...v) : 0; },
    max: (...args) => { const v = nums(args); return v.length ? Math.max(...v) : 0; },
    average: (...args) => { const v = nums(args); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : fail('#DIV/0!'); },
    count: (...args) => flat(args).filter(({ v }) => typeof v === 'number').length,
    counta: (...args) => flat(args).filter(({ v }) => v !== null && v !== undefined && v !== '').length,
    sumproduct: (...arrays) => {
      const lists = arrays.map((a) => flat([a]).map(({ v }) => (typeof v === 'number' ? v : 0)));
      if (lists.some((l) => l.length !== lists[0].length)) fail('#VALUE!');
      return lists[0].reduce((s, _, i) => s + lists.reduce((p, l) => p * l[i], 1), 0);
    },
    sumif: (range, crit, sumRange) => {
      const test = criteria(crit);
      const r = flat([range]).map(({ v }) => v);
      const s = sumRange ? flat([sumRange]).map(({ v }) => v) : r;
      return r.reduce((acc, v, i) => acc + (test(v) && typeof s[i] === 'number' ? s[i] : 0), 0);
    },
    countif: (range, crit) => { const test = criteria(crit); return flat([range]).filter(({ v }) => test(v)).length; },
    if: (cond, a, b = false) => (cond ? a : b),
    and: (...args) => flat(args).every(({ v }) => !!v),
    or: (...args) => flat(args).some(({ v }) => !!v),
    not: (x) => !x,
    choose: (i, ...options) => (num(i) >= 1 && num(i) <= options.length ? options[Math.trunc(num(i)) - 1] : fail('#VALUE!')),
    iferror: (valueOrFn, fallback) => {
      try {
        const v = typeof valueOrFn === 'function' ? valueOrFn() : valueOrFn;
        return typeof v === 'number' && !Number.isFinite(v) ? fallback : v;
      } catch (e) {
        if (e && e.xlError) return fallback;
        throw e;
      }
    },
    match,
    index: (arr, row, column = 1) => {
      const r = num(row); const c = num(column);
      const twoD = Array.isArray(arr[0]);
      const v = twoD ? (arr[r - 1] || [])[c - 1] : arr[(r === 1 && arr.length > 1 && c > 1 ? c : r) - 1];
      return v === undefined ? fail('#REF!') : v;
    },
    vlookup: (value, table, colIndex, approximate = true) => {
      const i = match(value, col(table, 0), approximate === false || approximate === 0 ? 0 : 1);
      const v = table[i - 1][num(colIndex) - 1];
      return v === undefined ? fail('#REF!') : v;
    },
    hlookup: (value, table, rowIndex, approximate = true) => {
      const i = match(value, table[0], approximate === false || approximate === 0 ? 0 : 1);
      const row = table[num(rowIndex) - 1];
      return row === undefined ? fail('#REF!') : row[i - 1];
    },
    lookup: (value, lookupList, resultList = lookupList) => {
      const i = match(value, lookupList, 1);
      return flat([resultList])[i - 1].v;
    },
  };
  return Object.freeze(xl);
}

export const xlHelpers = defineXl();

export const xlHelpersDoc = [
  'xl.round(x, digits=0) / xl.roundUp / xl.roundDown: Excel ROUND/ROUNDUP/ROUNDDOWN (half away from zero, float noise fixed)',
  'xl.int(x): Excel INT (floor); xl.trunc(x, d=0): TRUNC',
  'xl.mod(a, b): Excel MOD (result has the sign of b; b=0 throws #DIV/0!)',
  'xl.ceiling(x, sig=1), xl.floor(x, sig=1): CEILING/FLOOR to a multiple',
  'xl.abs(x), xl.power(x, y), xl.sqrt(x), xl.div(a, b) (throws #DIV/0! like Excel)',
  'xl.sum(...values|arrays): SUM; text and booleans inside arrays are ignored, typed numbers-as-text are coerced',
  'xl.product(...), xl.min(...), xl.max(...) (0 when no numbers), xl.average(...) (#DIV/0! when empty)',
  'xl.count(...) counts numbers; xl.counta(...) counts non-blank values',
  'xl.sumproduct(arr1, arr2, ...): SUMPRODUCT over equal-length (flattened) arrays',
  'xl.sumif(range, criteria, sumRange?), xl.countif(range, criteria): criteria like 5, "east", ">100", "<>0"',
  'xl.if(cond, a, b=false), xl.and(...), xl.or(...), xl.not(x), xl.choose(i, ...options)',
  'xl.iferror(() => expr, fallback): IFERROR; pass a function so thrown Excel errors are caught',
  'xl.match(value, array, type=1): MATCH (1 = largest <= value in ascending list, 0 = exact, -1 = smallest >= value in descending list); returns 1-based index, throws #N/A',
  'xl.index(array, row, col=1): INDEX (1-based) over a 1-D or 2-D literal array',
  'xl.vlookup(value, table2D, colIndex, approximate=true), xl.hlookup(value, table2D, rowIndex, approximate=true): VLOOKUP/HLOOKUP',
  'xl.lookup(value, lookupArray, resultArray?): LOOKUP (approximate, ascending)',
  'xl.num(x) / xl.value(x): coerce like Excel arithmetic ("12" -> 12, "5%" -> 0.05, blank -> 0, bad text throws #VALUE!); xl.n(x): N()',
  'xl.text(x), xl.isNumber(x), xl.isBlank(x); xl.error("#N/A") throws an Excel error',
].join('\n');

/** Static checks on the source. Throws ProgramError with a readable reason. */
export function checkSource(source) {
  if (typeof source !== 'string' || !source.trim()) throw new ProgramError('empty program', 'The generated program is empty.');
  if (source.length > 200000) throw new ProgramError('program too long', 'The generated program is too long.');
  // Comments may say "process the order"; only code is checked.
  const code = source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:"'`\\])\/\/.*$/gm, '$1');
  for (const [re, what] of BANNED) {
    if (re.test(code)) throw new ProgramError(`program uses forbidden construct: ${what}`, `The generated program uses "${what}", which is not allowed in a calculation.`);
  }
  if (!/function\s+calculate\s*\(/.test(source) && !/(const|let|var)\s+calculate\s*=/.test(source)) {
    throw new ProgramError('program has no calculate function', 'The generated program does not define calculate(input).');
  }
}

// Runs inside the sandbox: inputs/outputs cross the boundary as JSON strings only,
// so the program never touches a host object.
const RUNNER = `
(function () {
  const wrap = (v) => {
    if (typeof v === 'number' && !Number.isFinite(v)) return { __nonFinite: String(v) };
    if (v instanceof Error) return { __error: v.xlError || v.message };
    return v;
  };
  return function run(json) {
    try {
      const out = calculate(JSON.parse(json));
      if (out === null || typeof out !== 'object') return JSON.stringify({ __thrown: 'calculate() must return an object' });
      const safe = {};
      for (const k of Object.keys(out)) safe[k] = wrap(out[k]);
      return JSON.stringify(safe);
    } catch (e) {
      return JSON.stringify({ __thrown: (e && (e.xlError || e.message)) || String(e), __xl: !!(e && e.xlError) });
    }
  };
})()`;

export function compileProgram(source) {
  checkSource(source);
  const context = vm.createContext(Object.create(null), {
    name: 'calc-sandbox',
    codeGeneration: { strings: false, wasm: false },
    microtaskMode: 'afterEvaluate',
  });
  vm.runInContext(`const xl = (${defineXl.toString()})(); Object.freeze(Object); Object.freeze(Array); Object.freeze(Math); Object.freeze(Number);`, context);
  try {
    new vm.Script(source, { filename: 'program.js' }).runInContext(context, { timeout: 500 });
  } catch (err) {
    throw new ProgramError(`program failed to load: ${err.message}`, `The generated program has an error: ${err.message}`);
  }
  if (vm.runInContext('typeof calculate', context) !== 'function') {
    throw new ProgramError('calculate is not a function', 'The generated program does not define calculate(input).');
  }
  const runner = vm.runInContext(RUNNER, context);
  const call = new vm.Script('__run(__in)');
  context.__run = runner;

  return {
    /** Returns { [outputName]: value }. Throws CalcError on thrown errors/timeouts. */
    run(input) {
      context.__in = JSON.stringify(input ?? {});
      let raw;
      try {
        raw = call.runInContext(context, { timeout: CALL_TIMEOUT_MS });
      } catch (err) {
        throw new CalcError(/timed out/i.test(err.message) ? 'timeout' : err.message, false);
      }
      const out = JSON.parse(raw);
      if (out.__thrown) throw new CalcError(out.__thrown, out.__xl);
      for (const k of Object.keys(out)) {
        const v = out[k];
        if (v && typeof v === 'object' && v.__nonFinite) out[k] = Number(v.__nonFinite);
        else if (v && typeof v === 'object' && v.__error) out[k] = { error: v.__error };
      }
      return out;
    },
  };
}

export class CalcError extends Error {
  constructor(message, isExcelError) {
    super(message);
    this.isExcelError = !!isExcelError;
  }
}
