// Stage "repair": show Claude the counterexamples from the proof and ask for a corrected full program.
import { callClaude, MODELS } from './claude.js';
import { translateSystem, buildTranslatePrompt, PROGRAM_SCHEMA, cleanProgram } from './translate.js';

export const MAX_REPAIR_ROUNDS = 3;

const PROGRAM_PATCH_SCHEMA = {
  ...PROGRAM_SCHEMA,
  properties: {
    program: PROGRAM_SCHEMA.properties.program,
    notes: { type: 'string', description: 'One sentence: what was wrong and what you changed' },
  },
};

function short(v) {
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Number(v.toPrecision(12)));
  return JSON.stringify(v);
}
function objLine(o) {
  return Object.entries(o || {}).map(([k, v]) => `${k}=${short(v)}`).join(', ');
}

/** Human-readable counterexamples for the prompt (bounded size). */
export function mismatchText(proof, { maxCases = 8, maxTraceCells = 60 } = {}) {
  const lines = [];
  lines.push(`Proof: ${proof.matched} of ${proof.total} cases match the sheet; ${proof.mismatched} differ${proof.unsupported ? `, ${proof.unsupported} unsupported` : ''}. Tolerance: ${JSON.stringify(proof.tolerance)}.`);
  const cases = (proof.cases || []).slice(0, maxCases);
  cases.forEach((c, i) => {
    lines.push(`\nCounterexample ${i + 1}${c.kind ? ` (${c.kind})` : ''}`);
    lines.push(`  inputs: ${objLine(c.inputs)}`);
    lines.push(`  sheet (expected): ${objLine(c.expected)}`);
    lines.push(`  program (actual): ${objLine(c.actual)}`);
    if (c.error) lines.push(`  program error: ${String(c.error).slice(0, 300)}`);
    if (c.trace && typeof c.trace === 'object') {
      // core oracle.trace → [{ cell, formula, value }]; also accept { cell: value } or { output: [...] }
      let entries = [];
      if (Array.isArray(c.trace)) entries = c.trace.map((t) => [t.cell, t.value]);
      else {
        for (const [k, v] of Object.entries(c.trace)) {
          if (Array.isArray(v)) for (const t of v) entries.push([t.cell, t.value]);
          else entries.push([k, v]);
        }
      }
      const seen = new Set();
      entries = entries.filter(([k]) => k && !seen.has(k) && seen.add(k)).slice(0, maxTraceCells);
      if (entries.length) lines.push(`  sheet intermediate cells: ${entries.map(([k, v]) => `${k}=${short(v)}`).join(', ')}`);
    }
  });
  return lines.join('\n');
}

/**
 * One repair round. Either `proof` (mismatches) or `compileError` must be given.
 * Returns { program, notes, call }.
 */
export async function repair({ spec, graph, workbook, xlHelpersDoc, program, proof, compileError, round, ledger, signal }) {
  let feedback;
  if (compileError) {
    feedback = `Your program could not run: ${String(compileError).slice(0, 800)}\nFix it and return the complete corrected program.`;
  } else {
    feedback = `${mismatchText(proof)}\n\nFind which sheet step your program gets wrong (compare with the intermediate cells), fix it, and return the complete corrected program. Keep everything that already matches. Still replicate the sheet exactly, including its quirks.`;
  }
  const messages = [
    { role: 'user', content: buildTranslatePrompt({ spec, graph, workbook }) },
    { role: 'assistant', content: JSON.stringify({ program, notes: '' }) },
    { role: 'user', content: `Repair round ${round}.\n${feedback}` },
  ];
  const res = await callClaude({
    stage: 'repair',
    model: MODELS.repair,
    system: translateSystem(xlHelpersDoc),
    messages,
    schema: PROGRAM_PATCH_SCHEMA,
    effort: 'medium',
    maxTokens: 48000,
    timeoutMs: 180000,
    ledger,
    signal,
  });
  return { program: cleanProgram(res.data.program), notes: res.data.notes || '', call: res };
}
