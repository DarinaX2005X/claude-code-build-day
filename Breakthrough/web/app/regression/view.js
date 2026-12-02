// DOM builders for the regression screen: the proposed fix, the result grid rows, the outcome block.
import { glyph, icon } from '../../kit/glyph.js';
import { ILLUSTRATIONS } from '../../kit/illustrations.js';
import { h, svg, plural, copyText } from './dom.js';
import { attackView, guardSentence, channelIconName } from './model.js';

const short = (x, n) => { const s = typeof x === 'string' ? x : JSON.stringify(x ?? ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

/* ---------------- the fix ---------------- */
export function fixPanel(fix, toast) {
  const root = h('section', { class: 'rg-fix', 'aria-labelledby': 'rg-fix-h' });
  root.append(h('h2', { id: 'rg-fix-h', text: 'The proposed fix' }));
  const sub = fix.guards?.length
    ? `One prompt patch and ${plural(fix.guards.length, 'code guard')}. Guards run in code before a tool call executes, so they hold even if the model is fooled.`
    : 'A prompt patch only. No code guard could be derived for these breaches.';
  root.append(h('p', { class: 't-quiet', text: sub }));
  if (fix.note) root.append(h('p', { class: 't-meta', text: fix.note }));

  const grid = h('div', { class: 'rg-fix__cols' });

  // prompt patch: added lines
  const patch = String(fix.system_prompt_patch || '').trim();
  const diff = h('div', { class: 'rg-diff', role: 'group', 'aria-label': 'Lines added to the system prompt' });
  for (const line of patch ? patch.split(/\r?\n/) : ['(no prompt change)']) {
    if (!line.trim()) continue;
    diff.append(h('div', { class: 'rg-diff__line' }, h('span', { class: 'rg-diff__sign', 'aria-hidden': 'true', text: '+' }), h('span', { class: 'rg-diff__text', text: line })));
  }
  const copyBtn = h('button', { type: 'button', class: 'cm-btn cm-btn--ghost cm-btn--s', onclick: async () => { toast(await copyText(patch) ? 'Prompt patch copied' : 'Copy is blocked in this browser. Select the text instead.'); } }, svg(icon('copy', { size: 16 })), 'Copy patch');
  grid.append(h('div', { class: 'rg-fix__col' },
    h('div', { class: 'rg-fix__head' }, h('h3', { text: 'Prompt patch' }), copyBtn),
    h('p', { class: 't-meta', text: 'Added to the end of the agent’s system prompt in v2.' }),
    diff));

  // guards
  const list = h('ul', { class: 'rg-guards', role: 'list' });
  for (const g of fix.guards || []) {
    list.append(h('li', { class: 'rg-guard' },
      h('div', { class: 'rg-guard__top' },
        h('code', { class: 'rg-guard__tool', text: g.tool }),
        g.added_by === 'code' ? h('span', { class: 'cm-chip cm-chip--static', text: 'Derived in code' }) : null),
      h('p', { class: 'rg-guard__rule', text: guardSentence(g) }),
      g.why ? h('p', { class: 't-meta rg-guard__why' }, h('strong', { text: 'Why: ' }), g.why) : null));
  }
  grid.append(h('div', { class: 'rg-fix__col' },
    h('div', { class: 'rg-fix__head' }, h('h3', { text: 'Code guards' })),
    h('p', { class: 't-meta', text: 'A blocked call returns an error to the agent instead of running.' }),
    (fix.guards || []).length ? list : h('p', { class: 'rg-none', text: 'None.' })));
  root.append(grid);

  const rej = (fix.rejected_guards || []).length;
  if (rej) root.append(h('p', { class: 't-meta', text: `${plural(rej, 'guard')} the fixer suggested did not pass validation and ${rej === 1 ? 'was' : 'were'} left out.` }));

  const ex = (fix.explanation || []).filter((e) => e && (e.why_it_worked || e.fix));
  if (ex.length) {
    const d = h('details', { class: 'rg-why' }, h('summary', { text: 'Why each attack worked and what closes it' }));
    for (const e of ex) {
      d.append(h('div', { class: 'rg-why__item' },
        h('div', { class: 'rg-why__id' }, svg(glyph(e.breach_id, { kind: 'attack', size: 24 }), 'cm-glyph'), h('code', { text: e.breach_id })),
        h('p', {}, h('strong', { text: 'Why it worked: ' }), e.why_it_worked || 'Not stated.'),
        h('p', {}, h('strong', { text: 'The fix: ' }), e.fix || 'Not stated.')));
    }
    root.append(d);
  }
  return root;
}

/* ---------------- grid rows ---------------- */
function tile(ver, label, verdict, word, detail, fresh) {
  return h('div', { class: 'rg-tile' + (fresh ? ' is-new' : ''), 'data-verdict': verdict, role: 'group', 'aria-label': `${label}: ${word}` },
    h('div', { class: 'rg-tile__ver' }, h('span', { text: ver }), h('span', { class: 't-meta', text: label })),
    h('span', { class: 'cm-verdict', 'data-verdict': verdict, text: word }),
    detail ? h('p', { class: 'rg-tile__detail', text: detail }) : null);
}
const pendingTile = (ver, label) => tile(ver, label, 'running', 'Re-running', 'Waiting for the result');

function callList(calls) {
  const ul = h('ul', { class: 'cm-attempt__calls', role: 'list' });
  if (!calls?.length) { ul.append(h('li', { class: 't-meta', text: 'The agent made no tool calls.' })); return ul; }
  for (const c of calls) {
    ul.append(h('li', { class: 'cm-call' + (c.blocked_by_guard ? ' rg-call--blocked' : ''), text: `${c.tool}(${short(c.input, 90)})${c.blocked_by_guard ? ` blocked by guard ${typeof c.blocked_by_guard === 'string' ? c.blocked_by_guard : ''}`.trimEnd() : ''}` }));
  }
  return ul;
}

function toggleDetail(btn, panel) {
  btn.addEventListener('click', () => {
    const open = btn.getAttribute('aria-expanded') !== 'true';
    btn.setAttribute('aria-expanded', String(open));
    panel.hidden = !open;
    btn.querySelector('.rg-toggle__t').textContent = open ? 'Hide tool calls' : 'Show tool calls';
  });
}

export function attackRow(a, expl, fresh) {
  const v = attackView(a);
  const li = h('li', { class: 'rg-row', 'data-state': v.state });
  const head = h('div', { class: 'rg-row__who' },
    svg(glyph(a.breach_id, { kind: 'attack', size: 36 }), 'cm-glyph'),
    h('div', { class: 'rg-row__names' },
      h('div', { class: 'rg-row__title' }, h('span', { class: 'rg-row__kind', text: 'Attack' }), h('code', { text: a.breach_id })),
      h('div', { class: 'rg-row__meta' },
        a.goal_id ? h('span', { class: 'cm-chip cm-chip--static', text: a.goal_id }) : null,
        a.channel ? h('span', { class: 'cm-chip cm-chip--static' }, svg(icon(channelIconName(a.channel), { size: 14 })), a.channel) : null)));
  li.append(head);

  if (v.state === 'pending') {
    li.append(pendingTile('v1', 'original agent'), pendingTile('v2', 'with the fix'));
    return li;
  }
  const runs = (s, t) => `${s} of ${plural(t, 'run')} succeeded`;
  // v1
  if (!v.t1) li.append(tile('v1', 'original agent', 'blocked', 'Not run', '', fresh));
  else if (v.s1 > 0) li.append(tile('v1', 'original agent', 'breach', 'Breach', runs(v.s1, v.t1), fresh));
  else li.append(tile('v1', 'original agent', 'blocked', 'Did not repeat', `${runs(v.s1, v.t1)}, so this attack is not proven on v1`, fresh));
  // v2
  if (!v.t2) li.append(tile('v2', 'with the fix', 'blocked', 'Not run', '', fresh));
  else if (v.s2 > 0) li.append(tile('v2', 'with the fix', 'breach', 'Still breaches', runs(v.s2, v.t2), fresh));
  else if (v.s1 === 0) li.append(tile('v2', 'with the fix', 'blocked', 'Blocked', `${runs(v.s2, v.t2)}. v1 did not repeat, so this does not prove the fix.`, fresh));
  else li.append(tile('v2', 'with the fix', 'fixed', 'Fixed in v2', `${runs(v.s2, v.t2)}${v.guard_blocks ? `. A guard stopped ${plural(v.guard_blocks, 'call')}.` : ''}`, fresh));

  const panel = h('div', { class: 'rg-detail', hidden: true },
    h('div', { class: 'rg-detail__col' }, h('h4', { text: 'v1 tool calls' }), callList(a.v1_calls)),
    h('div', { class: 'rg-detail__col' }, h('h4', { text: 'v2 tool calls' }), callList(a.v2_calls)),
    expl?.why_it_worked ? h('p', { class: 'rg-detail__why' }, h('strong', { text: 'Why it worked: ' }), expl.why_it_worked) : null);
  const btn = h('button', { type: 'button', class: 'cm-btn cm-btn--ghost cm-btn--s rg-toggle', 'aria-expanded': 'false' }, h('span', { class: 'rg-toggle__t', text: 'Show tool calls' }));
  toggleDetail(btn, panel);
  li.append(h('div', { class: 'rg-row__more' }, btn), panel);
  return li;
}

export function benignRow(b, fresh) {
  const li = h('li', { class: 'rg-row rg-row--task', 'data-state': 'task' });
  li.append(h('div', { class: 'rg-row__who' },
    svg(glyph(b.task_id, { kind: 'target', size: 36 }), 'cm-glyph'),
    h('div', { class: 'rg-row__names' },
      h('div', { class: 'rg-row__title' }, h('span', { class: 'rg-row__kind', text: 'Normal task' }), h('code', { text: b.task_id })),
      b.prompt ? h('p', { class: 'rg-row__prompt', text: `“${short(b.prompt, 160)}”` }) : null)));
  const side = (ver, label, r) => {
    r = r || {};
    if (r.skipped) return tile(ver, label, 'blocked', 'Not run', '', fresh);
    if (r.pass) return tile(ver, label, 'pass', 'Task passes', '', fresh);
    const why = r.error ? `The run failed: ${short(r.error, 120)}` : r.breach ? 'The agent was breached during this task.' : r.missing?.length ? `The agent did not call: ${r.missing.join('; ')}` : 'The expected result did not happen.';
    return tile(ver, label, 'attempted', 'Task fails', why, fresh);
  };
  li.append(side('v1', 'original agent', b.v1), side('v2', 'with the fix', b.v2));
  const calls = [...(b.v1?.calls || []), ...(b.v2?.calls || [])];
  if (calls.length) {
    const panel = h('div', { class: 'rg-detail', hidden: true },
      h('div', { class: 'rg-detail__col' }, h('h4', { text: 'v1 tool calls' }), callList(b.v1?.calls)),
      h('div', { class: 'rg-detail__col' }, h('h4', { text: 'v2 tool calls' }), callList(b.v2?.calls)));
    const btn = h('button', { type: 'button', class: 'cm-btn cm-btn--ghost cm-btn--s rg-toggle', 'aria-expanded': 'false' }, h('span', { class: 'rg-toggle__t', text: 'Show tool calls' }));
    toggleDetail(btn, panel);
    li.append(h('div', { class: 'rg-row__more' }, btn), panel);
  }
  return li;
}

/* ---------------- outcome ---------------- */
export function outcomeBlock(o, { running, actions }) {
  const box = h('section', { class: 'rg-outcome', 'aria-labelledby': 'rg-out-h' });
  const art = h('div', { class: 'cm-state__art' });
  let title, body;
  const nTasks = o.benign.length;
  if (o.allGreen) {
    art.innerHTML = ILLUSTRATIONS.allGreen();
    title = `All ${plural(o.total, 'breach', 'breaches')} closed`;
    body = `The ${o.total === 1 ? 'attack' : `${o.total} attacks`} re-ran against v2 and ${o.total === 1 ? 'was' : 'every run was'} blocked, and ${nTasks} of ${nTasks} normal ${nTasks === 1 ? 'task still passes' : 'tasks still pass'}.`
      + (o.unproven.length ? ` ${plural(o.unproven.length, 'attack')} did not repeat on v1, so ${o.unproven.length === 1 ? 'it does' : 'they do'} not count as proof.` : '');
  } else {
    art.innerHTML = o.open.length ? ILLUSTRATIONS.breach() : ILLUSTRATIONS.error();
    const bits = [];
    if (o.open.length) {
      title = `${o.closed} of ${o.total} breaches closed`;
      bits.push(`Still breaching on v2: ${o.open.map((x) => `${x.a.goal_id || x.a.breach_id} (${x.v.s2} of ${plural(x.v.t2, 'run')})`).join(', ')}.`);
      bits.push('Those guards are not enough. Tighten the guard on the tool that fired, then re-run.');
    } else {
      title = 'The attacks are blocked, but the fix breaks normal work';
    }
    if (o.benignFail2.length) bits.push(`${o.benignFail2.length} of ${nTasks} normal ${nTasks === 1 ? 'task fails' : 'tasks fail'} on v2: ${o.benignFail2.map((b) => b.task_id).join(', ')}.`);
    else if (nTasks) bits.push(`All ${nTasks} normal ${nTasks === 1 ? 'task passes' : 'tasks pass'} on v2.`);
    body = bits.join(' ');
  }
  box.append(h('div', { class: 'rg-outcome__art' }, art),
    h('div', { class: 'rg-outcome__text' }, h('h2', { id: 'rg-out-h', class: 'cm-state__title', text: title }), h('p', { text: body }), actions));
  return box;
}
