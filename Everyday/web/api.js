// Tieout API client. Every function throws an Error with a human `userMessage`, never hangs
// (each request has a timeout) and accepts an AbortSignal.

const TIMEOUT = { read: 15000, write: 30000, upload: 90000 };

export class ApiError extends Error {
  constructor(userMessage, { status = 0, code = '', retryHint = '', aborted = false } = {}) {
    super(userMessage);
    this.name = 'ApiError';
    this.userMessage = userMessage;
    this.status = status; this.code = code; this.retryHint = retryHint; this.aborted = aborted;
  }
}

async function request(path, { method = 'GET', body, headers = {}, signal, timeout = TIMEOUT.read } = {}) {
  const ac = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ac.abort(); }, timeout);
  const onAbort = () => ac.abort();
  if (signal) { if (signal.aborted) ac.abort(); else signal.addEventListener('abort', onAbort, { once: true }); }
  try {
    let res;
    try {
      res = await fetch(path, { method, body, headers, signal: ac.signal, cache: 'no-store' });
    } catch (e) {
      if (signal && signal.aborted) throw new ApiError('Cancelled.', { aborted: true });
      if (timedOut) throw new ApiError('The server did not answer in time. Check that Tieout is still running, then try again.', { code: 'timeout' });
      throw new ApiError('Could not reach the server. Check that Tieout is running and try again.', { code: 'network' });
    }
    let data = null;
    const text = await res.text().catch(() => '');
    if (text) { try { data = JSON.parse(text); } catch (e) { data = null; } }
    if (!res.ok) {
      const msg = (data && (data.error?.userMessage || (typeof data.error === 'string' ? data.error : '') || data.message)) || `The server answered ${res.status}.`;
      throw new ApiError(msg, { status: res.status, code: data?.code || '', retryHint: data?.error?.retryHint || data?.retryHint || '' });
    }
    if (data === null) throw new ApiError('The server sent an answer Tieout could not read.', { status: res.status });
    return data;
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', onAbort);
  }
}

const enc = encodeURIComponent;
const json = (inputs, version) => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(version == null ? { inputs } : { inputs, version }), timeout: TIMEOUT.write });

export const getExamples = async (o = {}) => (await request('/api/examples', o)).examples || [];
export const openExample = (slug, o = {}) => request(`/api/examples/${enc(slug)}/open`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}', timeout: TIMEOUT.write, ...o });
export const getTools = async (o = {}) => (await request('/api/tools', o)).tools || [];
export const getTool = (id, o = {}) => request(`/api/tools/${enc(id)}`, o);
export const getVersion = (id, v, o = {}) => request(`/api/tools/${enc(id)}/versions/${enc(v)}`, o);
export const getJob = (jobId, o = {}) => request(`/api/jobs/${enc(jobId)}`, o);
export const calculate = (id, inputs, version, o = {}) => request(`/api/tools/${enc(id)}/calculate`, { ...json(inputs, version), ...o });
export const getCalculations = async (id, o = {}) => (await request(`/api/tools/${enc(id)}/calculations`, o)).calculations || [];

/** Upload a spreadsheet: a new tool, or a new version of `toolId`. Raw body, file name in x-file-name. */
export function uploadSheet(file, { toolId, signal } = {}) {
  const path = toolId ? `/api/tools/${enc(toolId)}/versions` : '/api/tools';
  return request(path, {
    method: 'POST', body: file, signal, timeout: TIMEOUT.upload,
    headers: { 'x-file-name': enc(file.name || 'sheet'), 'content-type': 'application/octet-stream' },
  });
}

/** Poll a job every `every` ms until it is done or failed. onUpdate(job) on each answer. Resolves with the final job. */
export async function pollJob(jobId, onUpdate, { signal, every = 700, maxMs = 6 * 60 * 1000 } = {}) {
  const t0 = Date.now();
  let failures = 0;
  for (;;) {
    if (signal && signal.aborted) throw new ApiError('Cancelled.', { aborted: true });
    let job;
    try { job = await getJob(jobId, { signal }); failures = 0; }
    catch (e) {
      if (e.aborted || e.status === 404 || ++failures >= 4) throw e;
    }
    if (job) {
      onUpdate && onUpdate(job);
      if (job.status !== 'running' && job.status !== 'queued') return job;
    }
    if (Date.now() - t0 > maxMs) throw new ApiError('This is taking longer than expected. The server may have stopped; upload the file again.', { code: 'timeout' });
    await new Promise((resolve, reject) => {
      const t = setTimeout(resolve, every);
      if (signal) signal.addEventListener('abort', () => { clearTimeout(t); reject(new ApiError('Cancelled.', { aborted: true })); }, { once: true });
    });
  }
}

/* A file chosen on one screen and uploaded on the progress screen (/tool/new). Screens call
   stashUpload(file, { toolId }) and navigate('/tool/new'). */
let pending = null;
export function stashUpload(file, { toolId = null } = {}) { pending = { file, toolId }; }
export function takeUpload() { const p = pending; pending = null; return p; }

/** Checks done before any upload. Returns null when fine, else { kind, title, text }. */
export const ACCEPT = ['.xlsx', '.xls', '.xlsm', '.ods', '.csv'];
export const MAX_BYTES = 8 * 1024 * 1024;
export function checkFile(file) {
  const name = file.name || 'This file';
  const ext = (name.match(/\.[^.]+$/) || [''])[0].toLowerCase();
  if (!ACCEPT.includes(ext)) return { kind: 'unsupported', title: ext ? `${ext} files are not spreadsheets Tieout reads` : 'This file has no extension Tieout recognizes', text: 'Tieout reads xlsx, xls, xlsm, ods and csv files. Save the sheet in one of those formats and choose it again.' };
  if (file.size === 0) return { kind: 'empty', title: 'This file is empty', text: `${name} has no content. Choose the saved spreadsheet, not a new blank one.` };
  if (file.size > MAX_BYTES) return { kind: 'large', title: 'This file is larger than 8 MB', text: `${name} is ${(file.size / 1048576).toFixed(1)} MB. Remove pictures and archived data, save it again and choose the smaller file.` };
  return null;
}
