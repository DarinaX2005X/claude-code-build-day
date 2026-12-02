import vm from 'node:vm';
import { xlHelpers } from '../../core/sandbox.js';
const src = `
const TIERS = [[0, 0.02], [10000, 0.03], [30000, 0.045], [50000, 0.06]];
function calculate(input) {
  const payouts = [];
  for (let i = 1; i <= 40; i++) { const sales = input['sales' + i]; payouts.push(xl.round(sales * xl.vlookup(sales, TIERS, 2, true), 2) + (sales >= input.bonusThreshold ? 500 : 0)); }
  return { totalPayout: xl.sum(payouts), averagePayout: xl.round(xl.average(payouts), 2) };
}
const inp = {}; for (let i = 1; i <= 40; i++) inp['sales' + i] = Math.random() * 1e5; inp.bonusThreshold = 40000;
let t = Date.now(); for (let k = 0; k < 10000; k++) calculate(inp); Date.now() - t;`;
for (const opts of [{}, { codeGeneration: { strings: false, wasm: false } }, { microtaskMode: 'afterEvaluate' }]) {
  const ctx = vm.createContext({ xl: xlHelpers }, opts);
  console.log(JSON.stringify(opts), vm.runInContext(src, ctx));
}
const ctx = vm.createContext({}, {});
vm.runInContext('var xl = (' + 'function(){return 1}' + ')()', ctx);
