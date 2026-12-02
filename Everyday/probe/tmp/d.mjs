import fs from 'node:fs';
import { parseWorkbook } from '../../core/parse.js';
import { createOracle } from '../../core/oracle.js';
const wb = parseWorkbook(fs.readFileSync('test/fixtures/sheets/commissions.xlsx'), 'commissions.xlsx');
const o = createOracle(wb);
for (const c of ['B2','C2','D2','E2','F2']) console.log(c, wb.sheets[0].cells[c], o.get('Reps!'+c));
console.log(o.hf.getCellFormula({sheet:0,row:1,col:2}), o.hf.getSheetNames());
