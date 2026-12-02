// Baseline: what one prompt in an ordinary chat gives.
// For each proven saved run, Claude Sonnet 5.5 gets the whole sheet as a dump
// (every cell with its value and formula, as a chat would see an uploaded file)
// and the list of input and result cells, with one plain request:
// "write a JavaScript function that computes these results exactly like the sheet".
// No dependency cone, no Excel-semantics helpers, no counterexamples, no repair.
// The answer is then checked by the same 10,000-input proof as Tieout's program.
// Usage: node eval/baseline.js [--limit N]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseWorkbook, buildGraph, sheetMap, createOracle, makeCases, compileProgram, prove } from '../core/index.js';
import { callClaude, createLedger } from '../agent/claude.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const savedDir = path.join(root, 'runs', 'saved');
const li = process.argv.indexOf('--limit');
const limit = li > 0 ? Number(process.argv[li + 1]) : 100;

const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['program'],
  properties: { program: { type: 'string', description: 'JavaScript source defining function calculate(input) { ... return {...} }' } },
};

async function one(slug) {
  const run = JSON.parse(fs.readFileSync(path.join(savedDir, slug, 'run.json'), 'utf8'));
  const srcFile = fs.readdirSync(path.join(savedDir, slug)).find((f) => f !== 'run.json');
  const wb = parseWorkbook(fs.readFileSync(path.join(savedDir, slug, srcFile)), srcFile);
  const graph = buildGraph(wb);
  const dump = sheetMap(wb, graph, { maxChars: 60000 });
  const io = [
    'Inputs (read them from the `input` object):',
    ...run.spec.inputs.map((i) => `- input.${i.name} = cell ${i.cell}`),
    'Results (return an object with exactly these keys):',
    ...run.spec.outputs.map((o) => `- ${o.name} = cell ${o.cell}`),
  ].join('\n');
  const prompt = `Here is my spreadsheet "${srcFile}":\n\n${dump}\n\n${io}\n\nConvert this spreadsheet into a JavaScript function \`calculate(input)\` that computes these results exactly like the spreadsheet does. Use plain JavaScript only (Math is available, no imports).`;
  const ledger = createLedger();
  const res = await callClaude({ stage: 'baseline', model: 'claude-sonnet-5-5', prompt, schema: SCHEMA, maxTokens: 48000, ledger });
  const oracle = createOracle(wb);
  const cases = makeCases(run.spec, graph, { n: 10000, seed: 1, oracle, workbook: wb });
  let proof, compileError = null;
  try {
    const program = compileProgram(res.data.program);
    proof = prove({ workbook: wb, spec: run.spec, program, cases, oracle });
  } catch (e) { compileError = e.message; }
  oracle.close?.();
  const first = run.rounds?.[0];
  return {
    slug, baselineMatched: proof?.matched ?? 0, total: proof?.total ?? cases.length, compileError,
    tieoutFirstDraft: first?.matched ?? null, tieoutFinal: run.proof?.matched ?? null, usd: +res.usd.toFixed(4),
  };
}

const slugs = fs.readdirSync(savedDir).filter((s) => {
  const f = path.join(savedDir, s, 'run.json');
  return fs.existsSync(f) && JSON.parse(fs.readFileSync(f, 'utf8')).status === 'proved';
}).slice(0, limit);

const rows = [];
let next = 0;
async function worker() {
  while (next < slugs.length) {
    const slug = slugs[next++];
    try {
      const r = await one(slug);
      rows.push(r);
      console.log(`${slug.slice(0, 48).padEnd(48)} one prompt ${r.baselineMatched}/${r.total}${r.compileError ? ' (does not run: ' + r.compileError.slice(0, 60) + ')' : ''}  Tieout first ${r.tieoutFirstDraft} final ${r.tieoutFinal}`);
    } catch (e) { rows.push({ slug, error: e.userMessage || e.message }); console.log(slug, 'ERROR', e.message); }
  }
}
await Promise.all([worker(), worker(), worker()]);
const ok = rows.filter((r) => !r.error);
const summary = {
  ranAt: new Date().toISOString(), model: 'claude-sonnet-5-5', workbooks: ok.length,
  baselineFullyMatched: ok.filter((r) => r.baselineMatched === r.total).length,
  baselineDoesNotRun: ok.filter((r) => r.compileError).length,
  baselineMeanMatchShare: +(ok.reduce((s, r) => s + r.baselineMatched / r.total, 0) / (ok.length || 1)).toFixed(4),
  tieoutFullyMatched: ok.filter((r) => r.tieoutFinal === r.total).length,
  usd: +ok.reduce((s, r) => s + r.usd, 0).toFixed(3),
};
fs.writeFileSync(path.join(root, 'eval', 'baseline-results.json'), JSON.stringify({ summary, rows }, null, 1));
console.log(JSON.stringify(summary, null, 1));
