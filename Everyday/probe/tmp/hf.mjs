import { HyperFormula } from 'hyperformula';
const hf = HyperFormula.buildFromSheets({ S: [["'100", '=A1*2', '=SUM(A1:A2)', '=C9', '=1/0', '=FOOBAR(1)', '=TaxRate*2', '=E1+1'], [5, '#REF!', '=B2', '=A2>3', '=TEXT(1,"0")', "'=x", '=XLOOKUP(1,A1:A2,A1:A2)', '=IFS(1>0,1)']], 'Two Words': [[3]] },
  { licenseKey: 'gpl-v3', evaluateNullToZero: true, leapYear1900: true, nullDate: { year: 1899, month: 12, day: 30 }, useColumnIndex: true },
  [{ name: 'TaxRate', expression: "='Two Words'!$A$1" }]);
const id = hf.getSheetId('S');
const vals = hf.getSheetValues(id);
console.log(JSON.stringify(vals, (k, v) => v && v.type ? { type: v.type, value: v.value } : v));
console.log(hf.getCellValue({sheet:id,row:0,col:3}));
