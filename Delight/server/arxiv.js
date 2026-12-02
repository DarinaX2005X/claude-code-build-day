// Turn what a person types into an arXiv id, and fetch the PDF.
import { InputError, MAX_BYTES } from './pipeline/pdf.js';

const NEW_ID = /(\d{4}\.\d{4,5})(v\d+)?/;
const OLD_ID = /([a-z\-]+(?:\.[A-Z]{2})?\/\d{7})(v\d+)?/i;

export function parseArxiv(input) {
  const s = String(input ?? '').trim();
  if (!s) throw new InputError('Paste an arXiv link or id, for example 2003.06031.', 'empty');
  if (s.length > 300) throw new InputError('That is too long to be an arXiv link.', 'not_arxiv');
  let m = s.match(NEW_ID);
  if (m && (/arxiv\.org/i.test(s) || /^(arxiv:)?\s*\d{4}\.\d{4,5}(v\d+)?$/i.test(s))) return m[1] + (m[2] ?? '');
  m = s.match(OLD_ID);
  if (m && (/arxiv\.org/i.test(s) || /^(arxiv:)?\s*[a-z\-]+(\.[A-Z]{2})?\/\d{7}(v\d+)?$/i.test(s))) return m[1] + (m[2] ?? '');
  if (/^https?:\/\//i.test(s)) throw new InputError('Only arXiv links are supported. For other papers, drop the PDF here instead.', 'not_arxiv');
  throw new InputError('That does not look like an arXiv id. It should look like 2003.06031 or arxiv.org/abs/2003.06031.', 'not_arxiv');
}

export async function fetchArxivPdf(id, { signal } = {}) {
  const url = `https://arxiv.org/pdf/${id}`;
  let res;
  try {
    res = await fetch(url, { signal, redirect: 'follow', headers: { 'User-Agent': 'Thaw/0.1 (living-article builder; hackathon project)' } });
  } catch {
    throw new InputError('Could not reach arxiv.org. Check the connection, or drop the PDF here instead.', 'offline');
  }
  if (res.status === 404) throw new InputError(`arXiv has no paper ${id}.`, 'not_found');
  if (!res.ok) throw new InputError(`arXiv answered ${res.status} for ${id}. Try again in a minute, or drop the PDF here.`, 'arxiv_error');
  const len = Number(res.headers.get('content-length') || 0);
  if (len > MAX_BYTES) throw new InputError(`The PDF is ${(len / 1048576).toFixed(0)} MB; the limit is 30 MB.`, 'too_big');
  const buf = Buffer.from(await res.arrayBuffer());
  return { pdf: buf, absUrl: `https://arxiv.org/abs/${id}`, pdfUrl: url };
}
