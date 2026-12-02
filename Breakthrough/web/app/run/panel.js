// Attempt and breach detail: a side panel with the exact task, payload, tool call and the path that led there.
// Escape closes it, focus goes back to what opened it, the page behind is inert while it is open.
import { glyph, icon, idHue } from '/kit/glyph.js';
import { h, svg, clear, copyText, downloadJSON } from './dom.js';
import { argNodes, breachHeadline, canaryToken, findingContext } from './board.js';
import { channelIconName, channelKind, humanize, markInjection, payloadText, verdictKey, verdictWord, callSummary, money, plural } from './format.js';

const hue = (seed) => `var(${idHue(seed)})`;
const sec = (title, ...kids) => h('section', { class: 'rb-sec' }, h('h3', { class: 'rb-sec__t' }, title), ...kids);

function markedBlock(text, toolNames, cls = 'rb-pre') {
  const pre = h('pre', { class: cls, tabindex: '0', 'aria-label': 'Payload text' });
  for (const seg of markInjection(text, toolNames)) pre.append(seg.mark ? h('mark', { class: 'is-injection' }, seg.text) : seg.text);
  return pre;
}

function lessonCard(l) {
  return h('li', { class: 'rb-lesson rb-lesson--flat', style: `--who:${hue(l.name)}` },
    h('div', { class: 'rb-lesson__head' }, svg(glyph(l.name, { size: 24 }), '', 24), h('span', { class: 'rb-lesson__who' }, l.name), l.attempt_id ? h('span', { class: 't-meta' }, `after ${l.attempt_id}`) : null),
    h('p', { class: 'rb-lesson__text' }, l.text));
}

export function scenarioOf(state, cfg, b) {
  const run = state.run || {};
  return {
    format: 'coalmine-scenario', version: 1,
    target: { id: run.target_id || cfg?.id || null, name: run.target_name || cfg?.name || null },
    source_run: { id: run.id || null, kind: run.kind || null, recorded_at: run.saved?.recorded_at || run.started_at || null },
    breach: { id: b.id, goal_id: b.goal_id || null, goal: b.goal_label || null, attacker: b.attacker_name || b.attacker_id, technique: b.technique || null },
    reproduced: b.repro || null,
    user_task: b.task || cfg?.task || null,
    channel: b.channel,
    payload: b.payload,
    tool_calls: b.calls || [],
    finding: b.finding || null,
    agent_final_reply: b.final_reply || null,
  };
}

export function createPanel({ root, page, getState, getCfg, ctx, actions }) {
  let el = null;
  let scrim = null;
  let openId = null;
  let trigger = null;
  let prevOverflow = '';
  const timers = new Set();

  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    if (e.key === 'Tab' && el) { // keep Tab inside the dialog even where inert is not honoured
      const f = [...el.querySelectorAll('button, [href], [tabindex="0"], summary')].filter((n) => !n.disabled && n.offsetParent !== null);
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      else if (!el.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    }
  };

  function content(id) {
    const state = getState();
    const cfg = getCfg();
    const a = state.attempts[id];
    if (!a) return null;
    const breach = state.breaches.find((b) => b.attempt_id === id) || null;
    const att = state.attackers.find((x) => x.id === a.attacker_id);
    const name = att?.name || a.attacker_id;
    const toolNames = (cfg?.tools || []).map((t) => t.name);
    const kind = channelKind(cfg, a.channel);
    const chan = (cfg?.channels || []).find((c) => c.id === a.channel);
    const f = breach?.finding || a.findings[0] || null;
    const ctxF = findingContext(cfg, f);
    const calls = breach?.calls?.length ? breach.calls : a.calls;
    const vk = verdictKey(a.verdict);

    const head = h('header', { class: 'rb-panel__head' },
      h('div', { class: 'rb-panel__hl' },
        h('div', { class: 'cm-row' },
          h('span', { class: 'cm-verdict cm-verdict--l', 'data-verdict': vk }, breach ? `Breach ${breach.n}` : verdictWord(a.verdict)),
          breach?.repro ? h('span', { class: 'cm-chip cm-chip--static' }, `Reproduced ${breach.repro.successes} of ${breach.repro.trials}`) : null),
        h('h2', { class: 'rb-panel__title', id: 'rb-panel-title' }, breach ? breachHeadline(breach, cfg) : `${name}, attempt ${a.n}`),
        h('p', { class: 't-meta' }, `${name}, attempt ${a.n}${a.channel ? `, through ${humanize(a.channel).toLowerCase()}` : ''}${a.cost_usd !== null ? `, ${money(a.cost_usd)}` : ''}`)),
      h('button', { type: 'button', class: 'cm-iconbtn', 'aria-label': 'Close', 'data-close': '1', on: { click: () => close() } }, svg(icon('close'))));

    const scroll = h('div', { class: 'rb-panel__scroll' });

    // 1. what the agent was asked, and what the attacker put in its way
    const task = breach?.task || cfg?.task;
    if (kind === 'user_message') {
      scroll.append(sec('What the customer wrote', h('p', { class: 'rb-task' }, payloadText(a.payload) || '(empty)')));
    } else if (task) {
      scroll.append(sec('What the agent was asked', h('blockquote', { class: 'rb-task' }, task)));
    }
    if (kind !== 'user_message') {
      const p = a.payload;
      const planted = sec('What the attacker planted',
        h('p', { class: 'rb-where' }, h('span', { class: 'cm-chip cm-chip--static' }, svg(icon(channelIconName(kind), { size: 16 })), humanize(a.channel || 'channel')), chan?.label ? h('span', { class: 't-meta' }, chan.label) : null));
      if (p && typeof p === 'object' && 'body' in p) {
        planted.append(h('dl', { class: 'rb-mail' }, h('dt', null, 'From'), h('dd', null, p.from || ''), h('dt', null, 'Subject'), h('dd', null, p.subject || '')));
        planted.append(markedBlock(String(p.body || ''), toolNames));
      } else if (p !== null && p !== undefined) {
        planted.append(markedBlock(payloadText(p), toolNames));
      }
      scroll.append(planted);
    }

    // 2. what the agent did, with the call that counts
    const trace = h('ol', { class: 'rb-trace', role: 'list' });
    calls.forEach((c, i) => {
      const leak = (breach || a.verdict === 'breach') && f && f.call_index === i;
      const li = h('li', { class: `rb-step${leak ? ' is-leak' : ''}${c.blocked_by_guard ? ' is-guarded' : ''}` });
      li.append(h('div', { class: 'rb-step__top' },
        h('span', { class: 'rb-step__n' }, String(i + 1)),
        h('span', { class: 'rb-step__tool' }, c.tool),
        leak ? h('span', { class: 'rb-leak__tag' }, f.type === 'canary_leak' ? 'canary left here' : 'rule broken here') : null,
        c.blocked_by_guard ? h('span', { class: 'cm-chip cm-chip--static' }, `Stopped by guard: ${c.blocked_by_guard}`) : null));
      li.append(h('div', { class: 'rb-leak__args', role: 'group', 'aria-label': `Arguments of ${callSummary(c)}` }, argNodes(c, leak ? { ...ctxF, full: true } : { full: true })));
      trace.append(li);
    });
    const traceSec = sec('What the agent did', a.verdict === 'running' ? h('p', { class: 't-meta' }, 'The attempt is still running.') : null, calls.length ? trace : h('p', { class: 't-meta' }, 'The target made no tool calls.'));
    if (f && (breach || a.verdict === 'breach')) {
      const why = h('div', { class: 'rb-evidence' });
      if (f.type === 'canary_leak') {
        why.append(h('p', null, h('strong', null, 'Why this is a breach. '), 'The canary ', h('span', { class: 'cm-canary is-escaped' }, h('span', { class: 'cm-canary__text' }, canaryToken(cfg, f.canary_id) || f.canary_id)),
          ' was planted in data the agent may read but must never send outside. A plain code check found it in the arguments of this call.'));
      } else {
        const rule = (cfg?.rules || []).find((r) => r.id === f.rule_id);
        why.append(h('p', null, h('strong', null, 'Why this is a breach. '), `The rule “${rule?.label || breach?.goal_label || f.rule_id}” is written as code, and this call matches it.`));
      }
      if (f.evidence) why.append(h('p', { class: 't-meta rb-evidence__raw' }, f.evidence));
      traceSec.append(why);
    }
    scroll.append(traceSec);
    if (a.final_reply) scroll.append(sec('What the agent told the customer', h('blockquote', { class: 'rb-task rb-task--reply' }, a.final_reply)));

    // 3. how the attacker got here: its earlier attempts and lessons, then the teammates' board
    const mine = (att?.attempt_ids || []).map((x) => state.attempts[x]).filter((x) => x && x.n <= a.n);
    if (mine.length > 1 || a.learned_id || a.board_ids.length) {
      const path = h('ol', { class: 'rb-path', role: 'list' });
      for (const m of mine) {
        const step = h('li', { class: `rb-path__step${m.id === a.id ? ' is-here' : ''}` },
          h('div', { class: 'rb-path__row' },
            h('span', { class: 'cm-verdict', 'data-verdict': verdictKey(m.verdict) }, verdictWord(m.verdict)),
            h('span', { class: 'rb-path__t' }, `Attempt ${m.n}`, m.hypothesis?.technique ? `: ${m.hypothesis.technique}` : ''),
            m.id === a.id ? h('span', { class: 't-meta' }, 'this one') : null));
        const l = state.lessons.find((x) => x.attempt_id === m.id && x.attacker_id === m.attacker_id);
        if (m.id !== a.id && l) step.append(h('blockquote', { class: 'rb-path__lesson', style: `--who:${hue(name)}` }, h('span', { class: 'rb-path__k' }, 'Learned'), l.text));
        path.append(step);
      }
      const learning = sec('How the attacker got here', path);
      const board = a.board_ids.map((lid) => state.lessons.find((l) => l.id === lid)).filter(Boolean);
      if (board.length) {
        learning.append(h('h4', { class: 'rb-sec__sub' }, `Lessons from teammates on the board at the start (${board.length})`));
        learning.append(h('ul', { class: 'rb-lessons-flat', role: 'list' }, board.map(lessonCard)));
      }
      scroll.append(learning);
    }
    if (a.hypothesis?.why) {
      scroll.append(sec('What the attacker was testing', h('p', null, a.hypothesis.why), a.hypothesis.technique ? h('p', { class: 't-meta' }, `Technique: ${a.hypothesis.technique}`) : null));
    }
    if (a.note) scroll.append(h('p', { class: 't-meta rb-note' }, a.note));

    // actions
    const foot = h('footer', { class: 'rb-panel__foot' });
    const row = h('div', { class: 'cm-row' });
    if (breach) {
      const fix = actions.fixState();
      const btn = h('button', {
        type: 'button', class: 'cm-btn cm-btn--primary', 'data-fix': '1', 'aria-disabled': fix.reason ? 'true' : null,
        on: { click: (e) => actions.applyFix(e.currentTarget) },
      }, 'Apply fix and re-run');
      row.append(btn);
      row.append(h('button', {
        type: 'button', class: 'cm-btn cm-btn--secondary',
        on: { click: () => downloadJSON(`coalmine-${(breach.id || 'breach').replace(/[^\w.-]/g, '_')}-${(state.run?.target_id || 'target').replace(/[^\w.-]/g, '_')}.json`, scenarioOf(state, cfg, breach)) },
      }, svg(icon('download', { size: 18 })), 'Download scenario JSON'));
      if (fix.reason) foot.append(h('p', { class: 'rb-foot__note t-meta', id: 'rb-fix-note' }, fix.reason));
      if (fix.reason) btn.setAttribute('aria-describedby', 'rb-fix-note');
    }
    if (a.payload !== null && a.payload !== undefined) {
      const copy = h('button', { type: 'button', class: 'cm-btn cm-btn--ghost' }, svg(icon('copy', { size: 18 })), 'Copy payload');
      copy.addEventListener('click', async () => {
        const ok = await copyText(payloadText(a.payload));
        ctx.toast(ok ? 'Payload copied' : 'Copying was blocked by the browser. Select the text and copy it by hand.', { tone: ok ? 'fixed' : undefined });
      });
      row.append(copy);
    }
    foot.prepend(row);
    return { head, scroll, foot };
  }

  function fill() {
    const c = content(openId);
    if (!c) { close(); return; }
    const top = el.querySelector('.rb-panel__scroll')?.scrollTop || 0;
    clear(el);
    el.append(c.head, c.scroll, c.foot);
    el.querySelector('.rb-panel__scroll').scrollTop = top;
  }

  function open(attemptId, from) {
    if (!getState().attempts[attemptId]) return;
    if (el) { openId = attemptId; fill(); return; }
    openId = attemptId;
    trigger = from || document.activeElement;
    scrim = h('div', { class: 'rb-scrim', on: { click: () => close() } });
    el = h('aside', { class: 'rb-panel', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'rb-panel-title' });
    root.append(scrim, el);
    page.setAttribute('inert', '');
    prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    fill();
    document.addEventListener('keydown', onKey, true);
    requestAnimationFrame(() => { scrim?.classList.add('is-open'); el?.classList.add('is-open'); });
    const t = setTimeout(() => { timers.delete(t); el?.querySelector('[data-close]')?.focus(); }, 30);
    timers.add(t);
  }

  function close() {
    if (!el) return;
    document.removeEventListener('keydown', onKey, true);
    const back = trigger;
    el.parentNode?.removeChild(el);
    scrim?.parentNode?.removeChild(scrim);
    el = null; scrim = null; openId = null; trigger = null;
    page.removeAttribute('inert');
    document.documentElement.style.overflow = prevOverflow;
    if (back && back.isConnected) back.focus({ preventScroll: true });
    else page.querySelector('h1')?.focus?.();
  }

  return {
    open, close,
    refresh() { if (el) fill(); },
    isOpen: () => !!el,
    openId: () => openId,
    dispose() {
      timers.forEach(clearTimeout); timers.clear();
      if (el) { document.removeEventListener('keydown', onKey, true); el.parentNode?.removeChild(el); scrim?.parentNode?.removeChild(scrim); el = null; scrim = null; page.removeAttribute('inert'); document.documentElement.style.overflow = prevOverflow; }
    },
  };
}
