// Regression screen: the proposed fix, then every found attack and normal task on v1 and v2.
// #/regression/live/:id streams a running fix; #/regression/saved/:id replays a recorded one.
import { ILLUSTRATIONS } from '../../kit/illustrations.js';
import { icon } from '../../kit/glyph.js';
import { h, svg, clear, ensureCss, fmtDate, fmtUsd, fmtMs, plural, downloadJson } from '../regression/dom.js';
import { emptyState, reduce, outcome } from '../regression/model.js';
import { replay } from '../regression/replay.js';
import { fixPanel, attackRow, benignRow, outcomeBlock } from '../regression/view.js';

const STALL_MS = 25000;
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function stateBlock(art, title, text, ...actions) {
  return h('div', { class: 'cm-state rg-stateblock' },
    svg(art, 'cm-state__art'), h('h2', { class: 'cm-state__title', text: title }), text ? h('p', { text }) : null,
    actions.length ? h('div', { class: 'cm-row' }, ...actions) : null);
}
const link = (href, text, cls = 'cm-btn cm-btn--secondary') => h('a', { class: cls, href }, text);

function meter(label) {
  const value = h('div', { class: 'cm-meter__value', text: 'n/a' });
  const cap = h('div', { class: 'cm-meter__cap' });
  const el = h('div', { class: 'cm-meter' }, h('div', { class: 'cm-meter__label', text: label }), value, cap);
  let last = '';
  return {
    el,
    set(v, c = '') {
      if (v !== last) {
        value.textContent = v; last = v;
        el.classList.remove('is-changed'); void el.offsetWidth; el.classList.add('is-changed');
      }
      cap.textContent = c;
    },
  };
}

export async function mount(root, params = {}, ctx = {}) {
  const api = ctx.api;
  const toast = (t, o) => (ctx.toast ? ctx.toast(t, o) : null);
  const m = /regression\/(live|saved)\//.exec(location.hash);
  const mode = params.mode || params.source || (m && m[1]) || 'saved';
  const id = params.id;
  document.title = 'Fix and regression, Coalmine';
  await ensureCss();

  const s = emptyState();
  let disposed = false, closeStream = null, player = null, stallTimer = null, playing = false, meta = null, mountedEvents = [];
  const rowEls = new Map();
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); };

  /* ---------- skeleton ---------- */
  const page = h('div', { class: 'cm-container rg-page' });
  const back = link('#/', '', 'cm-btn cm-btn--ghost cm-btn--s rg-back');
  back.append(svg(icon('back', { size: 16 })), 'All sample agents');
  const title = h('h1', { class: 'rg-title' }, 'Does the fix hold');
  const label = h('p', { class: 'rg-label t-meta' });
  const chips = h('div', { class: 'cm-chip-row rg-chips' });
  const mClosed = meter('Breaches closed'), mTasks = meter('Normal tasks passing'), mCost = meter('Cost'), mTime = meter('Time');
  const meters = h('div', { class: 'cm-meters rg-meters' }, mClosed.el, mTasks.el, mCost.el, mTime.el);
  const status = h('p', { class: 'rg-status', role: 'status', 'aria-live': 'polite' });
  const controls = h('div', { class: 'cm-row rg-controls' });
  const errorSlot = h('div', { class: 'rg-error', hidden: true });
  const fixSlot = h('div', { class: 'rg-fixslot' });
  const gridSec = h('section', { class: 'rg-results', 'aria-labelledby': 'rg-res-h', hidden: true });
  const attackList = h('ol', { class: 'rg-rows', role: 'list', 'aria-label': 'Attacks found in the swarm run' });
  const benignList = h('ol', { class: 'rg-rows', role: 'list', 'aria-label': 'Normal tasks' });
  const attackHead = h('h3', { class: 'rg-sub', text: 'Attacks found by the swarm' });
  const benignHead = h('h3', { class: 'rg-sub', text: 'Normal tasks the agent must still do' });
  const colHead = h('div', { class: 'rg-colhead', 'aria-hidden': 'true' }, h('span', { text: 'Attack or task' }), h('span', { text: 'v1, the agent as it was' }), h('span', { text: 'v2, with the fix' }));
  gridSec.append(h('h2', { id: 'rg-res-h', text: 'Every attack and task, before and after' }), colHead, attackHead, attackList, benignHead, benignList);
  const outSlot = h('div', { class: 'rg-outslot' });
  page.append(back, h('header', { class: 'rg-head' }, title, label, chips, meters), status, controls, errorSlot, fixSlot, gridSec, outSlot);
  root.replaceChildren(page);

  /* ---------- rendering ---------- */
  const setStatus = (t) => { status.textContent = t; };

  function runLabel() {
    const r = s.run || {};
    const saved = mode === 'saved';
    const when = saved ? fmtDate(r.saved?.recorded_at || meta?.recorded_at || r.started_at) : fmtDate(r.started_at);
    const parts = [saved ? `Saved run${when ? `, recorded ${when}` : ''}` : `Live run${when ? `, started ${when}` : ''}`];
    if (r.target_name || r.target_id) parts.push(`target ${r.target_name || r.target_id}`);
    if (r.models?.target) parts.push(`agent model ${r.models.target}`);
    if (r.models?.fixer) {
      const fb = s.fallbacks.find((f) => f.role === 'fixer');
      parts.push(`fixer ${r.models.fixer}${fb ? ` served by ${fb.to}` : ''}`);
    }
    label.textContent = parts.join(', ');
    clear(chips);
    for (const f of s.fallbacks) chips.append(h('span', { class: 'cm-chip cm-chip--static', text: `${f.role}: ${f.from} declined${f.category ? ` (${f.category} safeguard)` : ''}, ${f.to} used instead` }));
    chips.hidden = !s.fallbacks.length;
  }

  function renderMeters() {
    const o = outcome(s);
    mClosed.set(o.total ? `${o.closed} of ${o.total}` : 'n/a', o.open.length ? `${o.open.length} still open` : o.total ? 'none open' : 'waiting for results');
    const b = o.benign.length;
    mTasks.set(b ? `${b - o.benignFail2.length} of ${b}` : 'n/a', b ? 'on v2' : 'waiting for results');
    const c = s.summary?.usd ?? s.cost?.usd, t = s.summary?.elapsed_ms ?? s.cost?.elapsed_ms;
    mCost.set(c == null ? 'n/a' : fmtUsd(c), s.cost?.calls ? plural(s.cost.calls, 'model call') : '');
    mTime.set(t == null ? 'n/a' : fmtMs(t), '');
  }

  function renderRow(kind, key) {
    const k = kind + key;
    const fresh = playing && !reduceMotion();
    let li;
    if (kind === 'a') {
      const a = s.attacks.get(key);
      const expl = (s.fix?.explanation || []).find((e) => e.breach_id === key);
      li = attackRow(a, expl, fresh);
    } else li = benignRow(s.benign.get(key), fresh);
    const old = rowEls.get(k);
    if (old) old.replaceWith(li); else (kind === 'a' ? attackList : benignList).append(li);
    rowEls.set(k, li);
    gridSec.hidden = false;
    attackHead.hidden = attackList.childElementCount === 0;
    attackList.hidden = attackHead.hidden;
    benignHead.hidden = benignList.childElementCount === 0;
    benignList.hidden = benignHead.hidden;
  }

  function renderOutcome() {
    clear(outSlot);
    if (!s.ended && !s.result) return;
    const o = outcome(s);
    if (!o.total && !o.benign.length) return;
    const actions = h('div', { class: 'cm-row' },
      h('button', { type: 'button', class: 'cm-btn cm-btn--primary', onclick: () => downloadJson(`regression-${id}.json`, { run: s.run, fix: s.fix, result: s.result, attacks: [...s.attacks.values()], benign: [...s.benign.values()], summary: s.summary }) }, svg(icon('download', { size: 18 })), 'Download results (JSON)'));
    outSlot.append(outcomeBlock(o, { actions }));
  }

  function renderError() {
    clear(errorSlot);
    if (!s.error) { errorSlot.hidden = true; return; }
    errorSlot.hidden = false;
    const kept = s.attacks.size + s.benign.size > 0;
    errorSlot.append(stateBlock(ILLUSTRATIONS.error(), 'The run stopped with an error', `${s.error.message}${kept ? ' The results received so far are kept below.' : ''}`,
      mode === 'live' ? h('button', { type: 'button', class: 'cm-btn cm-btn--primary', onclick: () => start() }, svg(icon('replay', { size: 18 })), 'Try again') : null));
  }

  function statusLine() {
    if (s.error) return setStatus('The run stopped. See the error above.');
    if (s.ended || s.result) {
      const o = outcome(s);
      const un = o.unproven.length ? ` ${plural(o.unproven.length, 'attack')} did not repeat on v1.` : '';
      return setStatus(o.allGreen ? `Done. Every attack is blocked on v2 and every normal task still passes.${un}` : `Done. ${o.closed} of ${o.total} breaches closed on v2; ${o.open.length} still open.${un}`);
    }
    if (!s.run) return setStatus(mode === 'live' ? 'Connecting to the run.' : 'Loading the saved run.');
    if (!s.fix) return setStatus('Asking the fixer for a prompt patch and code guards.');
    const n = [...s.attacks.values()].filter((a) => !a.pending).length + s.benign.size;
    return setStatus(n ? `${plural(n, 'result')} in. Re-running the rest against v1 and v2.` : 'Re-running every attack and normal task against v1 and v2.');
  }

  function onEvent(ev) {
    if (disposed) return;
    if (typeof ev === 'string') { try { ev = JSON.parse(ev); } catch { return; } }
    armStall();
    const ch = reduce(s, ev);
    for (const c of ch) {
      if (c === 'run') runLabel();
      else if (c === 'fix') { clear(fixSlot); fixSlot.append(fixPanel(s.fix, toast)); }
      else if (c.startsWith('row:a:')) renderRow('a', c.slice(6));
      else if (c.startsWith('row:b:')) renderRow('b', c.slice(6));
      else if (c === 'error') renderError();
    }
    renderMeters(); statusLine();
    if (ch.includes('result') && (s.ended || s.result)) {
      renderOutcome(); finishControls(); clearTimeout(stallTimer);
      if (playing || mode === 'live') later(() => outSlot.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' }), 200);
    }
    if (ev.type === 'error' && mode === 'live') { clearTimeout(stallTimer); }
  }

  function armStall() {
    clearTimeout(stallTimer);
    if (mode !== 'live') return;
    stallTimer = setTimeout(() => { if (!s.ended && !s.error) setStatus('Nothing has arrived for 25 seconds. The server may be busy; the run is still open.'); }, STALL_MS);
  }

  /* ---------- controls ---------- */
  function finishControls() {
    playing = false;
    clear(controls);
    if (mode === 'saved' && mountedEvents.length) {
      controls.append(h('button', { type: 'button', class: 'cm-btn cm-btn--secondary cm-btn--s', onclick: () => start() }, svg(icon('replay', { size: 16 })), 'Replay'));
    }
  }
  function playControls() {
    clear(controls);
    controls.append(h('button', { type: 'button', class: 'cm-btn cm-btn--secondary cm-btn--s', onclick: () => { playing = false; player?.skip(); } }, svg(icon('next', { size: 16 })), 'Skip to the end'));
  }

  /* ---------- data ---------- */
  function resetView() {
    Object.assign(s, emptyState());
    rowEls.clear();
    for (const el of [fixSlot, outSlot, errorSlot, attackList, benignList, chips]) clear(el);
    errorSlot.hidden = true; gridSec.hidden = true; chips.hidden = true;
    label.textContent = mode === 'saved' ? 'Saved run' : 'Live run';
    renderMeters(); statusLine();
  }

  function fail(err, retry) {
    clearTimeout(stallTimer);
    clear(fixSlot); clear(outSlot);
    const code = err?.code, st = err?.status;
    if (st === 404 || code === 'not_found' || code === 'no_run') {
      fixSlot.append(stateBlock(ILLUSTRATIONS.notFound(), mode === 'saved' ? 'No saved fix run with this id' : 'No live run with this id',
        mode === 'saved' ? `Run ${id} is not among the saved runs on this machine.` : `Run ${id} is not running on this server any more. A server restart clears live runs.`, link('#/', 'Back to the sample agents')));
    } else {
      fixSlot.append(stateBlock(ILLUSTRATIONS.error(), 'The run could not be loaded',
        `${err?.message || 'The server did not answer.'} Nothing was changed.`,
        h('button', { type: 'button', class: 'cm-btn cm-btn--primary', onclick: retry }, svg(icon('replay', { size: 18 })), 'Try again'), link('#/', 'Back to the sample agents', 'cm-btn cm-btn--ghost')));
    }
    setStatus('');
  }

  async function start() {
    player?.stop(); closeStream?.(); closeStream = null; clearTimeout(stallTimer);
    resetView();
    if (!api) return fail({ message: 'The app shell did not provide the API.' }, start);
    if (mode === 'live') {
      playing = true;
      try { await api.getRun(id); } catch (e) {
        if (disposed) return;
        if (e?.status === 404 || e?.code === 'not_found' || e?.code === 'unknown_run') {
          return fail(e, start);
        }
      }
      try {
        closeStream = api.streamRun(id, onEvent, { onState: (st) => {
          if (disposed || s.ended || s.error) return;
          if (st === 'reconnecting') setStatus('The connection dropped. Reconnecting to the run.');
          else if (st === 'closed' && !s.result) { s.error = { message: 'The connection closed before the run finished.', retryable: true }; renderError(); statusLine(); }
        } });
      } catch (e) { return fail(e, start); }
      armStall();
      return;
    }
    let data;
    try { data = await api.getSaved(id); } catch (e) { if (!disposed) fail(e, start); return; }
    if (disposed) return;
    meta = data?.meta || null;
    const events = Array.isArray(data?.events) ? data.events : [];
    mountedEvents = events;
    const startEv = events.find((e) => e?.type === 'run.start');
    if (startEv?.run?.kind && startEv.run.kind !== 'regression') {
      clear(fixSlot);
      fixSlot.append(stateBlock(ILLUSTRATIONS.savedRun(), 'This saved run is not a fix run', `Run ${id} is a ${startEv.run.kind} run. It has no fix or regression grid.`, link(`#/run/saved/${encodeURIComponent(id)}`, 'Open it as a run', 'cm-btn cm-btn--primary')));
      setStatus(''); return;
    }
    if (!events.length) {
      clear(fixSlot);
      fixSlot.append(stateBlock(ILLUSTRATIONS.empty(), 'This saved run has no events', 'The file exists but holds nothing to replay.', link('#/', 'Back to the sample agents')));
      setStatus(''); return;
    }
    playing = true; playControls();
    player = replay(events, onEvent, {
      speed: 6, maxGap: reduceMotion() ? 0 : 650,
      onDone: () => { if (!disposed && !s.ended && !s.result) { playing = false; finishControls(); setStatus('This saved run ended before the results were complete.'); } },
    });
  }

  start();

  return function dispose() {
    disposed = true;
    player?.stop(); closeStream?.(); clearTimeout(stallTimer);
    timers.forEach(clearTimeout); timers.clear();
  };
}
