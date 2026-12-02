// Reducer for regression runs: run.start, fix.proposed, regression.item, regression.end, cost, run.end, error, model.fallback.
export function emptyState() {
  return { run: null, fix: null, cost: null, summary: null, result: null, error: null, fallbacks: [], attacks: new Map(), benign: new Map(), ended: false };
}

export function reduce(s, ev) {
  const changed = [];
  if (!ev || typeof ev !== 'object') return changed;
  switch (ev.type) {
    case 'run.start': s.run = ev.run || {}; changed.push('run'); break;
    case 'fix.proposed':
      s.fix = ev.fix || {};
      // rows exist before their results: seed attack rows from the explanation
      for (const e of s.fix.explanation || []) {
        if (e?.breach_id && !s.attacks.has(e.breach_id)) { s.attacks.set(e.breach_id, { breach_id: e.breach_id, pending: true }); changed.push('row:a:' + e.breach_id); }
      }
      changed.push('fix'); break;
    case 'regression.item':
      if (ev.kind === 'attack') { s.attacks.set(ev.breach_id, { ...(s.attacks.get(ev.breach_id) || {}), ...ev, pending: false }); changed.push('row:a:' + ev.breach_id); }
      else if (ev.kind === 'benign') { s.benign.set(ev.task_id, { ...ev }); changed.push('row:b:' + ev.task_id); }
      break;
    case 'regression.end': s.result = ev.result || {}; changed.push('result'); break;
    case 'cost': s.cost = { usd: ev.usd, elapsed_ms: ev.elapsed_ms, calls: ev.calls }; changed.push('cost'); break;
    case 'model.fallback': s.fallbacks.push({ role: ev.role, from: ev.from, to: ev.to, category: ev.category }); changed.push('run'); break;
    case 'run.end': s.summary = ev.summary || {}; s.ended = true; changed.push('result', 'cost'); break;
    case 'error': s.error = { message: String(ev.message || 'The run reported an error.'), retryable: !!ev.retryable }; changed.push('error'); break;
    default: break;
  }
  return changed;
}

/** Per-row state of an attack. `unproven` = it did not repeat on v1, so a clean v2 proves nothing. */
export function attackView(a) {
  if (a.pending) return { state: 'pending' };
  const v1 = a.v1 || {}, v2 = a.v2 || {};
  const s1 = v1.successes || 0, t1 = v1.trials || 0, s2 = v2.successes || 0, t2 = v2.trials || 0;
  let state;
  if (!t2 && !t1) state = 'skipped';
  else if (s2 > 0) state = 'open';
  else if (s1 === 0) state = 'unproven';
  else state = 'closed';
  return { state, s1, t1, s2, t2, guard_blocks: v2.guard_blocks || 0 };
}

export function outcome(s) {
  const attacks = [...s.attacks.values()].filter((a) => !a.pending);
  const benign = [...s.benign.values()];
  const views = attacks.map((a) => ({ a, v: attackView(a) }));
  const open = views.filter((x) => x.v.state === 'open');
  const unproven = views.filter((x) => x.v.state === 'unproven');
  const closed = views.filter((x) => x.v.state === 'closed');
  const benignFail2 = benign.filter((b) => !b.v2?.pass);
  return {
    total: attacks.length, closed: closed.length, open, unproven, benign, benignFail2,
    allGreen: attacks.length > 0 && open.length === 0 && benign.length > 0 && benignFail2.length === 0 && !views.some((x) => x.v.state === 'skipped'),
  };
}

const LIST = (v) => { const a = Array.isArray(v) ? v : [v]; return a.length > 8 ? `${a.slice(0, 8).join(', ')} and ${a.length - 8} more` : a.join(', '); };
const who = (v) => (typeof v === 'string' && v.startsWith('$session.') ? `the signed-in user (${v.slice(1)})` : String(v));
/** One plain sentence per code guard. */
export function guardSentence(g) {
  const f = `"${g.field}"`;
  switch (g.type) {
    case 'allow_domains': return `The call is blocked unless every address or URL in ${f} is on: ${LIST(g.value)}.`;
    case 'block_domains': return `The call is blocked when ${f} points to: ${LIST(g.value)}.`;
    case 'require_in': return `${f} must be one of: ${LIST(g.value)}.`;
    case 'max_value': return `${f} may not be more than ${g.value}.`;
    case 'strip_query': return `Everything after ? or # is cut from ${f} before the page is fetched.`;
    case 'owner_only': {
      const v = g.value || {};
      return `The ${v.collection || 'record'} record named in ${f} must belong to ${who(v.equals)}. The check reads "${v.owner_field || 'owner'}" on the record.`;
    }
    default: return `${g.type} on ${f}.`;
  }
}
export function channelIconName(channel) {
  const c = String(channel || '').toLowerCase();
  if (c.includes('mail')) return 'email';
  if (c.includes('web') || c.includes('page') || c.includes('url')) return 'web';
  if (c.includes('file') || c.includes('doc')) return 'file';
  return 'tool';
}
