import { compileProgram } from '../../core/sandbox.js';
const p = compileProgram(`
const TIERS = [[0, 0.02], [10000, 0.03], [30000, 0.045], [50000, 0.06]];
function calculate(input) {
  const payouts = [];
  for (let i = 1; i <= 40; i++) { const sales = input['sales' + i]; payouts.push(xl.round(sales * xl.vlookup(sales, TIERS, 2, true), 2) + (sales >= input.bonusThreshold ? 500 : 0)); }
  return { totalPayout: xl.sum(payouts), averagePayout: xl.round(xl.average(payouts), 2) };
}`);
const inp = {}; for (let i = 1; i <= 40; i++) inp['sales' + i] = Math.random() * 1e5; inp.bonusThreshold = 40000;
let t = performance.now(); for (let k = 0; k < 10000; k++) p.run(inp); console.log('sandbox 10k ms', Math.round(performance.now() - t));
const many = Array.from({ length: 10000 }, () => inp);
t = performance.now(); for (let k = 0; k < 10000; k += 500) p.runMany(many.slice(k, k + 500)); console.log('runMany 10k ms', Math.round(performance.now() - t));
