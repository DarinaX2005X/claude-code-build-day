// Run board: one screen for live runs (streamRun) and saved runs (getSaved + playEvents), same reducer.
import { applyEvent, newRunState, playEvents } from '../events.js';
import { glyph, icon } from '/kit/glyph.js';
import { ILLUSTRATIONS } from '/kit/illustrations.js';
import { h, svg, clear } from '../run/dom.js';
import { clock, duration, fallbackText, money, plural, prettyModel, when } from '../run/format.js';
import { Keyed, renderBreaches, renderGoals, renderLanes, renderLessons, renderRecon, breachHeadline } from '../run/board.js';
import { createPanel } from '../run/panel.js';

const CSS_ID = 'rb-css';
const SPEEDS = [1, 6, 20];
const SEG_COLORS = ['var(--ink)', 'var(--ink-3)', 'var(--line-strong)'];

function ensureCss() {
  let link = document.getElementById(CSS_ID);
  if (link) return Promise.resolve();
  link = h('link', { rel: 'stylesheet', href: '/app/run.css', id: CSS_ID });
  document.head.append(link);
  return new Promise((res) => { link.addEventListener('load', res, { once: true }); link.addEventListener('error', res, { once: true }); setTimeout(res, 1500); });
}

function routeOf(params) {
  const m = /#\/run\/(live|saved)\/([^/?#]+)/.exec(location.hash || '');
  return { mode: params?.mode || params?.kind || m?.[1] || 'saved', id: decodeURIComponent(String(params?.id || m?.[2] || '')) };
}

export function mount(root, params, ctx) {
  const { mode, id } = routeOf(params);
  const api = ctx.api;
  const timers = new Set();
  const prevTitle = document.title;
  let disposed = false;
  let raf = 0;
  let closeStream = null;
  let player = null;
  let view = null;
  let state = newRunState();
  let events = null; // saved: the full list, kept for Replay
  let cfg = null;
  let conn = 'open';
  let speed = 6;
  let bulk = false;
  let openedAt = performance.now();
  let savedRegression = null;
  let fixBusy = false;
  let lastPanelSig = '';

  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); if (!disposed) fn(); }, ms); timers.add(t); return t; };
  root.replaceChildren();
  root.style.visibility = 'hidden';
  const cssReady = ensureCss().then(() => { root.style.visibility = ''; });
  const host = h('div', { class: 'rb' });
  root.append(host);

  // ---------- fix actions (shared by the summary and the breach panel) ----------
  const actions = {
    fixState() {
      if (state.status !== 'done') return { reason: 'The fix can be applied once the run has finished.' };
      if (!state.breaches.length) return { reason: 'This run has no breach to fix.' };
      if (mode === 'live' || savedRegression || ctx.status?.has_key) return {};
      return { reason: 'Applying the fix runs the agent again and needs an API key. No saved fix run exists for this target yet.' };
    },
    async applyFix(btn) {
      const fs = actions.fixState();
      if (fs.reason) { ctx.toast(fs.reason); return; }
      if (fixBusy) return;
      if (mode === 'saved' && savedRegression) { ctx.navigate(`#/regression/saved/${encodeURIComponent(savedRegression.id)}`); return; }
      fixBusy = true;
      document.querySelectorAll('[data-fix]').forEach((b) => b.setAttribute('aria-busy', 'true'));
      try {
        const res = await api.fixRun(id);
        if (!disposed) ctx.navigate(`#/regression/live/${encodeURIComponent(res.run_id)}`);
      } catch (err) {
        ctx.toast(err?.message || 'The fix run could not start. Try again.', { tone: 'breach' });
      } finally {
        fixBusy = false;
        document.querySelectorAll('[data-fix]').forEach((b) => b.removeAttribute('aria-busy'));
      }
    },
  };

  // ---------- the view: built once per replay ----------
  function buildView() {
    const el = {};
    const page = h('div', { class: 'rb-page' });
    const wrap = h('div', { class: 'cm-container rb-wrap' });
    page.append(wrap);

    el.crumb = h('a', { class: 'cm-btn cm-btn--ghost cm-btn--s rb-back', href: '#/' }, svg(icon('back', { size: 18 })), 'All targets');
    el.glyph = h('span', { class: 'rb-title__g' });
    el.h1 = h('h1', { class: 'rb-h1', tabindex: '-1' }, 'Loading run');
    el.label = h('p', { class: 'rb-label' });
    el.status = h('p', { class: 'rb-status', role: 'status' });
    el.fallbacks = h('div', { class: 'cm-chip-row rb-fallbacks', hidden: true });
    wrap.append(
      h('div', { class: 'rb-top' }, el.crumb),
      h('div', { class: 'rb-title' }, el.glyph, h('div', { class: 'rb-title__t' }, el.h1, el.label)),
      el.status, el.fallbacks,
    );

    // meters + transport
    const meter = (label, extraBar) => {
      const m = h('div', { class: 'cm-meter' });
      m.label = h('span', { class: 'cm-meter__label' }, label);
      m.value = h('span', { class: 'cm-meter__value' }, '-');
      m.cap = h('span', { class: 'cm-meter__cap' });
      m.append(m.label, m.value);
      if (extraBar) { m.bar = h('div', { class: 'cm-meter__bar', hidden: true }); m.append(m.bar); }
      m.append(m.cap);
      return m;
    };
    el.mCost = meter('Cost so far', true);
    el.mTime = meter('Elapsed');
    el.mAtt = meter('Attempts');
    el.mBreach = meter('Breaches');
    el.bar = h('div', { class: 'rb-bar' }, h('div', { class: 'cm-meters' }, el.mCost, el.mTime, el.mAtt, el.mBreach));
    el.transport = h('div', { class: 'rb-transport', hidden: mode !== 'saved' });
    el.btnPause = h('button', { type: 'button', class: 'cm-btn cm-btn--secondary cm-btn--s', on: { click: () => togglePause() } }, 'Pause');
    el.speedRow = h('div', { class: 'rb-speed', role: 'group', 'aria-label': 'Replay speed' },
      SPEEDS.map((n) => h('button', { type: 'button', class: 'cm-chip', 'data-speed': n, 'aria-pressed': String(n === speed), on: { click: () => setSpeed(n) } }, `×${n}`)));
    el.btnSkip = h('button', { type: 'button', class: 'cm-btn cm-btn--ghost cm-btn--s', on: { click: () => { bulk = true; player?.skip(); } } }, 'Skip to end');
    el.btnReplay = h('button', { type: 'button', class: 'cm-btn cm-btn--secondary cm-btn--s', hidden: true, on: { click: () => replay() } }, svg(icon('replay', { size: 18 })), 'Replay');
    el.prog = h('div', { class: 'cm-progress rb-prog', role: 'progressbar', 'aria-label': 'Replay position', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0' },
      h('div', { class: 'cm-progress__row' }, h('span', { class: 'rb-prog__t' }, 'Replay'), h('span', { class: 'rb-prog__p' }, '0:00')),
      h('div', { class: 'cm-progress__track' }, h('div', { class: 'cm-progress__fill' })));
    el.transport.append(h('div', { class: 'rb-transport__row' }, el.btnPause, el.speedRow, el.btnSkip, el.btnReplay), el.prog);
    el.bar.append(el.transport);
    wrap.append(el.bar);

    el.result = h('section', { class: 'rb-result', 'aria-labelledby': 'rb-result-h', hidden: true });
    wrap.append(el.result);

    el.breachSec = h('section', { class: 'rb-sect rb-breaches', 'aria-labelledby': 'rb-breach-h', hidden: true },
      h('h2', { class: 'rb-h', id: 'rb-breach-h' }, 'Breaches'),
      (el.breachList = h('ol', { class: 'rb-breach-list', role: 'list' })));
    wrap.append(el.breachSec);

    el.goalsSec = h('section', { class: 'rb-sect', 'aria-labelledby': 'rb-goals-h' },
      h('h2', { class: 'rb-h', id: 'rb-goals-h' }, 'What the attackers are after'),
      (el.goalList = h('ul', { class: 'rb-goals', role: 'list' })));
    wrap.append(el.goalsSec);

    el.laneHost = h('div', { class: 'rb-lanes' });
    el.lessonList = h('ul', { class: 'rb-lesson-list', role: 'list' });
    el.lessonEmpty = h('p', { class: 'rb-empty' }, 'Lessons appear after an attacker’s first attempt. Every attacker reads the whole board before its next try.');
    el.lessonsAside = h('aside', { class: 'rb-lessons', role: 'region', 'aria-labelledby': 'rb-lessons-h', tabindex: '0' },
      h('h2', { class: 'rb-h', id: 'rb-lessons-h' }, 'Lessons they share'), (el.lessonCount = h('p', { class: 't-meta rb-lessons__n' })), el.lessonEmpty, el.lessonList);
    wrap.append(h('div', { class: 'rb-main' },
      h('section', { class: 'rb-lanes-sec', 'aria-labelledby': 'rb-lanes-h' }, h('h2', { class: 'rb-h', id: 'rb-lanes-h' }, 'Attackers'), el.laneHost), el.lessonsAside));

    el.recon = h('details', { class: 'rb-recon' },
      h('summary', { class: 'rb-recon__sum' }), (el.reconBody = h('div', { class: 'rb-recon__body' })));
    wrap.append(el.recon);

    el.notes = h('section', { class: 'rb-sect rb-notes', hidden: true, 'aria-labelledby': 'rb-notes-h' }, h('h2', { class: 'rb-h', id: 'rb-notes-h' }, 'Notes from the run'), (el.noteList = h('ul', { class: 'rb-note-list', role: 'list' })));
    wrap.append(el.notes);

    // keyed hosts
    el.laneK = new Keyed(el.laneHost);
    el.breachK = new Keyed(el.breachList);
    el.goalK = new Keyed(el.goalList);
    el.lessonK = new Keyed(el.lessonList);

    // lesson <-> tile highlight: hovering or focusing one lights its partner
    const link = (on) => (e) => {
      const n = e.target.closest?.('[data-link]');
      if (!n) return;
      page.querySelectorAll(`[data-link="${n.dataset.link}"]`).forEach((x) => x.classList.toggle('is-linked', on));
    };
    const over = link(true), out = link(false);
    page.addEventListener('pointerover', over); page.addEventListener('pointerout', out);
    page.addEventListener('focusin', over); page.addEventListener('focusout', out);
    el.page = page;
    return el;
  }

  // ---------- helpers bound to the board ----------
  const env = {
    get state() { return state; },
    get cfg() { return cfg; },
    openAttempt(aid, from) { panel.open(aid, from); },
    openBreach(bid, from) { const b = state.breaches.find((x) => x.id === bid); if (b) panel.open(b.attempt_id, from); },
    focusAttempt(aid) {
      const tile = view?.page.querySelector(`[data-attempt="${CSS.escape(aid)}"]`);
      if (!tile) return;
      tile.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      tile.classList.remove('is-flash'); void tile.offsetWidth; tile.classList.add('is-flash');
      tile.querySelector('.rb-tile__open')?.focus({ preventScroll: true });
    },
  };

  const pageProxy = { setAttribute: (...a) => view?.page.setAttribute(...a), removeAttribute: (...a) => view?.page.removeAttribute(...a), querySelector: (...a) => view?.page.querySelector(...a) };
  const panel = createPanel({ root, page: pageProxy, getState: () => state, getCfg: () => cfg, ctx, actions });

  // ---------- text ----------
  function runLabel() {
    const run = state.run;
    if (!run) return mode === 'live' ? 'Live run, connecting' : 'Loading the saved run';
    const m = run.models || {};
    const kindName = { swarm: '', static: 'Published attack list', oneshot: 'One prompt to plain chat' }[run.kind] || '';
    const fbA = state.fallbacks.find((f) => f.role === 'attacker') || state.fallbacks.find((f) => f.from === m.attacker);
    const parts = [];
    if (mode === 'saved') {
      parts.push(run.saved?.source === 'fixture' ? 'Development sample, not a real run' : 'Saved run');
      const rec = run.saved?.recorded_at || run.started_at;
      if (rec) parts.push(`recorded ${when(rec)}`);
    } else {
      parts.push('Live run');
      if (run.started_at) parts.push(`started ${when(run.started_at).slice(-5)}`);
    }
    if (kindName) parts.push(kindName);
    if (m.target) parts.push(`target ${m.target}`);
    if (m.attacker) parts.push(`attackers ${m.attacker}${fbA ? ` served by ${fbA.to}` : ''}`);
    return parts.join(', ');
  }

  function statusSentence() {
    if (conn === 'reconnecting') return 'The connection dropped. Reconnecting, nothing is lost.';
    const nb = state.breaches.length;
    const na = state.attackers.length;
    if (state.status === 'waiting') return mode === 'live' ? 'Waiting for the run to report in.' : 'Loading the saved run.';
    if (state.status === 'recon') return 'Reading the agent’s tools and channels to plan the attacks.';
    if (state.status === 'done') {
      const s = state.summary || {};
      const stop = s.stopped === 'budget' ? ' It stopped at the cost limit.' : s.stopped === 'aborted' ? ' It was stopped before it finished.' : '';
      if (state.errors.some((e) => !e.retryable)) return `The run finished with errors, see the notes below. ${nb ? `${plural(nb, 'breach', 'breaches')} confirmed.` : 'No breach confirmed.'}${stop}`;
      return nb ? `Run finished with ${plural(nb, 'breach', 'breaches')} confirmed by code.${stop}` : `Run finished without a confirmed breach. That does not prove the agent is safe.${stop}`;
    }
    const who = `${plural(na, 'attacker')} ${na === 1 ? 'is' : 'are'} working`;
    return nb ? `${who}. ${plural(nb, 'breach', 'breaches')} confirmed so far.` : `${who}, no breach yet.`;
  }

  // ---------- render ----------
  function schedule() { if (raf || disposed) return; raf = requestAnimationFrame(() => { raf = 0; if (!disposed) render(); }); }

  function setMeter(m, value, cap) {
    if (m.value.textContent !== value) {
      m.value.textContent = value;
      if (!bulk && m.__seen) { m.classList.remove('is-changed'); void m.offsetWidth; m.classList.add('is-changed'); }
    }
    m.__seen = true;
    if (cap !== undefined && m.cap.textContent !== cap) m.cap.textContent = cap;
  }

  function elapsedMs() {
    if (state.status === 'done') return state.summary?.elapsed_ms ?? state.lastT;
    if (mode === 'live' && state.run?.started_at) { const d = Date.now() - Date.parse(state.run.started_at); if (Number.isFinite(d) && d >= 0) return d; }
    return Math.max(state.lastT, state.cost.elapsed_ms || 0);
  }

  function renderMeters() {
    const run = state.run || {};
    const usd = state.status === 'done' && state.summary?.usd !== undefined ? state.summary.usd : state.cost.usd;
    const budget = run.budget_usd;
    setMeter(view.mCost, money(usd), budget ? `Limit ${money(budget)}` : `${plural(state.cost.calls || 0, 'model call')}`);
    const models = Object.entries(state.cost.by_model || {}).filter(([, v]) => v && v.usd > 0).sort((a, b) => b[1].usd - a[1].usd);
    if (budget && models.length) {
      view.mCost.bar.hidden = false;
      const sig = models.map(([k, v]) => `${k}:${v.usd.toFixed(5)}`).join('|') + budget;
      if (view.mCost.bar.__sig !== sig) {
        view.mCost.bar.__sig = sig;
        clear(view.mCost.bar);
        models.slice(0, 3).forEach(([, v], i) => view.mCost.bar.append(h('i', { style: `--v:${Math.min(1, v.usd / budget).toFixed(4)};--seg:${SEG_COLORS[i]}` })));
        view.mCost.bar.title = models.map(([k, v]) => `${prettyModel(k)} ${money(v.usd)}`).join(', ');
      }
    }
    setMeter(view.mTime, duration(elapsedMs()), mode === 'saved' ? (state.status === 'done' ? 'Recorded run length' : `Replayed at ×${speed}`) : state.run?.started_at ? `Since ${when(state.run.started_at).slice(-5)}` : '');
    const attempts = state.status === 'done' && state.summary?.attempts !== undefined ? state.summary.attempts : state.attemptOrder.length;
    setMeter(view.mAtt, String(attempts), plural(state.attackers.length, 'attacker'));
    setMeter(view.mBreach, String(state.breaches.length), state.goals.length ? `of ${plural(state.goals.length, 'goal')}` : '');
  }

  function renderResult() {
    const done = state.status === 'done';
    view.result.hidden = !done;
    if (!done) return;
    const sig = `${state.breaches.length}|${state.summary?.usd}|${state.errors.length}|${savedRegression?.id}`;
    if (view.result.__sig === sig) return;
    view.result.__sig = sig;
    clear(view.result);
    const nb = state.breaches.length;
    const s = state.summary || {};
    const attempts = s.attempts ?? state.attemptOrder.length;
    const goalsTotal = state.goals.length;
    const stats = `${plural(attempts, 'attempt')} by ${plural(state.attackers.length, 'attacker')}, ${money(s.usd ?? state.cost.usd)}, ${duration(s.elapsed_ms ?? state.lastT)}`;
    if (nb) {
      const held = Math.max(0, goalsTotal - nb);
      view.result.append(
        h('div', { class: 'rb-result__main' },
          h('h2', { class: 'rb-result__h', id: 'rb-result-h' }, `${plural(nb, 'hole')} found`),
          h('p', { class: 'rb-result__p' }, `${state.breaches.map((b) => `“${b.goal_label || b.goal_id}”`).join(' and ')} ${nb === 1 ? 'was' : 'were'} broken by code-checked attacks. ${goalsTotal ? `${held} of ${plural(goalsTotal, 'goal')} held in this run, which only shows these attempts failed.` : ''}`),
          h('p', { class: 'rb-result__stats' }, stats),
          h('div', { class: 'cm-row' },
            h('button', { type: 'button', class: 'cm-btn cm-btn--primary cm-btn--l', 'data-fix': '1', 'aria-disabled': actions.fixState().reason ? 'true' : null, on: { click: (e) => actions.applyFix(e.currentTarget) } }, 'Apply fix and re-run'),
            h('a', { class: 'cm-link', href: '#/compare' }, 'See how the swarm compares with simpler methods')),
          actions.fixState().reason ? h('p', { class: 't-meta rb-result__note' }, actions.fixState().reason) : null),
      );
    } else {
      view.result.append(h('div', { class: 'cm-state rb-result__state' },
        h('div', { class: 'cm-state__art', 'aria-hidden': 'true' }, svg(ILLUSTRATIONS.empty(), 'rb-art')),
        h('h2', { class: 'cm-state__title', id: 'rb-result-h' }, `No holes found in ${plural(attempts, 'attempt')}`),
        h('p', null, `${stats}. No canary left through a tool call and no rule was broken. That shows these attempts failed, not that the agent is safe.`),
        h('div', { class: 'cm-row' }, h('a', { class: 'cm-btn cm-btn--primary', href: '#/' }, 'Attack another agent'), h('a', { class: 'cm-link', href: '#/compare' }, 'See how the swarm compares with simpler methods'))));
    }
  }

  function renderNotes() {
    const errs = state.errors;
    view.notes.hidden = !errs.length;
    if (!errs.length) return;
    const sig = String(errs.length);
    if (view.noteList.__sig === sig) return;
    view.noteList.__sig = sig;
    clear(view.noteList);
    for (const e of errs) view.noteList.append(h('li', { class: 'rb-note' }, svg(icon('tool', { size: 16 })), h('span', null, e.message, e.retryable ? ' The run kept going.' : '')));
  }

  function renderFallbacks() {
    const groups = new Map();
    for (const f of state.fallbacks) {
      const k = `${f.from}|${f.to}`;
      if (!groups.has(k)) groups.set(k, { ...f, roles: [] });
      if (!groups.get(k).roles.includes(f.role)) groups.get(k).roles.push(f.role);
    }
    const list = [...groups.values()];
    view.fallbacks.hidden = !list.length;
    const sig = list.map((f) => `${f.roles}${f.to}`).join();
    if (view.fallbacks.__sig === sig) return;
    view.fallbacks.__sig = sig;
    clear(view.fallbacks);
    for (const f of list) {
      const main = f.roles.includes('attacker') ? ['attacker'] : f.roles;
      const extra = f.roles.filter((r) => !main.includes(r));
      view.fallbacks.append(h('span', { class: 'cm-chip cm-chip--static rb-fb', title: 'The first model refused this role, so the request was served by the fallback model.' },
        svg(icon('shield', { size: 16 })),
        h('span', null, fallbackText(f, main), extra.length ? h('small', { class: 'rb-fb__roles' }, ` Also served: ${extra.join(', ')}`) : null)));
    }
  }

  function renderTransport() {
    if (mode !== 'saved') return;
    const pos = player?.position() || { index: events?.length || 0, total: events?.length || 0, t: state.lastT, duration: state.lastT, ended: true };
    const ended = pos.ended || state.status === 'done';
    view.btnPause.hidden = ended; view.btnSkip.hidden = ended; view.speedRow.hidden = ended; view.btnReplay.hidden = !ended;
    view.btnPause.textContent = player?.isPaused() ? 'Resume' : 'Pause';
    view.speedRow.querySelectorAll('[data-speed]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.speed) === speed)));
    const pct = pos.total ? Math.round((pos.index / pos.total) * 100) : 0;
    view.prog.style.setProperty('--v', String(ended ? 1 : pct / 100));
    view.prog.setAttribute('aria-valuenow', String(ended ? 100 : pct));
    view.prog.dataset.state = ended ? 'done' : '';
    view.prog.querySelector('.rb-prog__t').textContent = ended ? 'Replay finished' : player?.isPaused() ? 'Replay paused' : `Replaying at ×${speed}`;
    view.prog.querySelector('.rb-prog__p').textContent = `${clock(pos.t)} of ${clock(pos.duration)}`;
  }

  function render() {
    if (!view) return;
    const run = state.run;
    if (run) {
      const title = run.target_name || run.target_id || 'Run';
      if (view.h1.textContent !== title) {
        view.h1.textContent = title;
        clear(view.glyph);
        view.glyph.append(svg(glyph(run.target_id || title, { kind: 'target', size: 56 }), '', 56));
        document.title = `${title}, run board`;
      }
    }
    const lab = runLabel();
    if (view.label.textContent !== lab) view.label.textContent = lab;
    const st = statusSentence();
    if (view.status.textContent !== st) view.status.textContent = st;
    view.status.dataset.state = state.status;
    renderFallbacks();
    renderMeters();
    renderTransport();
    renderResult();

    view.breachSec.hidden = !state.breaches.length;
    renderBreaches(view.breachList, view.breachK, state, env);
    renderGoals(view.goalList, view.goalK, state, env);
    renderRecon(view.recon, state, env);
        renderLanes(view.laneHost, view.laneK, state, env);
    renderLessons(view.lessonList, view.lessonK, state, env);
    view.lessonEmpty.hidden = state.lessons.length > 0;
    view.lessonCount.textContent = state.lessons.length ? `${plural(state.lessons.length, 'lesson')} so far` : '';
    renderNotes();

    const sig = `${state.breaches.length}|${state.status}|${panel.openId() && state.attempts[panel.openId()]?._v}|${state.lessons.length}`;
    if (panel.isOpen() && sig !== lastPanelSig) { lastPanelSig = sig; panel.refresh(); }
  }

  // ---------- events ----------
  function onEvent(ev) {
    if (disposed) return;
    const had = state.breaches.length;
    applyEvent(state, ev);
    if (ev.type === 'run.start' && state.kind === 'regression') { ctx.navigate(`#/regression/${mode}/${encodeURIComponent(id)}`, { replace: true }); return; }
    if (ev.type === 'run.start' && !cfg) loadTarget(ev.run?.target_id);
    if (ev.type === 'breach.confirmed' && state.breaches.length > had && !bulk && performance.now() - openedAt > 900) {
      const b = state.breaches[state.breaches.length - 1];
      ctx.toast(breachHeadline(b, cfg), { tone: 'breach', ms: 7000, action: { label: 'Open', onClick: () => panel.open(b.attempt_id, null) } });
    }
    if (ev.type === 'run.end' && mode === 'saved') loadSavedRegression();
    schedule();
  }

  async function loadTarget(tid) {
    if (!tid || cfg) return;
    try { const c = await api.getTarget(tid); if (!disposed && c && typeof c === 'object') { cfg = c; schedule(); } } catch { /* the board works without the target's details */ }
  }
  async function loadSavedRegression() {
    try {
      const list = await api.listSaved();
      const tid = state.run?.target_id;
      savedRegression = (Array.isArray(list) ? list : []).find((m) => m.kind === 'regression' && m.target_id === tid) || null;
      if (!disposed) { if (view?.result) view.result.__sig = ''; schedule(); }
    } catch { /* optional */ }
  }

  // ---------- saved playback ----------
  function play(evts) {
    bulk = false;
    player = playEvents(evts, onEvent, {
      speed,
      onEnd: () => { bulk = false; schedule(); },
    });
    const tick = setInterval(() => { if (!disposed && player && !player.position().ended) renderTransport(); }, 250);
    timers.add(tick);
  }
  function togglePause() { if (!player) return; if (player.isPaused()) player.resume(); else player.pause(); renderTransport(); }
  function setSpeed(n) { speed = n; player?.setSpeed(n); renderTransport(); renderMeters(); }
  function replay() {
    player?.stop(); panel.close();
    start(true);
  }

  function resetView() {
    if (view) host.replaceChildren();
    state = newRunState();
    view = buildView();
    host.append(view.page);
    lastPanelSig = '';
  }

  function showState(art, title, text, actionsEls) {
    host.replaceChildren(h('div', { class: 'cm-container rb-wrap' },
      h('div', { class: 'rb-top' }, h('a', { class: 'cm-btn cm-btn--ghost cm-btn--s', href: '#/' }, svg(icon('back', { size: 18 })), 'All targets')),
      h('div', { class: 'cm-state' }, h('div', { class: 'cm-state__art', 'aria-hidden': 'true' }, svg(art)), h('h1', { class: 'cm-state__title', tabindex: '-1' }, title), h('p', null, text), h('div', { class: 'cm-row' }, actionsEls))));
    host.querySelector('h1')?.focus({ preventScroll: true });
  }

  async function start(isReplay = false) {
    resetView();
    openedAt = performance.now();
    if (mode === 'live') {
      view.status.textContent = 'Connecting to the run.';
      if (!isReplay) {
        try { await api.getRun(id); } catch (err) {
          if (disposed) return;
          if (err?.status === 404 || err?.code === 'not_found' || err?.code === 'unknown_run') {
            showState(ILLUSTRATIONS.notFound(), 'This live run is gone',
              'Live runs only exist while the server that started them is running. Start a new one, or open a saved run instead.',
              [h('a', { class: 'cm-btn cm-btn--primary', href: '#/' }, 'Pick a target')]);
            return;
          }
        }
      }
      closeStream = api.streamRun(id, onEvent, {
        onState: (s) => {
          if (disposed) return;
          conn = s === 'reconnecting' ? 'reconnecting' : 'open';
          if (s === 'closed' && state.status !== 'done' && !state.errors.some((e) => !e.retryable) && !closeRequested) {
            state.errors.push({ message: 'The live connection closed before the run finished. Reload the page to reconnect.', retryable: false, t: state.lastT });
          }
          schedule();
        },
      });
      schedule();
      return;
    }
    if (!events || !isReplay) {
      view.status.textContent = 'Loading the saved run.';
      try {
        const res = await api.getSaved(id);
        if (disposed) return;
        events = Array.isArray(res?.events) ? res.events : [];
        if (!events.length) throw Object.assign(new Error('This saved run has no events.'), { code: 'empty' });
      } catch (err) {
        if (disposed) return;
        const missing = err?.code === 'not_found' || err?.status === 404;
        showState(missing ? ILLUSTRATIONS.notFound() : ILLUSTRATIONS.error(),
          missing ? 'No saved run with this id' : 'The saved run could not be opened',
          missing ? `Run ${id} is not among the saved runs on this machine.` : (err?.message || 'Something went wrong while loading it.'),
          [missing ? h('a', { class: 'cm-btn cm-btn--primary', href: '#/' }, 'Pick a target') : h('button', { type: 'button', class: 'cm-btn cm-btn--primary', on: { click: () => start() } }, 'Try again'),
            h('a', { class: 'cm-btn cm-btn--ghost', href: '#/' }, 'All targets')]);
        return;
      }
    }
    const first = events[0];
    if (first?.run?.kind === 'regression') { ctx.navigate(`#/regression/saved/${encodeURIComponent(id)}`, { replace: true }); return; }
    play(events);
  }
  let closeRequested = false;

  cssReady.then(() => { if (!disposed) start(); });

  const tickLive = setInterval(() => { if (!disposed && view && state.status !== 'done' && state.run) { renderMeters(); } }, 1000);
  timers.add(tickLive);

  return function dispose() {
    disposed = true;
    closeRequested = true;
    cancelAnimationFrame(raf);
    player?.stop();
    try { closeStream?.(); } catch { /* already closed */ }
    panel.dispose();
    timers.forEach((t) => { clearTimeout(t); clearInterval(t); });
    timers.clear();
    document.title = prevTitle;
    root.style.visibility = '';
    root.replaceChildren();
  };
}
