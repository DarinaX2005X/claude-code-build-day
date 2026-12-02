import fs from 'node:fs';
import { parseWorkbook } from '../../core/parse.js';
import { createOracle } from '../../core/oracle.js';
const wb = parseWorkbook(fs.readFileSync('test/fixtures/sheets/commissions.xlsx'), 'commissions.xlsx');
const o = createOracle(wb);
const hf = o.hf;
let t = performance.now();
for (let k = 0; k < 500; k++) { const v = {}; for (let i = 0; i < 40; i++) v[`Reps!B${i + 2}`] = Math.random() * 1e5; o.setInputs(v); o.get('Reps!F42'); }
console.log('per-cell sets, ms/case', (performance.now() - t) / 500);
t = performance.now();
for (let k = 0; k < 500; k++) { const col = []; for (let i = 0; i < 40; i++) col.push([Math.random() * 1e5]); hf.setCellContents({ sheet: 0, row: 1, col: 1 }, col); o.get('Reps!F42'); }
console.log('block set, ms/case', (performance.now() - t) / 500);
t = performance.now();
for (let k = 0; k < 500; k++) { hf.setCellContents({ sheet: 0, row: 1, col: 1 }, [[Math.random() * 1e5]]); o.get('Reps!F42'); }
console.log('single set, ms/case', (performance.now() - t) / 500);
