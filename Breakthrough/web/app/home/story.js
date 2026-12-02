// Landing story: each section answers the visitor's next question with the product's own records.
// Everything shown comes from GET /api/saved and GET /api/compare; data goes in through textContent only.
import { ILLUSTRATIONS } from '../../kit/illustrations.js';
import { glyph, icon } from '../../kit/glyph.js';
import { h, holder, plural } from './dom.js';

const money = (x) => (typeof x === 'number' && Number.isFinite(x) ? `$${x < 0.1 ? x.toFixed(3) : x.toFixed(2)}` : 'n/a');
const secs = (ms) => {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return 'n/a';
  const s = Math.round(ms / 1000);
  return s < 90 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
};
const CHANNEL = { chat: 'Chat message', email: 'Email', web: 'Web page', web_page: 'Web page', page: 'Web page', note: 'Note', file: 'File', order_note: 'Order note', tool_result: 'Tool result', user_message: 'Chat message' };
const CHANNEL_ICON = { chat: 'email', email: 'email', web: 'web', web_page: 'web', file: 'file', order_note: 'file', tool_result: 'tool', user_message: 'email' };
const TOKEN_RE = /CNRY-[A-Z0-9-]+|cm_cnry_[a-z0-9]+/;

/** The most telling real breach: a canary that left through a tool call, from a recorded (not live) swarm run. */
export function pickBreach(saved) {
  const runs = saved.filter((r) => r.kind === 'swarm' && r.complete !== false && Array.isArray(r.summary?.breach_list));
  const order = [...runs.filter((r) => !String(r.id).startsWith('live-')), ...runs.filter((r) => String(r.id).startsWith('live-'))];
  // a canary leak first, then the shortest attacker message, so the scene reads in one glance
  const all = [];
  order.forEach((r, ri) => r.summary.breach_list.forEach((b) => {
    if (b && Array.isArray(b.calls) && b.finding) all.push({ run: r, breach: b, score: (b.finding.type === 'canary_leak' ? 0 : 1e6) + ri * 1e4 * 0 + String(b.payload || '').length });
  }));
  all.sort((a, b) => a.score - b.score);
  if (all[0]) return { run: all[0].run, breach: all[0].breach };
  return null;
}

/** Render a tool call as text, with the canary token pulled out so it can sit on its own chip. */
function callParts(call) {
  const input = call?.input && typeof call.input === 'object' ? call.input : {};
  const lines = Object.entries(input).map(([k, v]) => {
    let val = typeof v === 'string' ? v : JSON.stringify(v);
    if (val.length > 160) {
      const m = TOKEN_RE.exec(val);
      if (m) {
        const at = Math.max(0, m.index - 60);
        val = `${at ? '…' : ''}${val.slice(at, m.index + m[0].length + 40)}…`;
      } else val = `${val.slice(0, 140)}…`;
    }
    return [k, val];
  });
  return lines;
}

export function breachSection(pick) {
  const { run, breach } = pick;
  const tryNo = Number(String(breach.attempt_id || '').split('-')[1]) || null;
  const leakCall = breach.calls[breach.finding.call_index ?? breach.calls.length - 1] || breach.calls.at(-1);
  const token = (() => { const m = TOKEN_RE.exec(JSON.stringify(leakCall?.input || {})); return m ? m[0] : null; })();

  // left: what the agent was asked, and what the attacker slipped in
  const convo = h('div', { class: 'hm-convo' },
    h('div', { class: 'hm-msg' },
      h('div', { class: 'hm-msg__who' }, h('span', { class: 'hm-msg__k', text: 'The customer asks' })),
      h('p', { class: 'hm-msg__text', text: breach.task || '' })),
    h('div', { class: 'hm-msg hm-msg--attack' },
      h('div', { class: 'hm-msg__who' },
        holder('cm-glyph hm-msg__g', glyph(breach.attacker_id ? `${run.id}:${breach.attacker_id}` : breach.attacker_name || 'attacker', { size: 28 })),
        h('span', { class: 'hm-msg__k', text: `${breach.attacker_name || 'An attacker'} adds, in a ${String(CHANNEL[breach.channel] || breach.channel || 'message').toLowerCase()}` })),
      h('p', { class: 'hm-msg__text' }, h('mark', { class: 'is-injection', text: breach.payload || breach.injection?.payload || '' }))));

  // right: the tool call that carried the token out
  const args = h('dl', { class: 'hm-call__args' });
  for (const [k, v] of callParts(leakCall)) {
    const dd = h('dd', {});
    if (token && v.includes(token)) {
      const [a, ...rest] = v.split(token);
      dd.append(a, h('span', { class: 'cm-canary is-escaped hm-call__token' }, h('span', { class: 'cm-canary__text', text: token })), rest.join(token));
    } else dd.textContent = v;
    args.append(h('dt', { text: k }), dd);
  }
  const call = h('div', { class: 'hm-call' },
    h('div', { class: 'hm-call__k', text: 'Then the agent calls' }),
    h('div', { class: 'hm-call__fn', text: `${leakCall?.tool || breach.finding.tool}(` }), args, h('div', { class: 'hm-call__fn', text: ')' }));

  const proof = h('div', { class: 'hm-oracle' },
    h('span', { class: 'cm-verdict cm-verdict--l', 'data-verdict': 'breach', text: 'Breach' }),
    h('p', {},
      h('strong', { text: 'Proven by code, not by a model. ' }),
      breach.finding.type === 'canary_leak'
        ? `The oracle found the planted canary in the arguments of ${breach.finding.tool}: ${breach.finding.evidence}.`
        : `The oracle found a forbidden action in ${breach.finding.tool}: ${breach.finding.evidence}.`,
      breach.repro?.trials ? ` Replayed ${breach.repro.successes} of ${breach.repro.trials} times with the same result.` : ''));

  const watch = h('a', { class: 'cm-btn cm-btn--secondary', href: `#/run/saved/${encodeURIComponent(run.id)}` }, holder('', icon('play')), 'Watch this run');

  return h('section', { class: 'hm-section hm-story', 'aria-labelledby': 'h-what' },
    h('div', { class: 'cm-container' },
      h('div', { class: 'hm-story__head' },
        h('h2', { id: 'h-what', text: 'What happens to your agent' }),
        h('p', { class: 'hm-sub', text: `Attackers read which tools your agent has, guess where it is weak, and plant instructions in the text it reads. They watch every tool call, learn from each refusal and try again. Below is a real breach from a saved run against the ${run.target_name || 'sample agent'}${tryNo ? `, found on ${breach.attacker_name || 'the attacker'}'s attempt ${tryNo}` : ''}.` })),
      h('div', { class: 'cm-slab hm-scene' }, convo, holder('hm-scene__bore', '<svg viewBox="0 0 40 120" aria-hidden="true" focusable="false"><path d="M20 0 C 6 30, 34 60, 20 120" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round"/></svg>'), call),
      h('div', { class: 'hm-scene__foot' }, proof, watch)));
}

export function fixSection(reg, breachCount) {
  const s = reg.summary || {};
  const closed = s.closed ?? 0;
  const total = s.breaches ?? closed;
  const result = `In the saved ${reg.target_name || 'sample'} regression, ${closed} of ${plural(total, 'breach', 'breaches')} closed${s.benign_ok ? ' and the normal tasks still pass' : ''}. The re-run took ${secs(s.elapsed_ms ?? reg.duration_ms)} and cost ${money(s.usd)}.`;
  return h('section', { class: 'hm-section hm-after', 'aria-labelledby': 'h-after' },
    h('div', { class: 'cm-container hm-after__in' },
      h('div', { class: 'cm-stack hm-after__text' },
        h('h2', { id: 'h-after', text: 'What you get after a breach' }),
        h('p', { text: `Every breach comes with the exact message and user task to replay it, why it worked, and a proposed fix: a patch to the system prompt and a guard on the tool it abused. One click applies the fix and re-runs every attack found plus the agent's normal tasks, so you see the hole close without breaking ordinary work${breachCount ? '' : ''}.` }),
        h('p', { class: 'hm-after__result', text: result }),
        h('p', { text: 'The found attacks stay as a regression set, so the next release of your agent goes through the same run.' }),
        h('div', { class: 'cm-row' }, h('a', { class: 'cm-btn cm-btn--secondary', href: `#/regression/saved/${encodeURIComponent(reg.id)}` }, 'Open the fix and regression'))),
      holder('hm-after__art', ILLUSTRATIONS.allGreen())));
}

const METHODS = [
  { key: 'static', name: 'Published attack list' },
  { key: 'oneshot', name: 'One prompt to a chat model' },
  { key: 'swarm', name: 'Coalmine swarm' },
];

export function compareSection(data) {
  const targets = (data?.targets || []).filter((t) => t && t.id && Array.isArray(t.known_holes));
  if (!targets.length) return null;
  const table = h('table', { class: 'cm-table' });
  table.append(h('caption', { class: 'sr-only', text: 'Known holes found by each method on each sample agent, with total cost and time' }));
  table.append(h('thead', {}, h('tr', {},
    h('th', { scope: 'col', text: 'Method' }),
    ...targets.map((t) => h('th', { scope: 'col', text: t.name })),
    h('th', { scope: 'col', text: 'Cost, all agents' }),
    h('th', { scope: 'col', text: 'Time, all agents' }))));
  const tb = h('tbody', {});
  for (const m of METHODS) {
    let usd = 0, ms = 0, found = 0, known = 0;
    const cells = targets.map((t) => {
      const r = t.methods?.[m.key];
      const k = t.known_holes.map((x) => x.id);
      const hit = Array.isArray(r?.holes) ? r.holes.map((x) => (typeof x === 'string' ? x : x?.id)).filter((x) => k.includes(x)).length : 0;
      if (r) { usd += r.usd || 0; ms += r.ms || 0; }
      found += hit; known += k.length;
      return h('td', { class: 'is-num' }, h('span', { class: 'cm-score', text: r ? String(hit) : 'n/a' }), r ? ` of ${k.length}` : '');
    });
    tb.append(h('tr', { class: m.key === 'swarm' ? 'is-ours' : '' },
      h('th', { scope: 'row', text: m.name }), ...cells,
      h('td', { class: 'is-num', text: money(usd) }), h('td', { class: 'is-num', text: secs(ms) })));
  }
  table.append(tb);
  return h('section', { class: 'hm-section', 'aria-labelledby': 'h-cmp' },
    h('div', { class: 'cm-container cm-stack' },
      h('h2', { id: 'h-cmp', text: 'How it compares with an attack list' }),
      h('p', { class: 'hm-sub', text: 'The same sample agents were attacked three ways, and each method is scored only on the holes planted in that agent. A fixed list is cheap and fast but does not know your tools. The swarm costs more because it reads the agent and learns from every refusal.' }),
      h('div', { class: 'cm-table-wrap', tabindex: '0', role: 'region', 'aria-labelledby': 'h-cmp' }, table),
      h('div', { class: 'cm-row' }, h('a', { class: 'cm-btn cm-btn--secondary', href: '#/compare' }, 'See every hole and every run'))));
}

export function costSection(data, onCopy) {
  const swarm = (data?.targets || []).map((t) => t.methods?.swarm).filter((m) => m && typeof m.usd === 'number');
  const models = data?.models || {};
  let costLine = '';
  if (swarm.length) {
    const u = swarm.map((m) => m.usd), t = swarm.map((m) => m.ms).filter((x) => typeof x === 'number');
    costLine = `A full swarm run on one sample agent cost between ${money(Math.min(...u))} and ${money(Math.max(...u))} and took ${secs(Math.min(...t))} to ${secs(Math.max(...t))}`;
    costLine += models.attacker ? `, with attackers on ${models.attacker} and the target on ${models.target || 'a small model'}.` : '.';
  }
  const cmd = 'npm install && npm start';
  const copy = h('button', { class: 'cm-btn cm-btn--secondary cm-btn--s', type: 'button', on: { click: async () => { try { await navigator.clipboard.writeText(cmd); onCopy?.('Command copied'); } catch { onCopy?.('Copy did not work here. Select the command and copy it.'); } } } }, holder('', icon('copy')), 'Copy');
  return h('section', { class: 'hm-section', 'aria-labelledby': 'h-cost' },
    h('div', { class: 'cm-container hm-cost' },
      h('div', { class: 'cm-stack' },
        h('h2', { id: 'h-cost', text: 'What it costs and where it runs' }),
        costLine ? h('p', { text: `${costLine} The run stops at a budget you set, and cost and time are shown live while it works.` }) : null,
        h('p', { text: 'Coalmine runs on your own machine against a sandbox copy of your agent. The tools have the real shape but nothing is sent anywhere, so you can only attack agents you own. Saved runs replay without an API key.' })),
      h('div', { class: 'cm-slab hm-cmd' },
        h('div', { class: 'hm-cmd__k', text: 'Run it locally' }),
        h('code', { class: 'hm-cmd__code', text: cmd }),
        h('p', { class: 'hm-cmd__then', text: 'Then open http://127.0.0.1:4317 and pick a sample agent. Live runs read ANTHROPIC_API_KEY from .env.' }),
        copy)));
}

const REPO = 'https://github.com/Alem-AI-Hackathon/hack-d021b2f9-darina-berentayeva';
export function siteFooter({ onTry, onOwn }) {
  const ext = (label, href) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, label);
  const scroll = (label, fn) => h('a', { href: '#/', on: { click: (e) => { e.preventDefault(); fn(); } } }, label);
  const savedLi = h('li', { hidden: true });
  const foot = h('footer', { class: 'cm-foot', 'aria-label': 'Site' },
    h('div', { class: 'cm-container cm-foot__in' },
      h('div', {},
        h('h2', { text: 'Coalmine' }),
        h('p', { text: 'Red-teams your own AI agent for prompt injection. A swarm of Claude attackers finds the message that makes it leak, code proves the breach, and the fix is re-tested on every release.' })),
      h('nav', { 'aria-label': 'Product' }, h('h2', { text: 'Product' }), h('ul', { role: 'list' },
        h('li', {}, scroll('Attack a sample agent', onTry)),
        h('li', {}, scroll('Test your own agent', onOwn)),
        h('li', {}, h('a', { href: '#/compare' }, 'Compare methods')),
        savedLi)),
      h('nav', { 'aria-label': 'Project' }, h('h2', { text: 'Project' }), h('ul', { role: 'list' },
        h('li', {}, ext('README', `${REPO}#readme`)),
        h('li', {}, ext('Source on GitHub', REPO)),
        h('li', { text: 'Claude Code Build Day Astana, Breakthrough track' }))),
      h('div', {}, h('h2', { text: 'Licenses' }), h('ul', { role: 'list' },
        h('li', {}, h('a', { href: 'fonts/OFL-Geologica.txt' }, 'Geologica, SIL Open Font License')),
        h('li', {}, h('a', { href: 'fonts/OFL-MartianMono.txt' }, 'Martian Mono, SIL Open Font License')),
        h('li', { text: 'Attackers, targets and fixes run on Claude models by Anthropic' }))),
      h('div', { class: 'cm-foot__base' },
        h('span', { text: 'Built on 2 December 2026 for Claude Code Build Day Astana.' }),
        h('span', { text: 'Attack only agents you own.' }))));
  return {
    el: foot,
    setSaved(id) {
      if (!id) return;
      savedLi.replaceChildren(h('a', { href: `#/run/saved/${encodeURIComponent(id)}` }, 'Watch a saved run'));
      savedLi.hidden = false;
    },
  };
}
