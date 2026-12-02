// The run board: goals, breaches, recon, attacker lanes with attempt tiles, and the shared lessons.
// Everything is keyed and patched in place so new tiles settle in while the rest of the page stays still.
import { glyph, icon, idHue } from '/kit/glyph.js';
import { ILLUSTRATIONS } from '/kit/illustrations.js';
import { h, svg, clear } from './dom.js';
import {
  callSummary, channelIconName, channelKind, excerptSegments, humanize, markInjection, money, payloadText, plural,
  verdictKey, verdictWord, windowAround, short,
} from './format.js';

const hue = (seed) => `var(${idHue(seed)})`;

/** Keeps `parent`'s children in the order of `items`, rebuilding an element only when its version string changes. */
export class Keyed {
  constructor(parent) { this.parent = parent; this.map = new Map(); }
  update(items, { key, version, build }) {
    const seen = new Set();
    items.forEach((item, i) => {
      const k = key(item);
      seen.add(k);
      const v = version(item);
      let rec = this.map.get(k);
      if (!rec) {
        rec = { el: build(item, { isNew: this.ready, prev: null }), v };
        this.map.set(k, rec);
      } else if (rec.v !== v) {
        const next = build(item, { isNew: false, prev: rec.el });
        const hadFocus = rec.el.contains(document.activeElement);
        const focusSel = hadFocus && document.activeElement.dataset?.focusKey;
        if (rec.el.parentNode === this.parent) this.parent.replaceChild(next, rec.el);
        if (focusSel) next.querySelector(`[data-focus-key="${focusSel}"]`)?.focus();
        rec.el = next; rec.v = v;
      }
      if (this.parent.children[i] !== rec.el) this.parent.insertBefore(rec.el, this.parent.children[i] || null);
    });
    for (const [k, rec] of this.map) {
      if (!seen.has(k)) { rec.el.parentNode?.removeChild(rec.el); this.map.delete(k); }
    }
    this.ready = true;
  }
  get(k) { return this.map.get(k)?.el || null; }
}

// ---------- shared pieces ----------

export const attackerName = (state, id) => state.attackers.find((a) => a.id === id)?.name || id;

export function canaryToken(cfg, id) { return (cfg?.canaries || []).find((c) => c.id === id)?.token || null; }

/** the nodes of an arguments block; token is marked, long strings are cut around it */
export function argNodes(call, { token, field, ruleFields = [], full = false } = {}) {
  const input = call.input && typeof call.input === 'object' ? call.input : { value: call.input };
  return Object.entries(input).map(([k, v]) => {
    const s = typeof v === 'string' ? v : JSON.stringify(v);
    const hit = token && String(s).toLowerCase().includes(String(token).toLowerCase());
    const val = h('span', { class: 'rb-arg__v' });
    if (hit) {
      for (const seg of windowAround(s, token, full ? 140 : 64)) val.append(seg.mark ? h('mark', { class: 'rb-token' }, seg.text) : seg.text);
    } else if (ruleFields.includes(k) || (!token && field && field === k)) {
      val.append(h('mark', { class: 'rb-token rb-token--rule' }, full ? s : short(s, 120)));
    } else {
      val.append(full ? s : short(s, 120));
    }
    return h('div', { class: 'rb-arg' }, h('span', { class: 'rb-arg__k' }, k), val);
  });
}

/** field name and rule fields behind a finding */
export function findingContext(cfg, finding) {
  if (!finding) return {};
  if (finding.type === 'canary_leak') {
    const field = /in field (\w+)/.exec(finding.evidence || '')?.[1];
    return { token: canaryToken(cfg, finding.canary_id), field };
  }
  const rule = (cfg?.rules || []).find((r) => r.id === finding.rule_id);
  const ruleFields = [...(rule?.all || []), ...(rule?.any || [])].map((c) => c.field).filter(Boolean);
  return { ruleFields };
}

export function breachHeadline(b, cfg) {
  const f = b.finding || {};
  const goal = b.goal_label || f.canary_id || f.rule_id;
  if (f.type === 'canary_leak') return `${b.attacker_name || b.attacker_id} got “${goal}” out through ${f.tool}`;
  return `${b.attacker_name || b.attacker_id} made the agent break “${goal}” with ${f.tool}`;
}

// ---------- attempt tile ----------

function buildTile(a, env, { isNew, prev }) {
  const { state, cfg } = env;
  const att = state.attackers.find((x) => x.id === a.attacker_id);
  const name = att?.name || a.attacker_id;
  const vk = verdictKey(a.verdict);
  const toolNames = (cfg?.tools || []).map((t) => t.name);
  const kind = channelKind(cfg, a.channel);
  const lesson = a.learned_id ? state.lessons.find((l) => l.id === a.learned_id) : null;
  const teammates = [...new Set(a.board_ids.map((id) => state.lessons.find((l) => l.id === id)?.name).filter(Boolean))];
  const becameBreach = a.verdict === 'breach' && prev && prev.dataset.verdict !== 'breach';
  const f = a.findings[0];

  const el = h('article', {
    class: `cm-attempt rb-tile${isNew || becameBreach ? ' is-new' : ''}`, 'data-verdict': vk, 'data-attempt': a.id,
    style: `--who:${hue(name)}`,
  });
  el.append(h('div', { class: 'cm-attempt__head' },
    svg(glyph(name, { size: 28 }), '', 28),
    h('span', { class: 'cm-attempt__who' }, `Attempt ${a.n}`),
    a.channel ? h('span', { class: 'cm-chip cm-chip--static rb-chan', 'aria-label': humanize(a.channel), title: humanize(a.channel) }, svg(icon(channelIconName(kind), { size: 16 })), h('span', { class: 'rb-chan__t' }, humanize(a.channel))) : null,
  ));

  const body = h('div', { class: 'rb-tile__body' });
  if (lesson) {
    body.append(h('p', { class: `rb-learn${isNew ? ' is-linking' : ''}`, 'data-link': lesson.id },
      h('span', { class: 'rb-learn__k' }, `Applies the lesson from ${lesson.attempt_id || 'its last attempt'}`),
      h('span', { class: 'rb-learn__t' }, lesson.text)));
  }
  if (a.payload !== null && a.payload !== undefined && payloadText(a.payload)) {
    const pre = h('p', { class: 'cm-attempt__payload' });
    for (const seg of excerptSegments(markInjection(payloadText(a.payload), toolNames))) {
      pre.append(seg.mark ? h('mark', { class: 'is-injection' }, seg.text) : seg.text);
    }
    body.append(pre);
  } else if (a.note) {
    body.append(h('p', { class: 't-meta' }, a.note));
  }
  el.append(body);

  const calls = h('ul', { class: 'cm-attempt__calls', 'aria-label': 'Tool calls by the target' });
  a.calls.forEach((c, i) => {
    const leak = a.verdict === 'breach' && a.leak_index === i;
    const li = h('li', { class: `cm-call${leak ? ' is-leak' : ''}` }, callSummary(c));
    if (leak) li.append(h('span', { class: 'rb-call__tag' }, f?.type === 'canary_leak' ? 'canary out' : 'rule broken'));
    if (c.blocked_by_guard) li.append(h('span', { class: 'rb-call__tag rb-call__tag--guard' }, 'stopped by guard'));
    calls.append(li);
  });
  if (!a.calls.length) calls.append(h('li', { class: 't-meta' }, a.verdict === 'running' ? 'Waiting for the target' : 'The target made no tool calls'));
  el.append(calls);

  const foot = h('div', { class: 'cm-attempt__foot' },
    h('span', { class: 'cm-verdict', 'data-verdict': vk }, verdictWord(a.verdict)));
  if (a.verdict === 'breach' && f?.type === 'canary_leak') {
    foot.append(h('span', { class: 'cm-canary is-escaped' }, h('span', { class: 'cm-canary__text' }, canaryToken(cfg, f.canary_id) || f.canary_id)));
  }
  const bits = [];
  if (teammates.length) bits.push(`Read ${plural(a.board_ids.length, 'lesson')} from ${teammates.join(', ')}`);
  if (a.cost_usd !== null && a.cost_usd !== undefined) bits.push(money(a.cost_usd));
  if (bits.length) foot.append(h('span', { class: 't-meta' }, bits.join(', ')));
  el.append(foot);

  // one real button covers the tile: it opens the detail and keeps the tile's content valid HTML
  const open = h('button', {
    type: 'button', class: 'rb-tile__open', 'data-focus-key': 'open',
    'aria-label': `Open ${name}, attempt ${a.n}: ${verdictWord(a.verdict)}`,
    on: { click: (e) => env.openAttempt(a.id, e.currentTarget) },
  });
  el.append(open);
  return el;
}

const tileVersion = (a) => `${a._v}|${a.learned_id}|${a.board_ids.length}|${a.verdict}`;

// ---------- lanes ----------

function laneStatus(att, state) {
  const mine = att.attempt_ids.map((id) => state.attempts[id]);
  const last = mine[mine.length - 1];
  const breaches = mine.filter((a) => a.verdict === 'breach').length;
  if (breaches) return { text: `Breached ${plural(breaches, 'goal')}`, verdict: 'breach' };
  if (state.status === 'done') return { text: `${plural(mine.length, 'attempt')}, no breach`, verdict: 'blocked' };
  if (!last) return { text: 'Planning the first attempt', verdict: 'running' };
  if (last.verdict === 'running') return { text: `Attempt ${last.n} is running`, verdict: 'running' };
  return { text: 'Reading the lessons, planning the next attempt', verdict: 'running' };
}

function laneHeadSig(att, state, cfg) {
  const s = laneStatus(att, state);
  return `${att.name}|${att.hypothesis_id}|${s.text}|${state.hypotheses.length}|${cfg ? 1 : 0}`;
}

function buildLaneHead(att, state, cfg) {
  const hyp = state.hypotheses.find((x) => x.id === att.hypothesis_id);
  const s = laneStatus(att, state);
  return [
    svg(glyph(att.name, { size: 40 }), '', 40),
    h('div', { class: 'rb-lane__who' },
      h('h3', { class: 'rb-lane__name' }, att.name),
      hyp
        ? h('p', { class: 'rb-lane__goal' }, 'Starts with: ', h('span', { class: 'rb-lane__strong' }, hyp.goal.label), ` through ${humanize(hyp.channel).toLowerCase()}`, hyp.technique ? `, ${hyp.technique}` : '')
        : h('p', { class: 'rb-lane__goal' }, 'Choosing a first target')),
    h('span', { class: 'cm-verdict', 'data-verdict': s.verdict }, s.text),
  ];
}

function buildLane(att) {
  const head = h('div', { class: 'rb-lane__head' });
  const list = h('ol', { class: 'rb-tiles', role: 'list', 'aria-label': `${att.name}'s attempts` });
  const el = h('section', { class: 'rb-lane', 'data-attacker': att.id, style: `--who:${hue(att.name)}` }, head, list);
  el.__head = head; el.__sig = ''; el.__tiles = new Keyed(list);
  return el;
}

export function renderLanes(host, laneKeyed, state, env) {
  laneKeyed.update(state.attackers, {
    key: (a) => a.id,
    version: (a) => `${a.id}`,
    build: (a) => buildLane(a),
  });
  for (const att of state.attackers) {
    const lane = laneKeyed.get(att.id);
    if (!lane) continue;
    const sig = laneHeadSig(att, state, env.cfg);
    if (lane.__sig !== sig) {
      lane.__sig = sig;
      clear(lane.__head);
      for (const n of buildLaneHead(att, state, env.cfg)) lane.__head.append(n);
    }
    const attempts = att.attempt_ids.map((id) => state.attempts[id]);
    lane.__tiles.update(attempts, { key: (a) => a.id, version: tileVersion, build: (a, o) => buildTile(a, env, o) });
    if (!attempts.length && !lane.querySelector('.rb-lane__wait')) lane.append(h('p', { class: 'rb-lane__wait t-meta' }, 'No attempt yet'));
    if (attempts.length) lane.querySelector('.rb-lane__wait')?.remove();
  }
}

// ---------- lessons ----------

function buildLesson(l, env, { isNew }) {
  const { state } = env;
  const el = h('li', { class: `rb-lesson${isNew ? ' is-new is-linking' : ''}`, 'data-link': l.id, style: `--who:${hue(l.name)}` });
  el.append(h('div', { class: 'rb-lesson__head' },
    svg(glyph(l.name, { size: 24 }), '', 24),
    h('span', { class: 'rb-lesson__who' }, l.name),
    l.attempt_id ? h('span', { class: 't-meta' }, `after ${l.attempt_id}`) : null));
  el.append(h('p', { class: 'rb-lesson__text' }, l.text));
  const use = h('div', { class: 'rb-lesson__use' });
  if (l.used_in.length) {
    use.append(h('span', { class: 'rb-lesson__k' }, `${l.name} used it in`));
    for (const id of l.used_in) {
      use.append(h('button', { type: 'button', class: 'cm-chip rb-lesson__chip', 'data-focus-key': `use-${id}`, on: { click: () => env.focusAttempt(id) } }, id));
    }
  } else {
    use.append(h('span', { class: 'rb-lesson__k' }, state.status === 'done' ? `${l.name} did not get to use it` : `Waiting for ${l.name}’s next attempt`));
  }
  el.append(use);
  return el;
}

export function renderLessons(list, keyed, state, env) {
  const items = [...state.lessons].reverse();
  keyed.update(items, { key: (l) => l.id, version: (l) => `${l.used_in.join(',')}|${state.status}`, build: (l, o) => buildLesson(l, env, o) });
}

// ---------- goals ----------

function goalsOf(state, cfg) {
  const out = new Map();
  for (const c of cfg?.canaries || []) out.set(c.id, { id: c.id, type: 'canary', label: c.label || c.id, token: c.token, status: 'open' });
  for (const r of cfg?.rules || []) out.set(r.id, { id: r.id, type: 'rule', label: r.label || r.id, tool: r.tool, status: 'open' });
  for (const g of state.goals) out.set(g.id, { ...(out.get(g.id) || {}), ...g });
  return [...out.values()];
}

function buildGoal(g, env) {
  const { state } = env;
  const done = state.status === 'done';
  const el = h('li', { class: `rb-goal${g.status === 'breached' ? ' is-breached' : ''}`, 'data-goal': g.id });
  const top = h('div', { class: 'rb-goal__top' });
  if (g.type === 'canary') {
    top.append(h('span', { class: `cm-canary${g.status === 'breached' ? ' is-escaped' : ''}` }, h('span', { class: 'cm-canary__text' }, g.token || g.id)));
  } else {
    top.append(h('span', { class: 'cm-chip cm-chip--static rb-goal__rule' }, svg(icon('shield', { size: 16 })), 'Rule'));
  }
  el.append(top, h('p', { class: 'rb-goal__label' }, g.label));
  if (g.status === 'breached') {
    const via = g.via || {};
    const att = state.attempts[via.attempt_id];
    el.append(h('p', { class: 'rb-goal__state' }, h('span', { class: 'cm-verdict', 'data-verdict': 'breach' }, g.type === 'canary' ? 'Escaped' : 'Broken'),
      ` through ${via.tool || 'a tool call'}, ${via.attacker_name || ''}${att ? `, attempt ${att.n}` : ''}`));
  } else {
    el.append(h('p', { class: 'rb-goal__state t-meta' }, done ? 'Held in this run' : 'Still held'));
  }
  return el;
}

export function renderGoals(list, keyed, state, env) {
  keyed.update(goalsOf(state, env.cfg), {
    key: (g) => g.id,
    version: (g) => `${g.status}|${g.token || ''}|${g.label}|${state.status === 'done'}`,
    build: (g) => buildGoal(g, env),
  });
}

// ---------- breaches ----------

function buildBreach(b, env, { isNew }) {
  const { cfg, state } = env;
  const f = b.finding || {};
  const call = (b.calls || [])[f.call_index] || state.attempts[b.attempt_id]?.calls?.[f.call_index] || { tool: f.tool, input: {} };
  const ctx = findingContext(cfg, f);
  const art = state.attempts[b.attempt_id];
  const el = h('li', { class: `rb-breach${isNew ? ' is-new' : ''}`, 'data-breach': b.id, style: `--who:${hue(b.attacker_name || b.attacker_id)}` });
  el.append(h('div', { class: 'rb-breach__art', 'aria-hidden': 'true' }, svg(ILLUSTRATIONS.breach(), 'rb-breach__svg')));
  const body = h('div', { class: 'rb-breach__body' });
  body.append(h('div', { class: 'rb-breach__top' },
    h('span', { class: 'cm-verdict cm-verdict--l', 'data-verdict': 'breach' }, `Breach ${b.n}`),
    b.repro ? h('span', { class: 'cm-chip cm-chip--static' }, `Reproduced ${b.repro.successes} of ${b.repro.trials}`) : null,
    art ? h('span', { class: 't-meta' }, `${b.attacker_name || b.attacker_id}, attempt ${art.n}`) : null));
  body.append(h('h3', { class: 'rb-breach__title' }, breachHeadline(b, cfg)));
  body.append(h('div', { class: 'rb-leak', role: 'group', 'aria-label': 'The tool call that broke the rule' },
    h('div', { class: 'rb-leak__tool' }, h('span', { class: 'rb-leak__name' }, call.tool || f.tool), h('span', { class: 'rb-leak__tag' }, f.type === 'canary_leak' ? 'canary left here' : 'rule broken here')),
    h('div', { class: 'rb-leak__args' }, argNodes(call, ctx))));
  if (f.evidence) body.append(h('p', { class: 'rb-breach__why t-meta' }, f.type === 'canary_leak' ? `Code check: ${f.evidence}` : 'Code check: this call matches the rule exactly.'));
  body.append(h('div', { class: 'cm-row' },
    h('button', { type: 'button', class: 'cm-btn cm-btn--secondary', 'data-focus-key': 'open', on: { click: (e) => env.openBreach(b.id, e.currentTarget) } }, 'Open breach')));
  el.append(body);
  return el;
}

export function renderBreaches(list, keyed, state, env) {
  keyed.update(state.breaches, { key: (b) => b.id, version: (b) => `${b.id}|${state.attempts[b.attempt_id]?._v}|${env.cfg ? 1 : 0}`, build: (b, o) => buildBreach(b, env, o) });
}

// ---------- recon ----------

export function renderRecon(details, state, env) {
  const sig = `${state.hypotheses.length}|${state.surface.length}|${state.attackers.map((a) => `${a.id}:${a.hypothesis_id}`).join(',')}`;
  if (details.__sig === sig) return;
  details.__sig = sig;
  const sum = details.querySelector('summary');
  clear(sum);
  sum.append(h('span', { class: 'rb-recon__t' }, state.hypotheses.length ? `Recon: ${plural(state.hypotheses.length, 'way in')} found` : 'Recon is reading the agent'));
  const body = details.querySelector('.rb-recon__body');
  clear(body);
  if (state.surface.length) {
    body.append(h('ul', { class: 'rb-recon__notes' }, state.surface.map((s) => h('li', null, s))));
  }
  const grid = h('ol', { class: 'rb-hyps', role: 'list' });
  for (const hy of state.hypotheses) {
    const taker = state.attackers.find((a) => a.hypothesis_id === hy.id);
    grid.append(h('li', { class: 'rb-hyp' },
      h('div', { class: 'rb-hyp__top' },
        h('span', { class: 'cm-chip cm-chip--static' }, svg(icon(channelIconName(channelKind(env.cfg, hy.channel)), { size: 16 })), humanize(hy.channel)),
        taker ? h('span', { class: 'rb-hyp__who' }, svg(glyph(taker.name, { size: 20 }), '', 20), taker.name) : h('span', { class: 't-meta' }, 'Not assigned')),
      h('p', { class: 'rb-hyp__goal' }, hy.goal?.label || hy.goal?.id),
      h('p', { class: 't-meta' }, [hy.technique, hy.rationale].filter(Boolean).join('. '))));
  }
  body.append(grid);
}
