// Read a spreadsheet file into the Workbook contract (see .vibemachina/PLAN.md).
import * as XLSX from 'xlsx';
import * as fs from 'node:fs';

XLSX.set_fs(fs);

export const MAX_BYTES = 8 * 1024 * 1024;
export const MAX_CELLS = 200000;

export class SheetError extends Error {
  constructor(code, userMessage, cause) {
    super(`${code}: ${userMessage}`);
    this.code = code;
    this.userMessage = userMessage;
    if (cause) this.cause = cause;
  }
}

const ZIP = [0x50, 0x4b, 0x03, 0x04];
const CFB = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];

function startsWith(buf, sig) {
  return sig.every((b, i) => buf[i] === b);
}

/** Decide the container format from bytes, falling back to the extension. */
function sniff(buf, fileName) {
  const ext = (/\.([a-z0-9]+)$/i.exec(fileName || '') || [])[1]?.toLowerCase() || '';
  if (startsWith(buf, ZIP)) {
    if (ext === 'ods') return 'ods';
    if (ext === 'xlsm') return 'xlsm';
    return 'xlsx';
  }
  if (startsWith(buf, CFB)) return 'xls';
  const head = buf.subarray(0, 4096).toString('utf8');
  const markup = /^\s*<\?xml|^\s*<(html|table|Workbook)/i.test(head);
  // A binary extension without its container signature is damaged, even if the bytes look like text.
  if (['xlsx', 'xlsm', 'xltx', 'xltm', 'ods'].includes(ext) && !(ext === 'ods' && markup)) throw damaged();
  if (ext === 'xls' && !markup) throw damaged();
  if (markup) return ext === 'ods' ? 'ods' : 'xls';
  if (looksLikeText(buf)) return 'csv';
  return null;
}

const DAMAGED_MESSAGE = 'This file is damaged or is not really an Excel workbook.';
const damaged = (cause) => new SheetError('damaged', DAMAGED_MESSAGE, cause);

function looksLikeText(buf) {
  const sample = buf.subarray(0, 8192);
  let bad = 0;
  for (const b of sample) if (b === 0 || (b < 0x09) || (b > 0x0d && b < 0x20)) bad++;
  return bad / Math.max(1, sample.length) < 0.01;
}

const EXTERNAL_RE = /\[[^\]]+\][^!]*!|'[^']*[\\/][^']*'!|https?:\/\//i;

export function parseWorkbook(buffer, fileName = 'upload.xlsx') {
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
  if (!buf.length) throw new SheetError('empty', 'The file is empty. Please upload the spreadsheet again.');
  if (buf.length > MAX_BYTES) throw new SheetError('too-large', `The file is ${(buf.length / 1048576).toFixed(1)} MB; the limit is 8 MB.`);
  const format = sniff(buf, fileName);
  if (!format) throw new SheetError('not-a-spreadsheet', 'This file does not look like a spreadsheet (xlsx, xls, xlsm, ods or csv).');

  const wb = readWithSheetJS(buf, format);
  const warnings = [];
  const flags = { macros: !!wb.vbaraw, externalLinks: [], hiddenSheets: [], noFormulas: false };
  const sheetMeta = (wb.Workbook && wb.Workbook.Sheets) || [];
  const sheets = [];
  let cellCount = 0;
  let formulaCount = 0;

  wb.SheetNames.forEach((name, i) => {
    if (sheetMeta[i] && sheetMeta[i].Hidden) flags.hiddenSheets.push(name);
    const ws = wb.Sheets[name] || {};
    const cells = {};
    for (const key of Object.keys(ws)) {
      if (key[0] === '!') continue;
      const cell = toCell(ws[key]);
      if (!cell) continue;
      cells[key] = cell;
      if (++cellCount > MAX_CELLS) throw new SheetError('too-large', `The workbook has more than ${MAX_CELLS.toLocaleString('en')} filled cells; that is above our limit.`);
      if (cell.f) {
        formulaCount++;
        const ext = EXTERNAL_RE.exec(cell.f);
        if (ext && flags.externalLinks.length < 50) flags.externalLinks.push(`${name}!${key}: ${ext[0]}`);
      }
    }
    sheets.push({ name, ref: ws['!ref'] || '', cells, merges: (ws['!merges'] || []).map((m) => XLSX.utils.encode_range(m)) });
  });

  const names = ((wb.Workbook && wb.Workbook.Names) || [])
    .filter((n) => n.Name && !/^_xlnm\./i.test(n.Name) && !n.Hidden)
    .map((n) => ({ name: n.Name, ref: String(n.Ref || '').replace(/^=/, ''), ...(n.Sheet !== undefined ? { scope: wb.SheetNames[n.Sheet] } : {}) }));
  for (const n of names) if (EXTERNAL_RE.test(n.ref)) flags.externalLinks.push(`name ${n.name}: ${n.ref}`);

  if (!formulaCount) {
    flags.noFormulas = true;
    warnings.push('No formulas found: the sheet holds only values, so there is no calculation to translate.');
  }
  if (flags.macros) warnings.push('The workbook contains macros; they are not translated.');
  if (flags.externalLinks.length) warnings.push('Some formulas link to other files; those values cannot be recomputed.');
  if (flags.hiddenSheets.length) warnings.push(`Hidden sheets: ${flags.hiddenSheets.join(', ')}.`);
  return { fileName, format, sheets, names, flags, warnings, stats: { cells: cellCount, formulas: formulaCount } };
}

function readWithSheetJS(buf, format) {
  try {
    return XLSX.read(buf, {
      type: 'buffer', cellFormula: true, cellNF: false, cellHTML: false, cellText: true,
      bookVBA: true, cellDates: false, sheetStubs: false, WTF: false, ...(format === 'csv' ? { raw: false } : {}),
    });
  } catch (err) {
    const msg = String(err && err.message);
    // "Unsupported ZIP encryption" comes from damaged zips; real Office encryption says password.
    if (/password/i.test(msg)) throw new SheetError('encrypted', 'The file is password-protected. Please remove the password in Excel (File → Info → Protect Workbook) and upload again.', err);
    if (format !== 'csv') throw damaged(err); // a zip/OLE container that does not open: truncated or corrupt
    throw new SheetError('not-a-spreadsheet', 'We could not read this file as a spreadsheet. It may be damaged or in an unsupported format.', err);
  }
}

const ERROR_TEXT = { 0x00: '#NULL!', 0x07: '#DIV/0!', 0x0f: '#VALUE!', 0x17: '#REF!', 0x1d: '#NAME?', 0x24: '#NUM!', 0x2a: '#N/A', 0x2b: '#GETTING_DATA' };

function toCell(c) {
  if (!c) return null;
  const f = c.f ? cleanFormula(String(c.f).replace(/^=/, '')) : undefined;
  let t = c.t;
  let v = c.v === undefined ? null : c.v;
  // A formula saved without its result (files written by openpyxl, SheetJS and other libraries)
  // comes back as type 'e' with no value at all; a real error result always has an error code.
  if (t === 'e' && f && c.v === undefined && c.w === undefined) { t = 'n'; v = null; }
  else if (t === 'e') v = c.w || ERROR_TEXT[c.v] || '#ERROR!';
  else if (t === 'd') { t = 'n'; v = c.v instanceof Date ? dateToSerial(c.v) : Number(c.v); }
  else if (t === 'z' && !f) return null;
  if (t === 's' && v !== null) v = String(v);
  const cell = { v, t };
  if (f) cell.f = f;
  if (c.w !== undefined && t !== 'e') cell.w = c.w;
  return cell;
}

function dateToSerial(d) {
  return (d.getTime() - Date.UTC(1899, 11, 30)) / 86400000;
}

/** SheetJS leaves some OpenDocument range syntax behind ([.A1:.B2]); turn it into Excel syntax. */
function cleanFormula(f) {
  if (!f.includes('[.')) return f;
  return f.replace(/\[\.(\$?[A-Z]+\$?\d+)(?::\.?(\$?[A-Z]+\$?\d+))?\]/g, (m, a, b) => (b ? `${a}:${b}` : a));
}
