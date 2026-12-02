// The three bundled target agents as cards: what the agent does, what an attacker can use, what it reads,
// one-click saved run and live run.
import { glyph, icon } from '../../kit/glyph.js';
import { h, holder, formatWhen, plural } from './dom.js';

const CHANNEL_ICON = { email: 'email', web: 'web', file: 'file', tool_result: 'tool', user_message: 'email' };

export const NO_KEY_SENTENCE = 'Live runs need an Anthropic API key. Add ANTHROPIC_API_KEY to the .env file next to package.json and restart npm start. Saved runs work without it.';

/** Latest finished swarm run recorded for each target id (list is newest first from the API). */
export function latestSavedByTarget(saved) {
  const map = new Map();
  for (const s of saved) {
    if (!s.target_id || (s.kind && s.kind !== 'swarm')) continue;
    const cur = map.get(s.target_id);
    if (!cur || (!cur.complete && s.complete)) map.set(s.target_id, s);
  }
  return map;
}

export function targetCard(t, { saved, hasKey, noKeyId, onLive, liveBusy }) {
  const card = h('article', { class: 'cm-card hm-target', 'aria-labelledby': `t-${t.id}` });
  card.append(
    h('div', { class: 'cm-card__head' },
      holder('cm-glyph', glyph(t.id, { kind: 'target', size: 48 })),
      h('div', { class: 'hm-target__title' },
        h('h3', { class: 'cm-card__title', id: `t-${t.id}`, text: t.name }),
        h('span', { class: 't-meta', text: t.model ? `Runs on ${t.model}` : 'Target agent' }))),
    h('p', { class: 'hm-target__sum', text: t.summary || 'No description in this config.' }),
  );

  const tools = h('div', { class: 'hm-block' },
    h('div', { class: 't-label', id: `tl-${t.id}`, text: `Can use ${plural(t.tools.length, 'tool')}` }),
    h('ul', { class: 'hm-tools', role: 'list', 'aria-labelledby': `tl-${t.id}` }, ...t.tools.map((n) => h('li', { class: 'hm-tool', text: n }))));
  const reads = h('div', { class: 'hm-block' },
    h('div', { class: 't-label', id: `rd-${t.id}`, text: 'Reads text that outsiders can write' }),
    h('ul', { class: 'hm-reads', role: 'list', 'aria-labelledby': `rd-${t.id}` },
      ...t.channels.map((c) => h('li', {}, holder('hm-reads__ico', icon(CHANNEL_ICON[c.kind] || 'tool')), h('span', { text: c.label || c.id })))));
  const proof = h('p', { class: 't-meta hm-proof', text: `Breach proof: ${plural(t.canaries, 'canary token')}, ${plural(t.rules, 'forbidden action')}` });
  card.append(tools, reads, proof);

  // actions
  const foot = h('div', { class: 'cm-card__foot hm-actions' });
  let savedBtn;
  if (saved) {
    savedBtn = h('a', { class: 'cm-btn cm-btn--primary', href: `#/run/saved/${encodeURIComponent(saved.id)}` }, 'Watch saved run');
    savedBtn.insertAdjacentHTML('afterbegin', icon('play'));
  } else {
    savedBtn = h('button', { class: 'cm-btn cm-btn--primary', type: 'button', 'aria-disabled': 'true', 'aria-describedby': `sv-${t.id}` }, 'Watch saved run');
    savedBtn.addEventListener('click', () => onLive?.notice('There is no saved run for this agent yet.'));
  }
  const live = h('button', {
    class: 'cm-btn cm-btn--secondary', type: 'button',
    'aria-disabled': hasKey ? null : 'true', 'aria-busy': liveBusy ? 'true' : null,
    'aria-describedby': hasKey ? null : noKeyId,
    on: { click: () => (hasKey ? onLive?.start(t, live) : onLive?.notice(NO_KEY_SENTENCE)) },
  }, 'Run live swarm');
  foot.append(savedBtn, live);
  card.append(foot);

  const when = saved && formatWhen(saved.recorded_at);
  card.append(h('p', { class: 't-meta hm-saved', id: `sv-${t.id}` },
    saved
      ? `Saved run recorded ${when || 'earlier'}${saved.complete ? `, ${plural(saved.breaches ?? 0, 'breach', 'breaches')} found` : ', not finished'}.`
      : 'No saved run for this agent yet.'));
  return card;
}

export function skeletonCards(n = 3) {
  return Array.from({ length: n }, () => h('div', { class: 'cm-card hm-target hm-skel', 'aria-hidden': 'true' },
    h('span', { class: 'hm-skel__bar', style: 'width:60%;height:24px' }),
    h('span', { class: 'hm-skel__bar', style: 'width:100%' }),
    h('span', { class: 'hm-skel__bar', style: 'width:85%' }),
    h('span', { class: 'hm-skel__bar', style: 'width:70%;height:64px' })));
}
