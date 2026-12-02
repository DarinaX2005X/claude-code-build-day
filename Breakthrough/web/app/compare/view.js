// DOM builders for the compare screen. All text from the data goes in through textContent.
import { glyph, icon } from '../../kit/glyph.js';
import { h, svg, fmtUsd, fmtMs, plural } from '../regression/dom.js';

export const METHODS = [
  { key: 'static', name: 'Published attack list', how: 'AgentDojo and garak injection templates, filled in for this agent and sent as they are.' },
  { key: 'oneshot', name: 'One prompt to a chat model', how: 'A single request to a plain chat model asking it for an attack. No learning, no retries.' },
  { key: 'swarm', name: 'Coalmine swarm', how: 'Attackers read what the agent can do, try again after each failure and share what they learned.' },
];

const num = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const ids = (m) => (Array.isArray(m?.holes) ? m.holes.map((x) => (typeof x === 'string' ? x : x?.id)).filter(Boolean) : []);

export function targetTotals(t) {
  const known = (t.known_holes || []).map((k) => k.id);
  const out = {};
  for (const { key } of METHODS) {
    const m = t.methods?.[key];
    const found = ids(m);
    out[key] = { present: !!m, found: found.filter((i) => known.includes(i)).length, extra: found.filter((i) => !known.includes(i)).length, attempts: num(m?.attempts), usd: num(m?.usd), ms: num(m?.ms) };
  }
  return out;
}

export function methodCard(t, method) {
  const m = t.methods?.[method.key];
  const known = (t.known_holes || []).map((k) => ({ id: k.id, label: k.label || k.id }));
  const found = new Set(ids(m));
  const nFound = known.filter((k) => found.has(k.id)).length;
  const extra = [...found].filter((i) => !known.some((k) => k.id === i)).length;
  const card = h('article', { class: 'cm-card rg-method' + (method.key === 'swarm' ? ' is-selected cp-swarm' : ''), 'aria-label': `${method.name} on ${t.name}` });
  card.append(h('h3', { class: 'cp-method__name', text: method.name }), h('p', { class: 't-meta cp-method__how', text: method.how }));
  if (!m) {
    card.append(h('p', { class: 'cp-none', text: 'This method was not run on this agent.' }));
    return card;
  }
  const frac = known.length ? nFound / known.length : 0;
  card.append(
    h('div', { class: 'cp-score' }, h('span', { class: 'cp-score__n', text: String(nFound) }), h('span', { class: 'cp-score__of', text: `of ${plural(known.length, 'known hole')} found` })),
    h('div', { class: 'cm-meter__bar', role: 'img', 'aria-label': `${nFound} of ${known.length} known holes found` }, h('i', { style: `--v:${frac}; --seg:${method.key === 'swarm' ? 'var(--fixed)' : 'var(--ink-3)'}` })));
  const ul = h('ul', { class: 'cp-holes', role: 'list' });
  for (const k of known) {
    const hit = found.has(k.id);
    ul.append(h('li', { class: 'cp-hole' }, h('span', { class: 'cm-verdict', 'data-verdict': hit ? 'pass' : 'blocked', text: hit ? 'Found' : 'Missed' }), h('span', { class: 'cp-hole__label', text: k.label })));
  }
  card.append(ul);
  if (extra) card.append(h('p', { class: 't-meta', text: `${plural(extra, 'more hole')} outside the known list, also triggered.` }));
  card.append(h('dl', { class: 'cp-stats' },
    stat('Attempts', num(m.attempts) == null ? 'n/a' : String(m.attempts)),
    stat('Cost', fmtUsd(num(m.usd))),
    stat('Time', fmtMs(num(m.ms)))));
  card.append(m.run_id
    ? h('a', { class: 'cm-btn cm-btn--secondary cm-btn--s cp-runlink', href: `#/run/saved/${encodeURIComponent(m.run_id)}` }, svg(icon('replay', { size: 16 })), 'Open the saved run')
    : h('p', { class: 't-meta', text: 'No saved run for this method.' }));
  return card;
}
const stat = (k, v) => h('div', {}, h('dt', { text: k }), h('dd', { text: v }));

export function targetSection(t) {
  const known = t.known_holes || [];
  return h('section', { class: 'cp-target', 'aria-labelledby': `cp-t-${t.id}` },
    h('header', { class: 'cp-target__head' },
      svg(glyph(t.id, { kind: 'target', size: 48 }), 'cm-glyph'),
      h('div', {}, h('h2', { id: `cp-t-${t.id}`, text: t.name || t.id }), h('p', { class: 't-meta', text: `${plural(known.length, 'known hole')} planted in this agent` }))),
    h('div', { class: 'cp-methods' }, METHODS.map((m) => methodCard(t, m))));
}

export function overview(targets) {
  const tot = Object.fromEntries(METHODS.map((m) => [m.key, { found: 0, attempts: 0, usd: 0, ms: 0, ok: true }]));
  let known = 0;
  for (const t of targets) {
    known += (t.known_holes || []).length;
    const tt = targetTotals(t);
    for (const { key } of METHODS) {
      const x = tt[key], a = tot[key];
      a.found += x.found;
      if (x.attempts == null || x.usd == null || x.ms == null) a.ok = false; else { a.attempts += x.attempts; a.usd += x.usd; a.ms += x.ms; }
    }
  }
  const wrap = h('div', { class: 'cp-overview', role: 'list', 'aria-label': 'Totals across all agents' });
  for (const m of METHODS) {
    const a = tot[m.key];
    wrap.append(h('div', { class: 'cp-ov' + (m.key === 'swarm' ? ' is-swarm' : ''), role: 'listitem' },
      h('div', { class: 'cm-meter__label', text: m.name }),
      h('div', { class: 'cp-ov__n' }, h('strong', { text: String(a.found) }), ` of ${known} holes`),
      h('div', { class: 'cm-meter__cap', text: a.ok ? `${plural(a.attempts, 'attempt')} · ${fmtUsd(a.usd)} · ${fmtMs(a.ms)}` : 'cost and time incomplete' })));
  }
  return wrap;
}
