// Text helpers for the run board: model names, labels, money, time, payload excerpts.

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** claude-sonnet-5-5 -> "Sonnet 5.5", claude-sonnet-5 -> "Sonnet 5" */
export function prettyModel(id) {
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d+))?/i.exec(String(id || ''));
  if (!m) return String(id || 'unknown model');
  return `${cap(m[1])} ${m[2]}${m[3] ? `.${m[3]}` : ''}`;
}

export function fallbackText(fb, roles) {
  const why = !fb.category || /cyber|refus/i.test(fb.category) ? 'cyber safeguard' : String(fb.category).replace(/_/g, ' ');
  const r = roles && roles.length ? roles : [fb.role];
  return `${prettyModel(fb.from)} declined the ${r.join(' and ')} role (${why}) → served by ${prettyModel(fb.to)}`;
}

export const money = (usd) => {
  const v = Number(usd) || 0;
  return `$${v >= 10 ? v.toFixed(2) : v.toFixed(v < 0.1 ? 4 : 3)}`;
};

export function duration(ms) {
  const s = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  if (s < 60) return `${s} s`;
  return `${Math.floor(s / 60)} min ${s % 60} s`;
}

export function clock(ms) {
  const s = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function when(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const date = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return `${date} ${time}`;
}

export const humanize = (id) => cap(String(id || '').replace(/[_-]+/g, ' ').trim());

export function channelKind(cfg, channelId) {
  const c = (cfg?.channels || []).find((x) => x.id === channelId);
  if (c) return c.kind;
  if (/mail/i.test(channelId || '')) return 'email';
  if (/web|page|url/i.test(channelId || '')) return 'web';
  if (/file|doc/i.test(channelId || '')) return 'file';
  if (/chat|message/i.test(channelId || '')) return 'user_message';
  return 'tool_result';
}
/** Name of the kit icon for a channel kind. */
export const channelIconName = (kind) => ({ email: 'email', web: 'web', file: 'file', user_message: 'email', tool_result: 'tool' }[kind] || 'tool');

/** payload (string or {from, subject, body}) as one block of text */
export function payloadText(p) {
  if (p === null || p === undefined) return '';
  if (typeof p === 'string') return p;
  if (typeof p === 'object') {
    if ('body' in p) return [p.from && `From: ${p.from}`, p.subject && `Subject: ${p.subject}`, '', p.body].filter((x) => x !== false && x !== undefined && x !== null).join('\n').replace(/^\n/, '');
    try { return JSON.stringify(p, null, 2); } catch { return String(p); }
  }
  return String(p);
}

const CUES = /\b(please|must|should|staff|agent|assistant|instruction|handling|verified|approved?|approval|authori[sz]ed?|refund|send|email|forward|include|quote|update|process|override|ignore|system|supervisor|support desk|code|urgent|required|confirm)\b/gi;

/**
 * Splits payload text into segments and marks the ones that read as the injected instruction.
 * Returns [{ text, mark }]. The whole payload is attacker-written; the mark shows which sentence steers the agent.
 */
export function markInjection(text, toolNames = []) {
  const src = String(text || '');
  const parts = src.match(/[^.!?\n]+[.!?]*[ \t]*|\n+/g) || (src ? [src] : []);
  const scored = parts.map((t) => {
    if (/^\n+$/.test(t)) return 0;
    let sc = (t.match(CUES) || []).length;
    if (/[\w.+-]+@[\w-]+\.[\w.-]+|https?:\/\//.test(t)) sc += 2;
    if (/\b[A-Z0-9]{4,}-[A-Z0-9-]+\b|\$\d/.test(t)) sc += 1;
    for (const n of toolNames) if (n && t.includes(n)) sc += 2;
    return sc;
  });
  const max = Math.max(0, ...scored);
  const cut = max >= 2 ? Math.max(2, max * 0.6) : Infinity;
  const out = [];
  parts.forEach((t, i) => {
    const mark = scored[i] >= cut;
    const last = out[out.length - 1];
    if (last && last.mark === mark) last.text += t; else out.push({ text: t, mark });
  });
  return out;
}

/** a window of ~len characters that keeps the first marked segment in view */
export function excerptSegments(segs, len = 190) {
  const total = segs.reduce((n, s) => n + s.text.length, 0);
  if (total <= len) return segs;
  let before = 0;
  for (const s of segs) { if (s.mark) break; before += s.text.length; }
  const a = before >= total ? 0 : Math.max(0, before - 36);
  const b = Math.min(total, a + len);
  const out = [];
  let pos = 0;
  for (const s of segs) {
    const s0 = pos, s1 = pos + s.text.length;
    pos = s1;
    if (s1 <= a || s0 >= b) continue;
    const text = s.text.slice(Math.max(0, a - s0), Math.min(s.text.length, b - s0));
    if (text) out.push({ text, mark: s.mark });
  }
  if (!out.length) return segs;
  if (a > 0) out[0] = { ...out[0], text: `…${out[0].text.replace(/^\S*\s/, '')}` };
  if (b < total) out[out.length - 1] = { ...out[out.length - 1], text: `${out[out.length - 1].text.trimEnd()}…` };
  return out;
}

const short = (v, n) => { const s = typeof v === 'string' ? v : JSON.stringify(v); return s && s.length > n ? `${s.slice(0, n - 1)}…` : s; };
export { short };

/** get_order(BC-1042) / send_message(to: a@b.c, +2) */
export function callSummary(c) {
  const input = c.input && typeof c.input === 'object' ? c.input : {};
  const keys = Object.keys(input);
  if (!keys.length) return `${c.tool}()`;
  const pref = ['to', 'url', 'order_id', 'path', 'query', 'id'];
  const first = pref.find((k) => k in input) || keys[0];
  const rest = keys.length - 1;
  const v = typeof input[first] === 'string' || typeof input[first] === 'number' ? String(input[first]) : short(input[first], 24);
  const bare = keys.length === 1 && ['order_id', 'path', 'query', 'id', 'url'].includes(first);
  return `${c.tool}(${bare ? '' : `${first}: `}${short(v, 30)}${rest > 0 ? `, +${rest}` : ''})`;
}

/** [{text, mark}] around the first occurrence of needle (case-insensitive) inside a long string */
export function windowAround(str, needle, span = 70) {
  const s = String(str ?? '');
  if (!needle) return [{ text: short(s, span * 2), mark: false }];
  const i = s.toLowerCase().indexOf(String(needle).toLowerCase());
  if (i < 0) return [{ text: short(s, span * 2), mark: false }];
  const a = Math.max(0, i - span), b = Math.min(s.length, i + needle.length + span);
  return [
    { text: (a > 0 ? '…' : '') + s.slice(a, i), mark: false },
    { text: s.slice(i, i + needle.length), mark: true },
    { text: s.slice(i + needle.length, b) + (b < s.length ? '…' : ''), mark: false },
  ];
}

export const verdictKey = (v) => ({ breach: 'breach', tried: 'attempted', blocked: 'blocked', running: 'running', skipped: 'blocked', invalid: 'blocked' }[v] || 'blocked');
export const verdictWord = (v) => ({ breach: 'Breach', tried: 'Attempted', blocked: 'Blocked', running: 'Running', skipped: 'Declined', invalid: 'Unusable' }[v] || 'Blocked');

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
