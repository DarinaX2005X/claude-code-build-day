import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { parseWorkbook, SheetError } from '../core/parse.js';
import { loadFixture, fixtures } from './fixtures/sheets/build.js';

const code = (fn) => {
  try { fn(); } catch (err) {
    assert.ok(err instanceof SheetError, `expected SheetError, got ${err}`);
    assert.ok(err.userMessage && err.userMessage.length > 10);
    return err.code;
  }
  assert.fail('expected an error');
};

test('parses the pricing xlsx into the Workbook contract', () => {
  const wb = parseWorkbook(loadFixture('pricing.xlsx'), 'pricing.xlsx');
  assert.equal(wb.format, 'xlsx');
  assert.deepEqual(wb.sheets.map((s) => s.name), ['Quote', 'Tier table', 'Rates', 'Notes']);
  const quote = wb.sheets[0];
  assert.deepEqual(quote.cells.B1, { v: 120, t: 'n', w: '120' });
  assert.equal(quote.cells.B8.f, 'B4-B5+B6+B7');
  assert.equal(quote.cells.B3.f, "VLOOKUP(B1,'Tier table'!$A$2:$B$5,2,TRUE)");
  assert.deepEqual(quote.merges, ['A10:B10']);
  assert.deepEqual(wb.names, [{ name: 'TaxRate', ref: 'Rates!$B$1' }]);
  assert.deepEqual(wb.flags.hiddenSheets, ['Notes']);
  assert.equal(wb.flags.macros, false);
  assert.equal(wb.flags.noFormulas, false);
});

test('reads ods and xls containers', () => {
  const ods = parseWorkbook(loadFixture('pricing.ods'), 'pricing.ods');
  assert.equal(ods.format, 'ods');
  assert.equal(ods.sheets[0].cells.B3.f.includes('[.'), false, 'OpenDocument range syntax is normalised');
  const xls = parseWorkbook(fixtures['pricing.xls'](), 'pricing.xls');
  assert.equal(xls.format, 'xls');
  assert.equal(xls.sheets[0].cells.B1.v, 120);
});

test('flags external links and keeps cached error text', () => {
  const wb = parseWorkbook(loadFixture('mistakes.xlsx'), 'mistakes.xlsx');
  assert.equal(wb.flags.externalLinks.length, 1);
  assert.match(wb.flags.externalLinks[0], /Sales!H3/);
  assert.deepEqual(wb.sheets[0].cells.H2, { v: '#REF!', t: 'e', f: '#REF!*2' });
  assert.equal(wb.sheets[0].cells.C4.t, 's');
});

test('csv with values only parses but is flagged', () => {
  const wb = parseWorkbook(loadFixture('values-only.csv'), 'values.csv');
  assert.equal(wb.format, 'csv');
  assert.equal(wb.flags.noFormulas, true);
  assert.match(wb.warnings[0], /No formulas/);
  assert.equal(wb.sheets[0].cells.B2.v, 10);
});

test('rejects empty, random, oversized and encrypted files with a user message', () => {
  assert.equal(code(() => parseWorkbook(Buffer.alloc(0), 'a.xlsx')), 'empty');
  const random = Buffer.alloc(4096);
  for (let i = 0; i < random.length; i++) random[i] = (i * 7919 + 13) % 256;
  assert.equal(code(() => parseWorkbook(random, 'a.bin')), 'not-a-spreadsheet');
  assert.equal(code(() => parseWorkbook(random, 'a.xlsx')), 'damaged');
  assert.equal(code(() => parseWorkbook(Buffer.alloc(9 * 1024 * 1024, 65), 'a.csv')), 'too-large');

  const cfb = XLSX.CFB.utils.cfb_new();
  XLSX.CFB.utils.cfb_add(cfb, '/EncryptionInfo', Buffer.from([4, 0, 4, 0, 0x40, 0, 0, 0, 0, 0, 0, 0]));
  XLSX.CFB.utils.cfb_add(cfb, '/EncryptedPackage', Buffer.alloc(64, 1));
  const encrypted = Buffer.from(XLSX.CFB.write(cfb, { type: 'buffer' }));
  assert.equal(code(() => parseWorkbook(encrypted, 'secret.xlsx')), 'encrypted');
});

test('rejects workbooks with too many cells', () => {
  const rows = [];
  for (let r = 0; r < 501; r++) rows.push(Array.from({ length: 400 }, (_, c) => r + c));
  const csv = Buffer.from(rows.map((r) => r.join(',')).join('\n'));
  assert.equal(code(() => parseWorkbook(csv, 'big.csv')), 'too-large');
});

test('damaged workbooks: wrong signature, text renamed .xlsx/.xls, truncated zip', () => {
  const damagedMessage = (buf, name) => {
    try { parseWorkbook(buf, name); } catch (err) {
      assert.equal(err.code, 'damaged', `${name}: ${err.code}`);
      assert.equal(err.userMessage, 'This file is damaged or is not really an Excel workbook.');
      return;
    }
    assert.fail(`${name} parsed`);
  };
  const ok = loadFixture('pricing.xlsx');
  damagedMessage(Buffer.from('Name,Amount\nA,10\n'), 'renamed.xlsx');
  damagedMessage(Buffer.from('Name,Amount\nA,10\n'), 'renamed.xls');
  damagedMessage(Buffer.from('Name,Amount\nA,10\n'), 'renamed.ods');
  damagedMessage(ok.subarray(0, Math.floor(ok.length / 2)), 'truncated.xlsx');
  damagedMessage(Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), Buffer.alloc(500, 7)]), 'garbage.xlsx');
  // A real workbook with a wrong extension still opens; csv stays csv.
  assert.equal(parseWorkbook(ok, 'pricing.ods').sheets[0].name, 'Quote');
  assert.equal(parseWorkbook(loadFixture('values-only.csv'), 'v.csv').format, 'csv');
});
