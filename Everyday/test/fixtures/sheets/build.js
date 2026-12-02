// Builds the core test fixtures. Run directly to (re)write the .xlsx files next to this script:
//   node test/fixtures/sheets/build.js
import * as XLSX from 'xlsx';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

XLSX.set_fs(fs);

const n = (v) => ({ t: 'n', v });
const s = (v) => ({ t: 's', v });
const f = (formula, v = 0) => ({ t: typeof v === 'string' ? 's' : 'n', v, f: formula });

function sheet(cells, extra = {}) {
  const ws = {};
  let maxR = 0;
  let maxC = 0;
  for (const [a1, cell] of Object.entries(cells)) {
    ws[a1] = cell;
    const { r, c } = XLSX.utils.decode_cell(a1);
    maxR = Math.max(maxR, r);
    maxC = Math.max(maxC, c);
  }
  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: maxR, c: maxC } });
  return Object.assign(ws, extra);
}

function book(sheets, { names = [], hidden = [] } = {}) {
  const wb = XLSX.utils.book_new();
  for (const [name, ws] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, ws, name);
  wb.Workbook = wb.Workbook || {};
  wb.Workbook.Names = names;
  wb.Workbook.Sheets = wb.SheetNames.map((nm) => ({ name: nm, Hidden: hidden.includes(nm) ? 1 : 0 }));
  return wb;
}

const write = (wb, bookType = 'xlsx') => Buffer.from(XLSX.write(wb, { type: 'buffer', bookType }));

/** Quote with quantity tiers (VLOOKUP into a sheet whose name has a space), a defined name and a hidden sheet. */
export function pricingBook() {
  const quote = sheet({
    A1: s('Quantity'), B1: n(120),
    A2: s('Unit price'), B2: n(9.5),
    A3: s('Discount'), B3: f("VLOOKUP(B1,'Tier table'!$A$2:$B$5,2,TRUE)", 0.05),
    A4: s('Subtotal'), B4: f('ROUND(B1*B2,2)', 1140),
    A5: s('Discount amount'), B5: f('ROUND(B4*B3,2)', 57),
    A6: s('Shipping'), B6: f('IF(B4>500,0,25)', 0),
    A7: s('Tax'), B7: f('ROUND((B4-B5)*TaxRate,2)', 216.6),
    A8: s('Total'), B8: f('B4-B5+B6+B7', 1299.6),
  }, { '!merges': [XLSX.utils.decode_range('A10:B10')] });
  quote.A10 = s('Prices valid 30 days');
  quote['!ref'] = 'A1:B10';
  const tiers = sheet({
    A1: s('Min qty'), B1: s('Discount'),
    A2: n(0), B2: n(0), A3: n(100), B3: n(0.05), A4: n(500), B4: n(0.1), A5: n(1000), B5: n(0.15),
  });
  const rates = sheet({ A1: s('Tax rate'), B1: n(0.2) });
  const notes = sheet({ A1: s('internal') });
  return book({ Quote: quote, 'Tier table': tiers, Rates: rates, Notes: notes }, {
    names: [{ Name: 'TaxRate', Ref: 'Rates!$B$1' }],
    hidden: ['Notes'],
  });
}

/** A sales sheet with the classic mistakes, plus a circular pair and an external link. */
export function mistakesBook() {
  const cells = { A1: s('Item'), B1: s('Qty'), C1: s('Price'), D1: s('Amount'), E1: s('With fee'), F1: s('Fee rate') };
  const qty = [3, 5, 2, 7, 4, 6, 8];
  const price = [10, 20, 12, 15, 9, 11, 30];
  for (let i = 0; i < 7; i++) {
    const r = i + 2;
    cells[`A${r}`] = s(`Item ${i + 1}`);
    cells[`B${r}`] = n(qty[i]);
    cells[`C${r}`] = n(price[i]);
    cells[`D${r}`] = f(`B${r}*C${r}`, qty[i] * price[i]);
  }
  cells.C4 = s('12');                 // number stored as text, used in arithmetic
  cells.D5 = n(100);                  // typed over the formula run (should be =B5*C5 = 105)
  cells.D6 = f('B6*C5', 60);          // inconsistent: points at the row above
  for (let r = 2; r <= 8; r++) {
    cells[`E${r}`] = f(`D${r}*F${r}`, 0);
    if (r !== 5) cells[`F${r}`] = n(0.1); // F5 is a gap in the fee-rate column
  }
  cells.A9 = s('Total');
  cells.D9 = f('SUM(D2:D7)', 0);      // misses D8
  cells.H2 = { t: 'e', v: 0x17, f: '#REF!*2' };
  cells.H3 = f('[1]Prices!$A$1*2', 0);
  const sales = sheet(cells);
  const loop = sheet({ A1: f('B1+1', 0), B1: f('A1*2', 0), C1: f('A1+5', 0) });
  return book({ Sales: sales, Loop: loop });
}

export const REPS = 40;

/** Commissions for 40 reps: 160+ formulas, tier lookup, bonus threshold, grand total. */
export function commissionsBook() {
  const cells = { A1: s('Rep'), B1: s('Sales'), C1: s('Rate'), D1: s('Commission'), E1: s('Bonus'), F1: s('Payout') };
  for (let i = 0; i < REPS; i++) {
    const r = i + 2;
    const sales = 5000 + ((i * 7919) % 60000);
    cells[`A${r}`] = s(`Rep ${i + 1}`);
    cells[`B${r}`] = n(sales);
    cells[`C${r}`] = f(`VLOOKUP(B${r},Tiers!$A$2:$B$5,2,TRUE)`);
    cells[`D${r}`] = f(`ROUND(B${r}*C${r},2)`);
    cells[`E${r}`] = f(`IF(B${r}>=Settings!$B$1,Settings!$B$2,0)`);
    cells[`F${r}`] = f(`D${r}+E${r}`);
  }
  const last = REPS + 1;
  cells[`A${last + 1}`] = s('Total payout');
  cells[`F${last + 1}`] = f(`SUM(F2:F${last})`);
  cells[`A${last + 2}`] = s('Average payout');
  cells[`F${last + 2}`] = f(`ROUND(AVERAGE(F2:F${last}),2)`);
  const tiers = sheet({
    A1: s('From'), B1: s('Rate'),
    A2: n(0), B2: n(0.02), A3: n(10000), B3: n(0.03), A4: n(30000), B4: n(0.045), A5: n(50000), B5: n(0.06),
  });
  const settings = sheet({ A1: s('Bonus threshold'), B1: n(40000), A2: s('Bonus'), B2: n(500) });
  return book({ Reps: sheet(cells), Tiers: tiers, Settings: settings });
}

/** A job estimate whose subtotal misses the labour line, with a text Region input. */
export function estimateBook() {
  const estimate = sheet({
    A1: s('Line'), B1: s('Hours'), C1: s('Rate'), D1: s('Amount'),
    A2: s('Materials'), D2: n(1200),
    A3: s('Permits'), D3: n(300),
    A4: s('Equipment'), D4: n(450),
    A5: s('Labour'), B5: n(40), C5: n(55), D5: f('B5*C5'),
    A6: s('Subtotal'), D6: f('SUM(D2:D4)'),
    A8: s('Region'), B8: s('EU'),
    A9: s('VAT'), D9: f('IF(B8="EU",D6*0.2,0)'),
    A10: s('Shipping'), D10: f('VLOOKUP(B8,Zones!$A$2:$B$4,2,FALSE)'),
    A11: s('Total'), D11: f('D6+D9+D10'),
  });
  const zones = sheet({ A1: s('Zone'), B1: s('Shipping'), A2: s('EU'), B2: n(80), A3: s('US'), B3: n(120), A4: s('UK'), B4: n(95) });
  return book({ Estimate: estimate, Zones: zones });
}

/** A formula over a whole column and a huge rectangle. */
export function hugeRefBook() {
  const cells = { A1: n(1), A2: n(2), A3: n(3), B1: f('SUM(A:A)'), C1: f('SUM(A1:XFD1048576)') };
  return book({ Big: sheet(cells) });
}

export const fixtures = {
  'pricing.xlsx': () => write(pricingBook()),
  'pricing.xls': () => write(pricingBook(), 'biff8'),
  'pricing.ods': () => write(pricingBook(), 'ods'),
  'mistakes.xlsx': () => write(mistakesBook()),
  'commissions.xlsx': () => write(commissionsBook()),
  'estimate.xlsx': () => write(estimateBook()),
  'huge-ref.xlsx': () => write(hugeRefBook()),
  'values-only.csv': () => Buffer.from('Name,Amount\nA,10\nB,20\n'),
};

export const fixtureDir = path.dirname(fileURLToPath(import.meta.url));

export function loadFixture(name) {
  const file = path.join(fixtureDir, name);
  if (fs.existsSync(file)) return fs.readFileSync(file);
  return fixtures[name]();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const [name, make] of Object.entries(fixtures)) {
    fs.writeFileSync(path.join(fixtureDir, name), make());
    console.log('wrote', name);
  }
}
