// Coalmine API client. Relative URLs only. Every failure is an ApiError with a readable message.

export class ApiError extends Error {
  constructor(code, message, status = 0, extra = {}) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    Object.assign(this, extra); // e.g. errors[] from invalid_config
  }
}

const NORMAL_TIMEOUT = 15000;

async function request(path, { method = 'GET', body, timeout = NORMAL_TIMEOUT } = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeout);
  let res;
  try {
    res = await fetch(path, {
      method,
      signal: ctl.signal,
      headers: body === undefined ? { accept: 'application/json' } : { accept: 'application/json', 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (err) {
    if (err?.name === 'AbortError') throw new ApiError('timeout', 'The server did not answer in time. Check that it is running and try again.');
    throw new ApiError('network', 'Cannot reach the Coalmine server. Check that npm start is running, then try again.');
  } finally {
    clearTimeout(timer);
  }
  let data = null;
  const text = await res.text().catch(() => '');
  if (text) { try { data = JSON.parse(text); } catch { data = null; } }
  if (!res.ok) {
    const code = data?.code || (res.status === 404 ? 'not_found' : 'http_error');
    const message = data?.message || (res.status === 404 ? 'Not found.' : `The server answered ${res.status}.`);
    throw new ApiError(code, message, res.status, data && typeof data === 'object' ? { errors: data.errors } : {});
  }
  if (data === null && text) throw new ApiError('bad_response', 'The server sent an answer that is not JSON.', res.status);
  return data;
}

const enc = encodeURIComponent;

export const getStatus = () => request('/api/status');
export const getTargets = () => request('/api/targets');
export const getTarget = (id) => request(`/api/targets/${enc(id)}`);
export const validateConfig = (config) => request('/api/targets/validate', { method: 'POST', body: config, timeout: 30000 });
/** startRun({ target_id | config, kind = 'swarm', options? }) → { run_id } */
export const startRun = (spec) => request('/api/runs', { method: 'POST', body: { kind: 'swarm', ...spec } });
export const fixRun = (id) => request(`/api/runs/${enc(id)}/fix`, { method: 'POST', body: {} });
export const getRun = (id) => request(`/api/runs/${enc(id)}`);
export const listSaved = () => request('/api/saved');
export const getSaved = (id) => request(`/api/saved/${enc(id)}`, { timeout: 30000 });
export const getCompare = () => request('/api/compare');

/**
 * streamRun(id, onEvent, { onState }) → close()
 * onEvent(event) gets each parsed event once. The server replays from the start for late subscribers.
 * After run.end or regression.end we close on the next connection drop, so it never reconnects.
 * onState('open' | 'reconnecting' | 'closed') reports the connection.
 */
export function streamRun(id, onEvent, { onState } = {}) {
  let es = null;
  let closed = false;
  let ended = false;
  const seen = new Set();
  const close = () => { closed = true; es?.close(); onState?.('closed'); };
  es = new EventSource(`/api/runs/${enc(id)}/events`);
  es.onopen = () => onState?.('open');
  es.onmessage = (m) => {
    if (closed) return;
    const key = m.lastEventId;
    if (key !== '' && seen.has(key)) return; // a reconnect replayed an event we already delivered
    if (key !== '') seen.add(key);
    let ev;
    try { ev = JSON.parse(m.data); } catch { return; }
    try { onEvent(ev); } catch (err) { console.error(err); }
    if (ev.type === 'run.end' || ev.type === 'regression.end') ended = true;
  };
  es.onerror = () => {
    if (closed) return;
    if (ended) { close(); return; } // the server hangs up after the last event; do not reconnect
    if (es.readyState === EventSource.CLOSED) { closed = true; onState?.('closed'); } else onState?.('reconnecting');
  };
  return close;
}
