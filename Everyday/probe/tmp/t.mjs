import fs from 'node:fs';
import { parseWorkbook } from '../../core/parse.js';
import { buildGraph } from '../../core/graph.js';
import { makeCases } from '../../core/sample.js';
import { prove } from '../../core/prove.js';
const wb = parseWorkbook(fs.readFileSync('test/fixtures/sheets/commissions.xlsx'), 'commissions.xlsx');
const g = buildGraph(wb);
console.log(g.inputCandidates.length, g.outputCandidates, g.formulaCells.length, Object.keys(g.thresholds).length, g.thresholds['Reps!B2']);
const inputs = [];
for (let i = 0; i < 40; i++) inputs.push({ cell: `Reps!B${i + 2}`, name: `sales${i + 1}`, kind: 'number', min: 0, max: 100000, value: wb.sheets[0].cells[`B${i + 2}`].v });
inputs.push({ cell: 'Settings!B1', name: 'bonusThreshold', kind: 'number', value: 40000 });
const spec = { inputs, outputs: [{ cell: 'Reps!F42', name: 'totalPayout' }, { cell: 'Reps!F43', name: 'averagePayout' }] };
const program = `
const TIERS = [[0, 0.02], [10000, 0.03], [30000, 0.045], [50000, 0.06]];
function calculate(input) {
  const payouts = [];
  for (let i = 1; i <= 40; i++) {
    const sales = input['sales' + i];
    const rate = xl.vlookup(sales, TIERS, 2, true);
    const bonus = sales >= input.bonusThreshold ? 500 : 0;
    payouts.push(xl.round(sales * rate, 2) + bonus);
  }
  return { totalPayout: xl.sum(payouts), averagePayout: xl.round(xl.average(payouts), 2) };
}`;
let t = performance.now();
const cases = makeCases(spec, g, { n: 10000, seed: 7 });
console.log('cases', cases.length, Math.round(performance.now() - t), 'ms', cases.filter(c=>c.kind==='edge').length);
const r = prove({ workbook: wb, spec, program, cases });
console.log(r.matched, r.ms, JSON.stringify(r.cases.map(c=>[c.kind,c.expected,c.actual])));
