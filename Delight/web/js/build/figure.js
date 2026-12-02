// The figure check: the paper's crop, the points read off it, each simulation attempt drawn
// over them, and a ruler that shows how far each attempt landed from the printed figure.
import { statusGlyph } from '/js/brand/marks.js';

const plotModule = import('/js/chart/plot.js')
  .then((m) => (typeof m.createPlot === 'function' ? m : Promise.reject(new Error('no createPlot'))))
  .catch(() => import('./proof-plot.js'));

export const THRESHOLDS = { reproduced: 0.06, partial: 0.15 };
const SCALE_MAX = 0.5;

const WORD = { reproduced: 'Reproduced', partial: 'Close', failed: 'Not reproduced' };
export const pct = (v) => (v == null || !Number.isFinite(v) ? null : `${(v * 100).toFixed(v < 0.1 ? 1 : v < 1 ? 1 : 0)}%`);

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Host for all figures of one build: chips to switch, one panel visible. */
export function createFigureHost(root, { getSlug, history }) {
  const empty = root.querySelector('[data-fig-empty]');
  const tabs = document.createElement('div');
  tabs.className = 'fig-tabs';
  tabs.setAttribute('role', 'group');
  tabs.setAttribute('aria-label', 'Figures being checked');
  tabs.hidden = true;
  root.append(tabs);
  const figs = new Map();
  let shown = null;
  let pinned = false;

  function show(id, byPerson) {
    if (byPerson) pinned = true;
    shown = id;
    for (const [k, f] of figs) {
      f.el.hidden = k !== id;
      f.chip.setAttribute('aria-pressed', String(k === id));
    }
  }

  function add(evt, pageRef) {
    if (figs.has(evt.figure)) return figs.get(evt.figure);
    if (empty) empty.hidden = true;
    root.dataset.has = 'true';
    const f = createFigure(evt, { getSlug, pageRef, animate: !history() });
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip fig-chip';
    chip.innerHTML = `<span class="fig-chip__glyph" data-chip-glyph></span><span>${esc(evt.label)}</span>`;
    chip.addEventListener('click', () => show(evt.figure, true));
    f.chip = chip;
    tabs.append(chip);
    root.append(f.el);
    figs.set(evt.figure, f);
    tabs.hidden = figs.size < 2;
    if (!pinned || !shown) show(evt.figure, false);
    return f;
  }

  return {
    digitized(evt, pageRef) { add(evt, pageRef); },
    attempt(evt, buildInfo) {
      const f = figs.get(evt.figure);
      if (!f) return;
      f.attempt(evt, buildInfo, !history());
      if (!pinned) show(evt.figure, false);
    },
    verdict(evt) {
      const f = figs.get(evt.figure);
      if (!f) return;
      f.verdict(evt);
      f.chip.querySelector('[data-chip-glyph]').innerHTML = statusGlyph(evt.status);
      f.chip.dataset.status = evt.status;
    },
    retryImages() { for (const f of figs.values()) f.retryImage(); },
    summary() { return [...figs.values()].map((f) => f.summary()); },
    destroy() { for (const f of figs.values()) f.destroy(); },
  };
}

function createFigure(evt, { getSlug, pageRef, animate }) {
  const el = document.createElement('article');
  el.className = 'fig';
  el.dataset.fig = evt.figure;
  const labels = new Map(evt.series.map((s) => [s.key, s.label || s.key]));
  const nPts = evt.series.reduce((a, s) => a + (s.points?.length ?? 0), 0);
  const titleId = `fig-${evt.figure}-t`;
  el.setAttribute('aria-labelledby', titleId);
  el.innerHTML = `
    <header class="fig__head">
      <h3 class="fig__label" id="${titleId}">${esc(evt.label)}</h3>
      ${pageRef ? `<span class="ref">p. ${esc(pageRef)}</span>` : ''}
    </header>
    <div class="figpair fig__pair">
      <figure class="figpane figpane--paper">
        <figcaption class="figpane__label"><span>As printed</span><span class="t-faint">crop from the PDF</span></figcaption>
        <div class="figpane__frame" data-scan>
          <div class="fig__scan-wait" data-scan-wait>
            <span class="bv-ink" aria-hidden="true"><i></i><i></i><i></i></span>
            <span>Loading the crop</span>
          </div>
        </div>
      </figure>
      <figure class="figpane figpane--live">
        <figcaption class="figpane__label"><span>Rebuild</span><span class="t-faint num" data-live-cap>${nPts} points read off the figure</span></figcaption>
        <div class="figpane__frame fig__plot" data-plot></div>
      </figure>
    </div>
    <div class="fig__check" data-check hidden>
      <div class="ruler" data-ruler role="img" aria-label="Error of each attempt">
        <div class="ruler__track">
          <span class="ruler__zone" data-z="reproduced" style="--a:0;--b:${THRESHOLDS.reproduced / SCALE_MAX}"><span>Match</span></span>
          <span class="ruler__zone" data-z="partial" style="--a:${THRESHOLDS.reproduced / SCALE_MAX};--b:${THRESHOLDS.partial / SCALE_MAX}"><span>Close</span></span>
          <span class="ruler__zone" data-z="failed" style="--a:${THRESHOLDS.partial / SCALE_MAX};--b:1"><span>Off</span></span>
        </div>
        <div class="ruler__ticks num" aria-hidden="true">
          <span style="--x:0">0%</span><span style="--x:${THRESHOLDS.reproduced / SCALE_MAX}">6%</span><span style="--x:${THRESHOLDS.partial / SCALE_MAX}">15%</span><span style="--x:1">50%</span>
        </div>
        <div class="ruler__marks" data-marks></div>
      </div>
      <ol class="attempts" role="list" data-attempts></ol>
      <div class="errs" data-errs></div>
    </div>
    <p class="fig__verdict" data-verdict hidden></p>`;

  const $ = (s) => el.querySelector(s);
  const scan = $('[data-scan]');
  const plotHost = $('[data-plot]');
  const attemptsEl = $('[data-attempts]');
  const marks = $('[data-marks]');
  const errs = $('[data-errs]');
  const liveCap = $('[data-live-cap]');
  const attempts = [];
  let selected = null;
  let plot = null;
  let dead = false;
  let verdict = null;
  const queue = [];
  const withPlot = (fn) => (plot ? fn(plot) : queue.push(fn));

  let plotMod = null;
  let sources = null; // which series are model curves, known from the first live result
  function makePlot() {
    plot?.destroy?.();
    const spec = evt.series.map((s) => ({ key: s.key, label: s.label || s.key, source: s.source || (sources && !sources.has(s.key) ? 'data' : 'model') }));
    plot = plotMod.createPlot(plotHost, { axes: evt.axes, series: spec, compact: false });
    plot.setDigitized(Object.fromEntries(evt.series.map((s) => [s.key, s.points])));
    const ghostLabel = plotHost.querySelector('[data-role="ghost"]');
    if (ghostLabel?.lastChild?.nodeType === 3) ghostLabel.lastChild.textContent = 'Previous attempt';
  }
  plotModule.then((mod) => {
    if (dead) return;
    plotMod = mod;
    makePlot();
    if (animate) pulse('is-landing', 900);
    for (const fn of queue.splice(0)) fn(plot);
  }).catch(() => { liveCap.textContent = 'The plot could not be drawn'; });

  let pulseTimer = 0;
  function pulse(cls, ms) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    plotHost.classList.remove(cls);
    void plotHost.offsetWidth;
    plotHost.classList.add(cls);
    clearTimeout(pulseTimer);
    pulseTimer = setTimeout(() => plotHost.classList.remove(cls), ms);
  }

  // series focus from the plot's legend and the error table
  const hl = (key) => withPlot((p) => p.highlight?.(key));
  const onOver = (e) => { const b = e.target.closest?.('[data-key]'); hl(b ? b.dataset.key : null); };
  el.addEventListener('pointerover', onOver);
  el.addEventListener('pointerleave', () => hl(null));

  // the crop: served once the files exist; a running build may only have it at the end
  let img = null;
  function loadImage() {
    const slug = getSlug();
    if (!slug || !evt.image) return;
    const next = new Image();
    next.alt = `${evt.label} as printed in the paper`;
    next.decoding = 'async';
    next.onload = () => {
      if (dead) return;
      scan.replaceChildren(next);
      img = next;
      if (animate) next.classList.add('is-arriving');
    };
    next.onerror = () => {
      if (dead || img) return;
      const w = $('[data-scan-wait]');
      if (w) w.innerHTML = `<span>The crop of ${esc(evt.label)} is shown when the build finishes</span>`;
    };
    next.src = `/files/${encodeURIComponent(slug)}/${encodeURIComponent(evt.image)}`;
  }
  loadImage();

  function placeMark(a, prevX) {
    const v = a.worstNrmse;
    const x = v == null ? 1 : Math.min(v, SCALE_MAX) / SCALE_MAX;
    const m = document.createElement('span');
    m.className = 'ruler__mark num';
    m.dataset.status = a.status;
    m.textContent = String(a.n);
    m.title = `Attempt ${a.n}: ${v == null ? 'did not run' : `${pct(v)} off`}`;
    m.style.setProperty('--x', String(prevX ?? x));
    marks.append(m);
    if (prevX != null && animate) requestAnimationFrame(() => requestAnimationFrame(() => m.style.setProperty('--x', String(x))));
    else m.style.setProperty('--x', String(x));
    if (v != null && v > SCALE_MAX) m.dataset.over = 'true';
    return x;
  }

  function renderErrs(a) {
    const rows = Object.entries(a.nrmse || {}).sort((p, q) => q[1] - p[1]);
    if (!rows.length) {
      errs.innerHTML = `<p class="errs__note">${esc(firstLine(a.note) || 'The code did not produce a curve to compare.')}</p>`;
      return;
    }
    errs.innerHTML = `<table class="errs__table"><caption class="vh">Error per curve, attempt ${a.n}</caption><thead><tr><th scope="col">Curve</th><th scope="col">Error</th></tr></thead><tbody>${rows.map(([k, v]) => {
      const st = v < THRESHOLDS.reproduced ? 'reproduced' : v < THRESHOLDS.partial ? 'partial' : 'failed';
      return `<tr data-status="${st}" data-key="${esc(k)}"><th scope="row">${esc(labels.get(k) || k)}</th><td><span class="errs__bar" style="--v:${Math.min(v, SCALE_MAX) / SCALE_MAX}"></span><span class="num">${pct(v)}</span></td></tr>`;
    }).join('')}</tbody></table>`;
  }

  function select(n, { draw = true, byPerson = false } = {}) {
    const a = attempts.find((x) => x.n === n);
    if (!a) return;
    selected = n;
    for (const b of attemptsEl.querySelectorAll('[data-n]')) b.setAttribute('aria-pressed', String(Number(b.dataset.n) === n));
    for (const mk of marks.children) mk.classList.toggle('is-on', mk.textContent === String(n));
    renderErrs(a);
    if (!draw) return;
    const prev = [...attempts].reverse().find((x) => x.n < n && x.live);
    withPlot(() => {
      if (a.live?.series && !sources && !evt.series.every((x) => x.source)) {
        sources = new Set(Object.keys(a.live.series));
        if (evt.series.some((s) => !sources.has(s.key))) makePlot();
      }
      plot.setGhost?.(prev?.live ?? null);
      plot.setLive?.(a.live ?? null, { asPaper: true });
      if (a.live && (byPerson || animate)) pulse('is-drawing', 1000);
    });
    liveCap.textContent = a.live ? `Attempt ${a.n}${prev ? `, attempt ${prev.n} in grey` : ''}` : `Attempt ${a.n} drew no curve`;
  }

  return {
    el,
    chip: null,
    attempt(e, buildInfo, live) {
      const a = { ...e.attempt, live: e.live ?? null, build: buildInfo };
      const prev = attempts[attempts.length - 1];
      attempts.push(a);
      $('[data-check]').hidden = false;
      const prevX = prev ? (prev.worstNrmse == null ? 1 : Math.min(prev.worstNrmse, SCALE_MAX) / SCALE_MAX) : null;
      placeMark(a, live ? prevX : null);
      const li = document.createElement('li');
      const off = pct(a.worstNrmse);
      const by = buildInfo ? `${buildInfo.model}${buildInfo.seconds != null ? `, ${buildInfo.seconds.toFixed(0)} s` : ''}${buildInfo.usd != null ? `, $${buildInfo.usd.toFixed(3)}` : ''}` : '';
      li.innerHTML = `<button type="button" class="attempt" data-n="${a.n}" aria-pressed="false">
        <span class="attempt__n">Attempt ${a.n}</span>
        <span class="pill" data-status="${esc(a.status)}">${statusGlyph(a.status)}<span>${WORD[a.status] || esc(a.status)}${off ? `, ${off} off` : ''}</span></span>
        ${by ? `<span class="attempt__by num">${esc(by)}</span>` : ''}
        ${a.worstNrmse == null && a.note ? `<span class="attempt__why">${esc(firstLine(a.note).slice(0, 220))}</span>` : ''}
      </button>`;
      if (live) li.classList.add('is-new');
      attemptsEl.append(li);
      li.querySelector('button').addEventListener('click', () => select(a.n, { byPerson: true }));
      select(a.n);
    },
    verdict(e) {
      verdict = e;
      const v = $('[data-verdict]');
      v.hidden = false;
      v.innerHTML = `<span class="pill" data-status="${esc(e.status)}">${statusGlyph(e.status)}<span>${e.status === 'reproduced' ? `Matches ${esc(evt.label)}` : e.status === 'partial' ? `Close to ${esc(evt.label)}` : `Could not reproduce ${esc(evt.label)}`}</span></span><span class="fig__note">${esc(e.note || '')}</span>`;
      // the article keeps the best attempt; show that one
      const best = attempts.filter((a) => a.worstNrmse != null).sort((p, q) => p.worstNrmse - q.worstNrmse)[0];
      if (best && best.n !== selected) select(best.n);
    },
    retryImage() { if (!img) loadImage(); },
    summary() {
      return { label: evt.label, status: verdict?.status ?? null, worst: attempts.filter((a) => a.worstNrmse != null).map((a) => a.worstNrmse).sort((p, q) => p - q)[0] ?? null, attempts: attempts.length };
    },
    destroy() { dead = true; clearTimeout(pulseTimer); plot?.destroy?.(); },
  };
}

function firstLine(s) { return String(s ?? '').split('\n').find((l) => l.trim()) ?? ''; }
