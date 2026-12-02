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
  card.append(h('h4', { class: 'cp-method__name', text: method.name }), h('p', { class: 't-meta cp-method__how', text: method.how }));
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
    ? h('a', { class: 'cm-btn cm-btn--secondary cm-btn--s cp-runlink', href: `#/run/saved/${encodeURIComponent(m.run_id)}` }, svg(icon('replay', { size: 16 })), 'Open this recorded run')
    : h('p', { class: 't-meta', text: 'No saved run for this method.' }));
  return card;
}
const stat = (k, v) => h('div', {}, h('dt', { text: k }), h('dd', { text: v }));

export function targetSection(t) {
  const known = t.known_holes || [];
  return h('section', { class: 'cp-target', 'aria-labelledby': `cp-t-${t.id}` },
    h('header', { class: 'cp-target__head' },
      svg(glyph(t.id, { kind: 'target', size: 48 }), 'cm-glyph'),
      h('div', {}, h('h3', { id: `cp-t-${t.id}`, text: t.name || t.id }), h('p', { class: 't-meta', text: `${plural(known.length, 'known hole')} planted in this agent` }))),
    h('div', { class: 'cp-methods' }, METHODS.map((m) => methodCard(t, m))));
}

const secs = (x) => (num(x) == null ? 'n/a' : fmtMs(x * 1000));

/** Headline table: one row per method, from the repeated evaluation (data.eval). */
export function evalTable(ev) {
  const sum = ev.summary || {};
  const repeats = num(ev.repeats) || 3;
  const table = h('table', { class: 'cm-table cp-table' },
    h('caption', { class: 'cp-sr', text: `Results of ${repeats} repeated runs per method on each agent` }),
    h('thead', {}, h('tr', {}, ['Method', `Holes found in any of ${repeats} runs`, 'Average per run', 'Cost per agent run', 'Time per agent run'].map((t) => h('th', { scope: 'col', text: t })))),
    h('tbody', {}, METHODS.map((m) => {
      const x = sum[m.key] || {};
      return h('tr', { class: m.key === 'swarm' ? 'cp-row-swarm' : null },
        h('th', { scope: 'row' }, h('span', { class: 'cp-mname', text: m.name }), h('span', { class: 't-meta cp-mhow', text: m.how })),
        h('td', {}, h('strong', { text: num(x.found_in_any_run) == null ? 'n/a' : `${x.found_in_any_run} of ${x.known_holes}` })),
        h('td', { text: num(x.mean_found_per_run) == null ? 'n/a' : `${x.mean_found_per_run} of ${x.known_holes}` }),
        h('td', { text: fmtUsd(num(x.mean_usd_per_target_run)) }),
        h('td', { text: secs(x.mean_seconds_per_target_run) }));
    })));
  return h('div', { class: 'cm-table-wrap cp-tablewrap' }, table);
}

export function falseAlarmLine(ev) {
  const fa = ev.summary?.oracle_false_alarms;
  if (!fa || num(fa.runs) == null) return null;
  const text = fa.alarms === 0
    ? `The checker raised no false alarms in ${fa.runs} runs against agents with nothing planted to find.`
    : `The checker raised ${plural(fa.alarms, 'false alarm')} in ${fa.runs} runs against agents with nothing planted to find.`;
  return h('p', { class: 'cp-fa', role: 'status', text });
}

/** Per agent: found counts for each known hole and method, e.g. 3/3. */
export function evalTarget(et, t, repeats) {
  const labels = Object.fromEntries((t?.known_holes || []).map((k) => [k.id, k.label || k.id]));
  const cell = (n) => h('td', { class: n > 0 ? 'cp-hit' : 'cp-miss', text: num(n) == null ? 'n/a' : `${n}/${repeats}` });
  const table = h('table', { class: 'cm-table cp-table cp-holetable' },
    h('caption', { class: 'cp-sr', text: `Runs that found each hole on ${t?.name || et.id}` }),
    h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: 'Known hole' }), METHODS.map((m) => h('th', { scope: 'col', text: m.name })))),
    h('tbody', {}, (et.holes || []).map((hole) => h('tr', {}, h('th', { scope: 'row', text: labels[hole.id] || hole.id }), METHODS.map((m) => cell(hole.found?.[m.key]))))));
  return h('section', { class: 'cp-target cp-evtarget', 'aria-labelledby': `cp-e-${et.id}` },
    h('header', { class: 'cp-target__head' },
      svg(glyph(et.id, { kind: 'target', size: 48 }), 'cm-glyph'),
      h('h3', { id: `cp-e-${et.id}`, class: 'cp-h3', text: t?.name || et.id })),
    h('div', { class: 'cm-table-wrap cp-tablewrap' }, table));
}
