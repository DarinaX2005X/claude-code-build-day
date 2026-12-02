// PDF helpers: page count, single-page extraction (pdf-lib) and page rendering (pdfjs + @napi-rs/canvas).
import { PDFDocument } from 'pdf-lib';
import { createCanvas } from '@napi-rs/canvas';

export const MAX_BYTES = 30 * 1024 * 1024;
export const MAX_PAGES = 80;

export class InputError extends Error {
  constructor(message, code = 'bad_input') { super(message); this.code = code; }
}

export function assertPdf(buf) {
  if (!buf || buf.length === 0) throw new InputError('The file is empty.', 'empty');
  if (buf.length > MAX_BYTES) throw new InputError(`The PDF is ${(buf.length / 1048576).toFixed(1)} MB; the limit is 30 MB.`, 'too_big');
  const head = buf.subarray(0, 1024).toString('latin1');
  if (!head.includes('%PDF-')) throw new InputError('This file is not a PDF.', 'not_pdf');
}

export async function pageCount(buf) {
  try {
    const doc = await PDFDocument.load(buf, { ignoreEncryption: true, updateMetadata: false });
    return doc.getPageCount();
  } catch (e) {
    throw new InputError('The PDF could not be opened. It may be damaged.', 'broken_pdf');
  }
}

export async function extractPages(buf, pages) {
  const src = await PDFDocument.load(buf, { ignoreEncryption: true, updateMetadata: false });
  const out = await PDFDocument.create();
  const idx = pages.map((p) => p - 1).filter((i) => i >= 0 && i < src.getPageCount());
  const copied = await out.copyPages(src, idx);
  copied.forEach((p) => out.addPage(p));
  return Buffer.from(await out.save());
}

let pdfjsPromise;
async function pdfjs() {
  pdfjsPromise ??= import('pdfjs-dist/legacy/build/pdf.mjs');
  return pdfjsPromise;
}

// Render one page to PNG. Returns {png, width, height}.
export async function renderPage(buf, pageNumber, scale = 2.5) {
  const lib = await pdfjs();
  const task = lib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, verbosity: 0 });
  const doc = await task.promise;
  try {
    const page = await doc.getPage(pageNumber);
    const viewport = page.getViewport({ scale });
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, canvas, viewport }).promise;
    return { canvas, width: canvas.width, height: canvas.height };
  } finally {
    await task.destroy();
  }
}

// Crop a rendered page by a fractional bbox [x0,y0,x1,y1] (top-left origin) with padding.
export function cropPng(rendered, bbox, pad = 0.015) {
  const { canvas, width, height } = rendered;
  let [x0, y0, x1, y1] = bbox.map(Number);
  if (![x0, y0, x1, y1].every(Number.isFinite) || x1 <= x0 || y1 <= y0) [x0, y0, x1, y1] = [0, 0, 1, 1];
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(1, x1 + pad); y1 = Math.min(1, y1 + pad);
  const sx = Math.round(x0 * width), sy = Math.round(y0 * height);
  const sw = Math.max(8, Math.round((x1 - x0) * width)), sh = Math.max(8, Math.round((y1 - y0) * height));
  const out = createCanvas(sw, sh);
  out.getContext('2d').drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
  return out.toBuffer('image/png');
}

export function pagePng(rendered) {
  return rendered.canvas.toBuffer('image/png');
}
