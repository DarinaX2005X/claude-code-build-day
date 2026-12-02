import { xlHelpers as xl } from '../../core/sandbox.js';
const TIERS = [[0, 0.02], [10000, 0.03], [30000, 0.045], [50000, 0.06]];
function calculate(input) {
  const payouts = [];
  for (let i = 1; i <= 40; i++) { const sales = input['sales' + i]; payouts.push(xl.round(sales * xl.vlookup(sales, TIERS, 2, true), 2) + (sales >= input.bonusThreshold ? 500 : 0)); }
  return { totalPayout: xl.sum(payouts), averagePayout: xl.round(xl.average(payouts), 2) };
}
const inp = {}; for (let i = 1; i <= 40; i++) inp['sales' + i] = Math.random() * 1e5; inp.bonusThreshold = 40000;
let t = performance.now(); for (let k = 0; k < 10000; k++) calculate(inp); console.log('host 10k', Math.round(performance.now() - t));
t = performance.now(); for (let k = 0; k < 10000; k++) JSON.parse(JSON.stringify(inp)); console.log('json 10k', Math.round(performance.now() - t));
