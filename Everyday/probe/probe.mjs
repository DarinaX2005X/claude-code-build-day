import * as XLSX from 'xlsx';
import * as fs from 'node:fs'; XLSX.set_fs(fs);
import { HyperFormula } from 'hyperformula';
// build a tiny pricing workbook with SheetJS
const ws = XLSX.utils.aoa_to_sheet([
  ['Qty', 120], ['Unit price', 9.5], ['Discount', null], ['Subtotal', null], ['Total', null]
]);
ws['B3'] = { t: 'n', f: 'IF(B1>100,0.1,0)' };
ws['B4'] = { t: 'n', f: 'B1*B2' };
ws['B5'] = { t: 'n', f: "B4*(1-B3)+Rates!A1" };
const ws2 = XLSX.utils.aoa_to_sheet([[5]]);
const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Price'); XLSX.utils.book_append_sheet(wb, ws2, 'Rates');
XLSX.writeFile(wb, 'probe/t.xlsx');
const wb2 = XLSX.readFile('probe/t.xlsx', { cellFormula: true });
const sheets = {};
for (const name of wb2.SheetNames) {
  const s = wb2.Sheets[name]; const r = XLSX.utils.decode_range(s['!ref']);
  const rows = [];
  for (let R = 0; R <= r.e.r; R++) { const row = []; for (let C = 0; C <= r.e.c; C++) { const c = s[XLSX.utils.encode_cell({r:R,c:C})]; row.push(!c ? null : c.f ? '=' + c.f : c.v); } rows.push(row); }
  sheets[name] = rows;
}
console.log(JSON.stringify(sheets));
const hf = HyperFormula.buildFromSheets(sheets, { licenseKey: 'gpl-v3' });
const id = hf.getSheetId('Price');
console.log('total', hf.getCellValue({ sheet: id, row: 4, col: 1 }));
hf.setCellContents({ sheet: id, row: 0, col: 1 }, [[50]]);
console.log('total qty50', hf.getCellValue({ sheet: id, row: 4, col: 1 }));
let t = performance.now();
for (let i = 0; i < 10000; i++) { hf.setCellContents({ sheet: id, row: 0, col: 1 }, [[Math.random()*1000]]); hf.getCellValue({ sheet: id, row: 4, col: 1 }); }
console.log('10k evals ms', Math.round(performance.now() - t));
