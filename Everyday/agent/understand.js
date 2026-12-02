// Stage "understand": Claude reads the sheet map and names inputs, outputs and blocks (Spec).
// Code validates every cell: inputs must be constants, outputs must be formulas.
import { callClaude, MODELS } from './claude.js';

// ---------- workbook helpers (shared with translate/repair/pipeline) ----------
export function normAddr(addr, defaultSheet) {
  if (!addr) return null;
  let s = String(addr).trim();
  let sheet = defaultSheet;
  const bang = s.lastIndexOf('!');
  if (bang >= 0) {
    sheet = s.slice(0, bang).trim();
    s = s.slice(bang + 1);
    if (sheet.startsWith("'") && sheet.endsWith("'")) sheet = sheet.slice(1, -1).replace(/''/g, "'");
  }
  s = s.replace(/\$/g, '').toUpperCase();
  if (s.includes(':')) s = s.split(':')[0];
  if (!/^[A-Z]{1,3}[0-9]{1,7}$/.test(s) || !sheet) return null;
  return `${sheet}!${s}`;
}
export function splitAddr(addr) {
  const bang = addr.lastIndexOf('!');
  return { sheet: addr.slice(0, bang), ref: addr.slice(bang + 1) };
}
export function getCell(workbook, addr) {
  if (!addr) return null;
  const { sheet, ref } = splitAddr(addr);
  const sh = workbook.sheets.find((x) => x.name === sheet)
    || workbook.sheets.find((x) => x.name.toLowerCase() === sheet.toLowerCase());
  if (!sh) return null;
  return sh.cells[ref] || null;
}
/** Canonical address with the sheet's real name (fixes case), or null if no such cell. */
export function resolveAddr(workbook, addr) {
  const n = normAddr(addr, workbook.sheets[0]?.name);
  if (!n) return null;
  const { sheet, ref } = splitAddr(n);
  const sh = workbook.sheets.find((x) => x.name === sheet)
    || workbook.sheets.find((x) => x.name.toLowerCase() === sheet.toLowerCase());
  if (!sh) return null;
  return `${sh.name}!${ref}`;
}
export function isFormula(cell) { return !!(cell && cell.f); }
export function isConstant(cell) { return !!(cell && !cell.f && cell.t !== 'z' && cell.v !== undefined && cell.v !== null && cell.v !== ''); }

export function camel(s, fallback = 'value') {
  const words = String(s || '')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return fallback;
  let out = words.map((w, i) => (i === 0 ? w.charAt(0).toLowerCase() + w.slice(1) : w.charAt(0).toUpperCase() + w.slice(1))).join('');
  if (/^[0-9]/.test(out)) out = `v${out}`;
  return out.slice(0, 40);
}
function uniqueName(name, used) {
  let n = name; let i = 2;
  while (used.has(n)) n = `${name}${i++}`;
  used.add(n);
  return n;
}

// ---------- schema (structured outputs) ----------
const nullableNumber = { anyOf: [{ type: 'number' }, { type: 'null' }] };
export const SPEC_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'summary', 'inputs', 'outputs', 'blocks'],
  properties: {
    title: { type: 'string', description: 'Short name of the calculation, in the sheet language' },
    summary: { type: 'string', description: 'One or two plain sentences: what this sheet calculates and for whom' },
    inputs: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['cell', 'name', 'label', 'unit', 'kind', 'min', 'max', 'options'],
        properties: {
          cell: { type: 'string', description: 'Qualified address, e.g. Price!B3' },
          name: { type: 'string', description: 'camelCase business name' },
          label: { type: 'string', description: 'Human label in the sheet language' },
          unit: { type: 'string', description: 'Unit such as USD, %, kg, months; empty string if none' },
          kind: { type: 'string', enum: ['number', 'integer', 'percent', 'choice', 'text'] },
          min: nullableNumber,
          max: nullableNumber,
          options: { type: 'array', items: { type: 'string' }, description: 'Allowed values for kind=choice, else empty' },
        },
      },
    },
    outputs: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['cell', 'name', 'label', 'unit'],
        properties: {
          cell: { type: 'string' },
          name: { type: 'string' },
          label: { type: 'string' },
          unit: { type: 'string' },
        },
      },
    },
    blocks: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'cells', 'explanation'],
        properties: {
          title: { type: 'string' },
          cells: { type: 'array', items: { type: 'string' }, description: 'Ranges or cells, e.g. Price!B4:B9' },
          explanation: { type: 'string', description: 'What this block does in plain business language' },
        },
      },
    },
  },
};

export const UNDERSTAND_SYSTEM = `You read business spreadsheets that money depends on (price quotes, estimates, commissions, budgets) and describe them so a program can be generated and a non-technical colleague can use the result as a form.

Rules:
- Inputs: cells a person types numbers or choices into (constants, never formulas) that flow into the results. Prefer the candidates you are given. Include every constant a user would realistically change for a new quote/estimate; leave fixed rates, lookup tables and reference data as constants (not inputs) unless they are clearly meant to be edited per calculation.
- Outputs: formula cells with the numbers a colleague or customer actually needs (totals, price, commission, margin). At most 8, most important first. Never choose a constant as an output.
- Names: camelCase English identifiers (e.g. unitPrice, volumeDiscount).
- Language: write labels, block titles, explanations, title and summary in the language the sheet's own text is written in (English sheet → English; German sheet → German). Never translate into another language. Prefer the sheet's own label text for labels.
- Kind: "percent" when the cell holds a rate stored as a fraction (0.15 = 15%); "integer" for counts; "choice" when the value must come from a fixed list (give options); "text" for free text; otherwise "number".
- min/max: a sensible realistic testing range around the current value (non-negative where negatives make no sense). Use null only when there is truly no bound. For percent stored as a fraction use fractions (0..1).
- Blocks: group the formula cells into the business steps of the calculation (e.g. "Volume discount", "Shipping", "Commission tiers") and explain each in one or two plain sentences, citing cells.
- Use only cell addresses that appear in the map, always qualified as Sheet!A1.`;

function candidatesText(graph, workbook) {
  const lines = [];
  const lab = graph.labels || {};
  const show = (a) => {
    const c = getCell(workbook, a);
    const v = c ? (c.f ? `=${c.f}` : JSON.stringify(c.v)) : '?';
    return `${a}${lab[a] ? ` "${lab[a]}"` : ''} ${v}`;
  };
  lines.push('Input candidates (constants that feed formulas):');
  for (const a of (graph.inputCandidates || []).slice(0, 120)) lines.push(`  ${show(a)}`);
  lines.push('Output candidates (formulas nothing else depends on):');
  for (const a of (graph.outputCandidates || []).slice(0, 60)) lines.push(`  ${show(a)}`);
  return lines.join('\n');
}

export function buildUnderstandPrompt({ sheetMap, graph, workbook }) {
  return `File: ${workbook.fileName}\n\nSHEET MAP\n${sheetMap}\n\nCANDIDATES (from code analysis)\n${candidatesText(graph, workbook)}\n\nDescribe this spreadsheet as JSON: title, summary, inputs, outputs, blocks.`;
}

// ---------- validation ----------
function defaultRange(kind, v) {
  if (kind === 'percent') return [0, Math.max(1, typeof v === 'number' ? Math.abs(v) * 2 : 1)];
  if (typeof v !== 'number' || !Number.isFinite(v)) return [0, 100];
  if (v === 0) return [0, 100];
  const a = v * 0.5; const b = v * 1.5;
  let lo = Math.min(a, b); let hi = Math.max(a, b);
  if (kind === 'integer') { lo = Math.floor(lo); hi = Math.ceil(hi); }
  return [lo, hi];
}

/** Validate and repair the model's spec against the workbook. Returns { spec, warnings }. */
export function validateSpec(raw, { workbook, graph }) {
  const warnings = [];
  const used = new Set();
  const seenCells = new Set();
  const inputs = [];
  for (const it of raw?.inputs || []) {
    const cell = resolveAddr(workbook, it.cell);
    const c = cell && getCell(workbook, cell);
    if (!c) { warnings.push(`Dropped input ${it.cell}: no such cell`); continue; }
    if (isFormula(c)) { warnings.push(`Dropped input ${cell}: it is a formula`); continue; }
    if (seenCells.has(cell)) continue;
    seenCells.add(cell);
    let kind = ['number', 'integer', 'percent', 'choice', 'text'].includes(it.kind) ? it.kind : 'number';
    const value = c.v;
    if (typeof value === 'string' && ['number', 'integer', 'percent'].includes(kind)) kind = it.options?.length ? 'choice' : 'text';
    if (typeof value === 'number' && kind === 'text') kind = 'number';
    if (typeof value === 'boolean') kind = 'choice';
    const input = { cell, name: uniqueName(camel(it.name || it.label, 'input'), used), label: it.label || graph?.labels?.[cell] || cell, kind, value };
    if (it.unit) input.unit = it.unit;
    if (['number', 'integer', 'percent'].includes(kind)) {
      let [lo, hi] = [it.min, it.max];
      const [dlo, dhi] = defaultRange(kind, value);
      if (typeof lo !== 'number' || !Number.isFinite(lo)) lo = dlo;
      if (typeof hi !== 'number' || !Number.isFinite(hi)) hi = dhi;
      if (lo > hi) [lo, hi] = [hi, lo];
      if (typeof value === 'number') { lo = Math.min(lo, value); hi = Math.max(hi, value); }
      if (lo === hi) hi = lo + 1;
      input.min = lo; input.max = hi;
    }
    if (kind === 'choice') {
      const opts = (it.options || []).map(String);
      if (typeof value === 'boolean') input.options = ['TRUE', 'FALSE'];
      else input.options = opts.includes(String(value)) ? opts : [String(value), ...opts];
    }
    inputs.push(input);
  }
  const outputs = [];
  for (const it of raw?.outputs || []) {
    const cell = resolveAddr(workbook, it.cell);
    const c = cell && getCell(workbook, cell);
    if (!c) { warnings.push(`Dropped output ${it.cell}: no such cell`); continue; }
    if (!isFormula(c)) { warnings.push(`Dropped output ${cell}: not a formula`); continue; }
    if (seenCells.has(cell)) continue;
    seenCells.add(cell);
    const o = { cell, name: uniqueName(camel(it.name || it.label, 'result'), used), label: it.label || graph?.labels?.[cell] || cell };
    if (it.unit) o.unit = it.unit;
    outputs.push(o);
    if (outputs.length >= 8) break;
  }
  // Fallbacks from code analysis
  if (!outputs.length) {
    for (const a of (graph?.outputCandidates || []).slice(0, 8)) {
      const c = getCell(workbook, a);
      if (!isFormula(c)) continue;
      outputs.push({ cell: a, name: uniqueName(camel(graph.labels?.[a] || a.split('!')[1], 'result'), used), label: graph.labels?.[a] || a });
    }
    if (outputs.length) warnings.push('Claude chose no valid results; using the formulas nothing else depends on.');
  }
  if (!inputs.length) {
    for (const a of (graph?.inputCandidates || []).slice(0, 12)) {
      const c = getCell(workbook, a);
      if (!isConstant(c)) continue;
      const kind = typeof c.v === 'number' ? 'number' : 'text';
      const inp = { cell: a, name: uniqueName(camel(graph.labels?.[a] || a.split('!')[1], 'input'), used), label: graph.labels?.[a] || a, kind, value: c.v };
      if (kind === 'number') { const [lo, hi] = defaultRange(kind, c.v); inp.min = lo; inp.max = hi; }
      inputs.push(inp);
    }
    if (inputs.length) warnings.push('Claude chose no valid inputs; using the constants that feed formulas.');
  }
  const blocks = [];
  for (const b of raw?.blocks || []) {
    const cells = (b.cells || []).map(String).filter((r) => {
      const first = resolveAddr(workbook, r);
      return !!first;
    });
    if (!b.title) continue;
    blocks.push({ title: b.title, cells, explanation: b.explanation || '' });
  }
  const spec = {
    title: raw?.title || workbook.fileName,
    summary: raw?.summary || '',
    inputs,
    outputs,
    blocks,
  };
  return { spec, warnings };
}

export async function understand({ workbook, graph, sheetMap, previousSpec, ledger, signal }) {
  const res = await callClaude({
    stage: 'understand',
    model: MODELS.understand,
    system: UNDERSTAND_SYSTEM,
    prompt: buildUnderstandPrompt({ sheetMap, graph, workbook, previousSpec }),
    schema: SPEC_SCHEMA,
    effort: 'medium',
    maxTokens: 24000,
    timeoutMs: 120000,
    ledger,
    signal,
  });
  const { spec, warnings } = validateSpec(res.data, { workbook, graph });
  return { spec, warnings, raw: res.data, call: res };
}
