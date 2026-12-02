import fs from 'node:fs';
import { parseWorkbook } from '../../core/parse.js';
import { createOracle } from '../../core/oracle.js';
import { xlHelpers as xl } from '../../core/sandbox.js';
const wb = parseWorkbook(fs.readFileSync('test/fixtures/sheets/commissions.xlsx'), 'commissions.xlsx');
const o = createOracle(wb);
const T=[[0,0.02],[10000,0.03],[30000,0.045],[50000,0.06]];
for (let r=2;r<=41;r++){ const s=o.get('Reps!B'+r); const mine=xl.round(s*xl.vlookup(s,T,2),2)+(s>=40000?500:0); const hf=o.get('Reps!F'+r); if (Math.abs(mine-hf)>1e-9) console.log(r,s,o.get('Reps!C'+r),o.get('Reps!D'+r),hf,mine, s*xl.vlookup(s,T,2)); }
console.log(xl.round(2.675,2), xl.round(-2.5), xl.round(1234.5678,-2), o.evaluate('ROUND(2.675,2)','Reps'), o.evaluate('ROUND(5922*0.02,2)','Reps'), 5922*0.02);
