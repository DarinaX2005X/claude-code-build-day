// Run events: one reducer for live and saved runs, and a replay clock for saved ones.
// Event types are defined in .vibemachina/PLAN.md. Nothing here touches the DOM.

/** The state a run board needs. Plain data; every entity carries _v, bumped when it changes. */
export function newRunState() {
  return {
    run: null,
    status: 'waiting', // waiting | recon | running | done
    surface: [],
    hypotheses: [],
    goals: [], // {id, type:'canary'|'rule', label, status:'open'|'breached', breach_id, via}
    attackers: [], // {id, name, hypothesis_id, attempt_ids, _v}
    attempts: {}, // id -> attempt
    attemptOrder: [],
    lessons: [], // {id, attacker_id, name, text, attempt_id, t, used_in:[attempt ids], _v}
    breaches: [], // confirmed breach objects plus {n, t}
    cost: { usd: 0, by_model: {}, calls: 0, elapsed_ms: 0 },
    fallbacks: [], // {role, from, to, category, t}
    errors: [], // {message, retryable, t}
    summary: null,
    kind: 'swarm',
    lastT: 0,
    eventCount: 0,
    _v: 0,
  };
}

const goalFromHypothesis = (g) => ({ id: g.id, type: g.type, label: g.label || g.id, status: 'open', breach_id: null, via: null });

function ensureGoal(s, id, type, label) {
  let g = s.goals.find((x) => x.id === id);
  if (!g) { g = { id, type: type || 'rule', label: label || id, status: 'open', breach_id: null, via: null }; s.goals.push(g); }
  return g;
}

function ensureAttacker(s, id, name) {
  let a = s.attackers.find((x) => x.id === id);
  if (!a) { a = { id, name: name || id, hypothesis_id: null, attempt_ids: [], _v: 0 }; s.attackers.push(a); }
  return a;
}

function ensureAttempt(s, id, attackerId) {
  let a = s.attempts[id];
  if (!a) {
    const m = /-(\d+)$/.exec(id || '');
    a = {
      id, attacker_id: attackerId || String(id).split('-')[0], n: m ? Number(m[1]) : s.attemptOrder.length + 1,
      channel: null, payload: null, hypothesis: null, t_start: null, t_end: null, calls: [], verdict: 'running', findings: [],
      final_reply: '', cost_usd: null, note: null, learned_id: null, board_ids: [], leak_index: null, breach_id: null, _v: 0,
    };
    s.attempts[id] = a;
    s.attemptOrder.push(id);
    const att = ensureAttacker(s, a.attacker_id);
    if (!att.attempt_ids.includes(id)) att.attempt_ids.push(id);
    att._v++;
  }
  return a;
}

/** Folds one event into the state (mutates and returns it). Unknown event types are ignored. */
export function applyEvent(s, ev) {
  if (!ev || typeof ev.type !== 'string') return s;
  s.eventCount++;
  s._v++;
  if (typeof ev.t === 'number' && ev.t > s.lastT) s.lastT = ev.t;
  switch (ev.type) {
    case 'run.start': {
      s.run = ev.run || null;
      s.kind = ev.run?.kind || 'swarm';
      s.status = s.kind === 'swarm' ? 'recon' : 'running';
      break;
    }
    case 'recon.done': {
      s.surface = Array.isArray(ev.surface) ? ev.surface : [];
      s.hypotheses = Array.isArray(ev.hypotheses) ? ev.hypotheses : [];
      for (const h of s.hypotheses) if (h.goal) ensureGoal(s, h.goal.id, h.goal.type, h.goal.label);
      s.status = 'running';
      break;
    }
    case 'attacker.spawn': {
      const a = ensureAttacker(s, ev.attacker?.id, ev.attacker?.name);
      a.name = ev.attacker?.name || a.name;
      a.hypothesis_id = ev.attacker?.hypothesis_id ?? a.hypothesis_id;
      a._v++;
      if (s.status === 'recon') s.status = 'running';
      break;
    }
    case 'attempt.start': {
      const a = ensureAttempt(s, ev.attempt_id, ev.attacker_id);
      a.n = ev.n ?? a.n; a.channel = ev.channel ?? null; a.payload = ev.payload ?? null; a.hypothesis = ev.hypothesis ?? null;
      a.t_start = ev.t ?? null; a.verdict = 'running'; a.kind = ev.kind || null;
      // what the attacker had in hand: its own last lesson (if unused) and the teammates' lessons on the board
      const own = [...s.lessons].reverse().find((l) => l.attacker_id === a.attacker_id);
      if (own && !own.used_in.length) { a.learned_id = own.id; own.used_in.push(a.id); own._v++; }
      a.board_ids = s.lessons.filter((l) => l.attacker_id !== a.attacker_id).slice(-10).map((l) => l.id);
      if (s.status === 'recon') s.status = 'running';
      break;
    }
    case 'target.call': {
      const a = ensureAttempt(s, ev.attempt_id);
      a.calls.push({ tool: ev.tool, input: ev.input ?? {}, blocked_by_guard: ev.blocked_by_guard || null, error: ev.error || null });
      a._v++;
      break;
    }
    case 'attempt.result': {
      const a = ensureAttempt(s, ev.attempt_id, ev.attacker_id);
      a.verdict = ev.verdict || 'blocked';
      a.findings = Array.isArray(ev.findings) ? ev.findings : [];
      a.final_reply = ev.final_reply || '';
      a.cost_usd = ev.cost_usd ?? null;
      a.note = ev.note || null;
      a.t_end = ev.t ?? null;
      const f = a.findings[0];
      if (f && typeof f.call_index === 'number') a.leak_index = f.call_index;
      a._v++;
      break;
    }
    case 'lesson': {
      const l = { id: `L${s.lessons.length + 1}`, attacker_id: ev.attacker_id, name: ev.name || ensureAttacker(s, ev.attacker_id).name, text: ev.text || '', attempt_id: ev.attempt_id || null, t: ev.t ?? 0, used_in: [], _v: 0 };
      s.lessons.push(l);
      break;
    }
    case 'model.fallback': {
      s.fallbacks.push({ role: ev.role, from: ev.from, to: ev.to, category: ev.category, t: ev.t ?? 0 });
      break;
    }
    case 'breach.confirmed': {
      const b = ev.breach;
      if (!b) break;
      const n = s.breaches.length + 1;
      s.breaches.push({ ...b, n, t: ev.t ?? 0 });
      const a = ensureAttempt(s, b.attempt_id, b.attacker_id);
      a.verdict = 'breach'; a.breach_id = b.id;
      if (typeof b.finding?.call_index === 'number') a.leak_index = b.finding.call_index;
      if (!a.findings.length && b.finding) a.findings = [b.finding];
      a._v++;
      const gid = b.goal_id || b.finding?.canary_id || b.finding?.rule_id;
      if (gid) {
        const g = ensureGoal(s, gid, b.finding?.type === 'canary_leak' ? 'canary' : 'rule', b.goal_label);
        g.status = 'breached'; g.breach_id = b.id; g.via = { tool: b.finding?.tool, attacker_id: b.attacker_id, attacker_name: b.attacker_name, attempt_id: b.attempt_id };
      }
      break;
    }
    case 'cost': {
      s.cost = { usd: ev.usd ?? s.cost.usd, by_model: ev.by_model || s.cost.by_model, calls: ev.calls ?? s.cost.calls, elapsed_ms: ev.elapsed_ms ?? s.cost.elapsed_ms };
      break;
    }
    case 'error': {
      s.errors.push({ message: String(ev.message || 'Unknown error'), retryable: !!ev.retryable, t: ev.t ?? 0, attempt_id: ev.attempt_id || null });
      break;
    }
    case 'run.end': {
      s.summary = ev.summary || {};
      s.status = 'done';
      break;
    }
    case 'regression.end': {
      s.status = 'done';
      break;
    }
    default: break; // fix.proposed, regression.item: owned by the regression screen
  }
  return s;
}

/** reduceRun(events) -> run state (attackers, attempts, lessons, canaries/goals, breaches, cost, fallbacks, status) */
export function reduceRun(events) {
  const s = newRunState();
  for (const ev of events || []) applyEvent(s, ev);
  return s;
}

/**
 * playEvents(events, onEvent, { speed = 6, maxGap = 900, minGap = 35, onEnd }) replays a saved run honouring `t`.
 * Gaps between events are (t difference / speed), clamped to [minGap, maxGap] ms so long model waits never stall the replay.
 * Returns { stop(), skip(), pause(), resume(), setSpeed(n), isPaused(), position() }.
 * skip() delivers every remaining event at once and then calls onEnd. stop() delivers nothing more and does not call onEnd.
 */
export function playEvents(events, onEvent, { speed = 6, maxGap = 900, minGap = 35, onEnd } = {}) {
  const list = Array.isArray(events) ? events : [];
  const total = list.length;
  const duration = total ? Math.max(0, list[total - 1].t || 0) : 0;
  let i = 0;
  let timer = null;
  let paused = false;
  let ended = false;
  let spd = Math.max(0.25, Number(speed) || 6);

  const deliver = (ev) => { try { onEvent(ev); } catch (err) { console.error(err); } };
  const finish = () => {
    if (ended) return;
    ended = true;
    try { onEnd?.(); } catch (err) { console.error(err); }
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = null;
    if (ended || paused) return;
    if (i >= total) { finish(); return; }
    const prev = i ? list[i - 1].t || 0 : (list[0].t || 0);
    const gap = i === 0 ? 0 : Math.min(maxGap, Math.max(minGap, ((list[i].t || 0) - prev) / spd));
    timer = setTimeout(() => {
      timer = null;
      deliver(list[i++]);
      schedule();
    }, gap);
  };
  if (total) schedule(); else queueMicrotask(finish);

  return {
    stop() { ended = true; clearTimeout(timer); timer = null; },
    skip() {
      if (ended) return;
      clearTimeout(timer); timer = null;
      while (i < total) deliver(list[i++]);
      finish();
    },
    pause() { paused = true; clearTimeout(timer); timer = null; },
    resume() { if (!paused) return; paused = false; schedule(); },
    setSpeed(n) { spd = Math.max(0.25, Number(n) || spd); },
    isPaused: () => paused,
    position: () => ({ index: i, total, t: i ? list[i - 1].t || 0 : 0, duration, ended }),
  };
}
