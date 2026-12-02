// Stage "translate": Claude writes a readable JS program that replicates the sheet exactly.
import { callClaude, MODELS } from './claude.js';
import { getCell, splitAddr } from './understand.js';

export const PROGRAM_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['program', 'notes'],
  properties: {
    program: { type: 'string', description: 'Complete JavaScript source defining function calculate(input) { ... }' },
    notes: { type: 'string', description: 'One or two sentences: anything surprising about the sheet that the program reproduces on purpose' },
  },
};

function colNum(letters) { let n = 0; for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64); return n; }
function refKey(ref) {
  const m = /^([A-Z]+)(\d+)$/.exec(ref);
  return m ? [Number(m[2]), colNum(m[1])] : [0, 0];
}

/** All cells the outputs depend on (transitively), ordered by sheet then row then column. */
export function dependencyCone(spec, graph, workbook, limit = 2500) {
  const seen = new Set();
  const stack = spec.outputs.map((o) => o.cell);
  const prec = graph?.precedents || {};
  while (stack.length) {
    const a = stack.pop();
    if (seen.has(a)) continue;
    seen.add(a);
    for (const p of prec[a] || []) if (!seen.has(p)) stack.push(p);
  }
  const sheetOrder = new Map(workbook.sheets.map((s, i) => [s.name, i]));
  const cells = [...seen].sort((x, y) => {
    const X = splitAddr(x); const Y = splitAddr(y);
    const so = (sheetOrder.get(X.sheet) ?? 99) - (sheetOrder.get(Y.sheet) ?? 99);
    if (so) return so;
    const [rx, cx] = refKey(X.ref); const [ry, cy] = refKey(Y.ref);
    return rx - ry || cx - cy;
  });
  return { cells: cells.slice(0, limit), truncated: cells.length > limit, total: cells.length };
}

export function coneText(spec, graph, workbook) {
  const { cells, truncated, total } = dependencyCone(spec, graph, workbook);
  const inputByCell = new Map(spec.inputs.map((i) => [i.cell, i]));
  const outputByCell = new Map(spec.outputs.map((o) => [o.cell, o]));
  const lab = graph?.labels || {};
  const lines = [];
  for (const a of cells) {
    const c = getCell(workbook, a);
    let line = a;
    if (lab[a]) line += ` [${lab[a]}]`;
    if (inputByCell.has(a)) line += ` INPUT input.${inputByCell.get(a).name} (current ${JSON.stringify(c?.v)})`;
    else if (c?.f) line += ` =${c.f}`;
    else line += ` = ${c ? JSON.stringify(c.v) : 'blank'}`;
    if (c?.f && c.v !== undefined) line += `   → ${JSON.stringify(c.v)}`;
    if (outputByCell.has(a)) line += `   OUTPUT ${outputByCell.get(a).name}`;
    lines.push(line);
  }
  if (truncated) lines.push(`… (${total - cells.length} more cells not shown)`);
  return lines.join('\n');
}

export function translateSystem(xlHelpersDoc) {
  return `You translate a business spreadsheet into one readable JavaScript program that gives EXACTLY the same numbers as the sheet for any inputs.

Write: function calculate(input) { ... return { <outputName>: value, ... }; }
- input.<name> holds each input (names given). Every other cell is a constant: write its value literally.
- Use named intermediate variables that mirror the sheet's business blocks, in calculation order.
- Before each meaningful line put a comment citing the cell, e.g. // Price!F12 volume discount
- Lookup tables and ranges become literal arrays (const rates = [[0, 0.02], [1000, 0.03]];).
- You may use only Math and the xl.* helpers documented below. No other globals, no require/import, no I/O, no Date, no randomness. Plain function declarations and const/let are fine.
- Replicate the sheet EXACTLY, including quirks and bugs (hardcoded numbers, ranges that miss a row, odd rounding, comparisons with < vs <=). Never fix or "improve" the logic; bugs are reported separately.
- Excel semantics matter: blank cells are 0 in arithmetic, rounding is half away from zero (use xl.round), TRUE/FALSE are booleans, text compares case-insensitively.
- Excel errors: where the sheet would produce #DIV/0!, #N/A or #VALUE!, use the helpers that throw them (xl.div, xl.vlookup, xl.match, xl.num, xl.error) so the error propagates as in Excel; IFERROR is xl.iferror(() => expr, fallback).
- The sandbox rejects these words anywhere in code, even inside strings: require, import, process, constructor, prototype, Function, eval, fetch, globalThis. Rephrase labels if needed.
- Return every output named in the spec, with the same names. Return raw unrounded values unless the sheet itself rounds.

xl helpers available:
${xlHelpersDoc || '(xl helpers doc not available: use Math only)'}`;
}

export function specText(spec) {
  const ins = spec.inputs.map((i) => `- input.${i.name} ← ${i.cell} "${i.label}" kind=${i.kind}${i.unit ? ` unit=${i.unit}` : ''} current=${JSON.stringify(i.value)}`).join('\n');
  const outs = spec.outputs.map((o) => `- ${o.name} ← ${o.cell} "${o.label}"`).join('\n');
  const blocks = (spec.blocks || []).map((b) => `- ${b.title} (${b.cells.join(', ')}): ${b.explanation}`).join('\n');
  return `Title: ${spec.title}\n${spec.summary}\n\nINPUTS\n${ins}\n\nOUTPUTS (return exactly these keys)\n${outs}\n\nBLOCKS\n${blocks}`;
}

export function buildTranslatePrompt({ spec, graph, workbook }) {
  return `${specText(spec)}\n\nALL CELLS THE OUTPUTS DEPEND ON (address [label] formula → current value)\n${coneText(spec, graph, workbook)}\n\nWrite the program as JSON { program, notes }.`;
}

export function cleanProgram(src) {
  let s = String(src || '').trim();
  const fence = s.match(/```(?:js|javascript)?\s*([\s\S]*?)```/);
  if (fence) s = fence[1].trim();
  return s;
}

export async function translate({ spec, graph, workbook, xlHelpersDoc, ledger, signal }) {
  const res = await callClaude({
    stage: 'translate',
    model: MODELS.translate,
    system: translateSystem(xlHelpersDoc),
    prompt: buildTranslatePrompt({ spec, graph, workbook }),
    schema: PROGRAM_SCHEMA,
    effort: 'medium',
    maxTokens: 48000,
    timeoutMs: 180000,
    ledger,
    signal,
  });
  return { program: cleanProgram(res.data.program), notes: res.data.notes || '', call: res };
}
