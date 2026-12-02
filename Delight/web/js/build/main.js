// Build view: the agents' work streamed as a print proof being marked up, with the figure
// check beside it. Events come from /api/build/<jobId>/events (replayed in full on every
// connect) or, with ?replay=<slug>, from a saved run played back and labelled as such.
import { initTheme } from '/js/brand/theme.js';
import { markSVG, statusGlyph } from '/js/brand/marks.js';
import { errorArt, notFoundArt } from '/js/brand/states.js';
import { createFigureHost, pct } from './figure.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const STAGES = {
  fetch: 'Fetch the paper',
  open: 'Open the PDF',
  read: 'Read the paper',
  digitize: 'Read the figure',
  build: 'Write the simulation',
  verify: 'Check against the figure',
  write: 'Write the article',
};
const ORDER = ['fetch', 'open', 'read', 'digitize', 'build', 'verify', 'write'];
const modelName = (id, stage) => {
  if (stage === 'verify') return 'Plain code, no model';
  if (!id) return 'No model';
  const m = /claude-([a-z]+)-(\d+)-(\d+)/.exec(id);
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}.${m[3]}` : id;
};

const url = new URL(location.href);
const replaySlug = url.searchParams.get('replay');
const jobId = decodeURIComponent(location.pathname.split('/').filter(Boolean)[1] || '');
let lastInput = null;
try { lastInput = JSON.parse(sessionStorage.getItem('thaw:lastBuild') || 'null'); } catch { /* storage blocked */ }

// ---------- page refs ----------
const main = $('[data-bv]');
const proof = $('[data-proof]');
const titleEl = $('[data-title]');
const nowText = $('[data-now-text]');
const nowEl = $('[data-now]');
const timeEl = $('[data-time]');
const costEl = $('[data-cost]');
const modelsEl = $('[data-models]');
const outcome = $('[data-outcome]');
$('[data-mark]').innerHTML = markSVG({ size: 30 });
const destroyTheme = initTheme();

// ---------- state ----------
const st = {
  slug: replaySlug || null,
  firstAt: null, lastAt: null, lastRecv: 0, shown: 0,
  cost: 0, models: new Set(),
  sections: [], pending: new Map(),
  finished: false, historyUntil: 0, replay: Boolean(replaySlug),
  lastBuild: null, pages: new Map(),
};
const isHistory = () => performance.now() < st.historyUntil;
const figures = createFigureHost($('[data-fig]'), { getSlug: () => st.slug, history: isHistory });
const cleanups = [() => figures.destroy(), destroyTheme];

// pending stages, shown faint until they start
function drawPending() {
  for (const s of ORDER) {
    if (s === 'fetch' && !(lastInput?.arxiv) && !st.replay) continue;
    if (s === 'fetch' && st.replay) continue;
    const li = document.createElement('li');
    li.className = 'proof__stage';
    li.dataset.state = 'pending';
    li.innerHTML = `<div class="proof__margin"><span class="proof__name">${STAGES[s]}</span></div>`;
    proof.append(li);
    st.pending.set(s, li);
  }
}

// ---------- time and cost ----------
const fmtTime = (s) => { s = Math.max(0, Math.floor(s)); const m = Math.floor(s / 60); return `${m}:${String(s % 60).padStart(2, '0')}`; };
function tick() {
  if (st.firstAt == null) return;
  let s = (st.lastAt - st.firstAt) / 1000;
  if (!st.finished) s += (performance.now() - st.lastRecv) / 1000;
  st.shown = Math.max(st.shown, s);
  timeEl.textContent = fmtTime(st.shown);
}
const clock = setInterval(() => { if (!document.hidden) tick(); }, 1000);
cleanups.push(() => clearInterval(clock));
function drawCost() {
  costEl.textContent = `$${st.cost.toFixed(st.cost < 1 ? 3 : 2)}`;
  modelsEl.textContent = st.models.size ? [...st.models].join(', ') : 'None yet';
}

// ---------- the proof ----------
function lineHTML(evt) {
  let text = String(evt.text ?? '');
  if (evt.stage === 'verify') text = text.replace(/^Attempt (\d+): (failed|partial|reproduced) — /, (_, n, s) => `Attempt ${n}: ${s === 'failed' ? 'not reproduced' : s === 'partial' ? 'close' : 'reproduced'}, `);
  const t = /^“(.+)” — (.+)$/.exec(text);
  if (t) return `<b>${esc(t[1])}</b><span class="t-quiet">, ${esc(t[2])}</span>`;
  text = text.replace(/ — /g, ': ');
  let html = esc(text);
  html = html.replace(/^(Mechanism|Assumes?):/, '<b>$1</b>:');
  html = html.replace(/^(.{1,90}?) \[p\. ([\d–-]+)\]:/, '<b>$1</b> <span class="ref">p. $2</span>:');
  html = html.replace(/\[p\. ([\d–-]+)\]/g, '<span class="ref">p. $1</span>');
  return html;
}
const GLYPH = {
  found: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3.6" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>',
  equation: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M3 5h10M3 11h10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" opacity=".45"/></svg>',
  skip: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3.6" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M3 13 13 3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
  warn: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.5 14 13H2Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M8 6.5v3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="8" cy="11.2" r=".9" fill="currentColor"/></svg>',
  note: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 12c2-1 3-5 5-5s2 3 5 2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
  assume: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 9c1.6-2.4 3.4-2.4 5 0s3.4 2.4 5 0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
};
const KIND_WORD = { found: 'Found', equation: 'Equation', skip: 'Skipped', warn: 'Caution', note: 'Reading note', assume: 'Assumption', check: 'Passed', fail: 'Failed', done: 'Done' };
function glyphFor(evt) {
  if (evt.kind === 'check' || evt.kind === 'done') return statusGlyph('reproduced');
  if (evt.kind === 'fail') return statusGlyph('failed');
  if (evt.kind === 'warn' && evt.stage === 'verify') return statusGlyph('partial');
  return GLYPH[evt.kind] || GLYPH.found;
}

function currentSection(stage) {
  for (let i = st.sections.length - 1; i >= 0; i--) if (st.sections[i].stage === stage) return st.sections[i];
  return null;
}
function stageStart(evt) {
  const pend = st.pending.get(evt.stage);
  if (pend) { pend.remove(); st.pending.delete(evt.stage); }
  for (const s of st.sections) if (s.state === 'running') s.el.dataset.state = s.state = 'done';
  const li = document.createElement('li');
  li.className = 'proof__stage';
  li.dataset.state = 'running';
  li.dataset.stage = evt.stage;
  const model = modelName(evt.model, evt.stage);
  li.innerHTML = `<div class="proof__margin">
      <span class="proof__name">${esc(STAGES[evt.stage] || evt.stage)}</span>
      <span class="proof__model">${esc(model)}</span>
      <span class="proof__cost num" data-cost-line></span>
    </div>
    <div class="proof__body">
      ${evt.text ? `<p class="proof__task"><span class="bv-ink" aria-hidden="true"><i></i><i></i><i></i></span><span>${esc(evt.text)}</span></p>` : ''}
      <ul class="proof__lines" role="list"></ul>
    </div>`;
  if (!isHistory()) li.classList.add('is-arriving');
  // new sections go above the faint pending ones
  const firstPending = proof.querySelector('[data-state="pending"]');
  proof.insertBefore(li, firstPending);
  const sec = { stage: evt.stage, el: li, at: evt.at, state: 'running', model };
  st.sections.push(sec);
  if (evt.model) st.models.add(modelName(evt.model, evt.stage));
  nowText.textContent = evt.text || STAGES[evt.stage] || '';
  drawCost();
}
function stageDone(evt) {
  const sec = currentSection(evt.stage);
  if (!sec) return;
  sec.state = 'done';
  sec.el.dataset.state = 'done';
  const secs = evt.seconds != null ? Number(evt.seconds) : (evt.at - sec.at) / 1000;
  if (Number.isFinite(evt.usd)) st.cost += evt.usd;
  const parts = [];
  if (Number.isFinite(secs)) parts.push(secs < 1 ? 'under 1 s' : `${secs.toFixed(secs < 10 ? 1 : 0)} s`);
  if (Number.isFinite(evt.usd)) parts.push(`$${evt.usd.toFixed(3)}`);
  $('[data-cost-line]', sec.el).textContent = parts.join(', ');
  if (evt.stage === 'build') st.lastBuild = { model: sec.model, seconds: Number.isFinite(secs) ? secs : null, usd: Number.isFinite(evt.usd) ? evt.usd : null };
  drawCost();
}
function addLine(evt) {
  let sec = currentSection(evt.stage);
  if (!sec) { stageStart({ type: 'stage', stage: evt.stage, at: evt.at }); sec = currentSection(evt.stage); }
  const li = document.createElement('li');
  li.className = 'line';
  li.dataset.kind = evt.kind;
  if (evt.stage === 'verify' && evt.kind === 'warn') li.dataset.kind = 'partial';
  li.innerHTML = `<span class="line__glyph">${glyphFor(evt)}<span class="vh">${KIND_WORD[evt.kind] || ''}: </span></span><span class="line__text">${lineHTML(evt)}</span>`;
  if (!isHistory()) li.classList.add('is-arriving');
  $('.proof__lines', sec.el).append(li);
  // remember the page of each figure the reader found, for the figure header
  const m = /^(.{1,90}?) \[p\. (\d+)\]/.exec(evt.text || '');
  if (evt.stage === 'read' && m) st.pages.set(m[1], m[2]);
  const t = /^“(.+)” — (.+)$/.exec(evt.text || '');
  if (evt.stage === 'read' && t) setTitle(t[1], t[2]);
}
function setTitle(title, byline) {
  titleEl.textContent = title;
  document.title = `Thaw: building ${title}`;
  let by = $('[data-byline]');
  if (!by) { by = document.createElement('p'); by.className = 'bv-byline'; by.dataset.byline = ''; titleEl.after(by); }
  by.textContent = byline;
}

// ---------- outcome ----------
let countdown = 0;
function cancelCountdown() {
  clearInterval(countdown);
  countdown = 0;
  const c = $('[data-countdown]', outcome);
  if (c) c.remove();
  const stay = $('[data-stay]', outcome);
  if (stay) stay.remove();
  removeEventListener('pointerdown', onAny, true);
  removeEventListener('keydown', onAny, true);
}
function onAny(e) { if (!e.target.closest?.('[data-open-article]')) cancelCountdown(); }
cleanups.push(cancelCountdown);

function finish(evt) {
  st.finished = true;
  st.slug = evt.slug || st.slug;
  main.removeAttribute('aria-busy');
  nowEl.dataset.state = 'done';
  for (const s of st.sections) if (s.state === 'running') s.el.dataset.state = s.state = 'done';
  for (const p of st.pending.values()) p.remove();
  st.pending.clear();
  if (Number.isFinite(evt.totalUsd)) st.cost = evt.totalUsd;
  if (evt.totalSeconds != null && st.firstAt != null) st.shown = Number(evt.totalSeconds);
  timeEl.textContent = fmtTime(st.shown);
  drawCost();
  figures.retryImages();
  const sum = figures.summary();
  const good = sum.filter((f) => f.status === 'reproduced').length;
  const tone = !sum.length ? 'failed' : good === sum.length ? 'reproduced' : sum.some((f) => f.status !== 'failed') ? 'partial' : 'failed';
  nowText.textContent = 'The article is written';
  const lines = sum.map((f) => {
    const w = pct(f.worst);
    const what = f.status === 'reproduced' ? `matches within ${w}` : f.status === 'partial' ? `close, off by ${w}` : `not reproduced${w ? `, closest attempt ${w} off` : ''}`;
    return `<li><span class="pill" data-status="${esc(f.status || 'failed')}">${statusGlyph(f.status || 'failed')}<span>${esc(f.label)}</span></span><span>${esc(what)}${f.attempts > 1 ? `, after ${f.attempts} attempts` : ''}</span></li>`;
  }).join('');
  outcome.hidden = false;
  outcome.dataset.tone = tone;
  outcome.innerHTML = `<div class="bv-outcome__text">
      <h2 class="bv-outcome__title">${sum.length ? 'The article is ready' : 'The article is ready, without a live figure'}</h2>
      ${lines ? `<ul class="bv-outcome__figs" role="list">${lines}</ul>` : '<p class="t-quiet">No figure in this paper could be rebuilt as a simulation. The article explains the paper in plain words.</p>'}
    </div>
    <div class="bv-outcome__actions">
      <a class="btn btn--primary" data-open-article href="/a/${encodeURIComponent(st.slug)}">Open the article</a>
      <span class="bv-outcome__count num" data-countdown></span>
      <button class="btn btn--ghost btn--sm" type="button" data-stay>Stay here</button>
    </div>`;
  if (!isHistory() && !matchMedia('(prefers-reduced-motion: reduce)').matches) outcome.classList.add('is-arriving');
  // after a beat, open the article unless the person is looking around here
  if (isHistory()) { cancelCountdown(); return; }
  let left = 10;
  const draw = () => { const c = $('[data-countdown]', outcome); if (c) c.textContent = `Opening in ${left} s`; };
  draw();
  $('[data-stay]', outcome).addEventListener('click', cancelCountdown);
  addEventListener('pointerdown', onAny, true);
  addEventListener('keydown', onAny, true);
  countdown = setInterval(() => {
    if (document.hidden) return;
    left -= 1;
    if (left <= 0) { cancelCountdown(); location.assign(`/a/${encodeURIComponent(st.slug)}`); return; }
    draw();
  }, 1000);
}

function showError(evt) {
  st.finished = true;
  main.removeAttribute('aria-busy');
  nowEl.dataset.state = 'error';
  nowText.textContent = 'The build stopped';
  for (const s of st.sections) if (s.state === 'running') s.el.dataset.state = s.state = 'stopped';
  for (const p of st.pending.values()) p.remove();
  st.pending.clear();
  const canRetry = Boolean(lastInput?.arxiv) && !st.replay;
  outcome.hidden = false;
  outcome.dataset.tone = 'error';
  outcome.innerHTML = `<div class="bv-outcome__art">${errorArt()}</div>
    <div class="bv-outcome__text">
      <h2 class="bv-outcome__title">The build stopped</h2>
      <p>${esc(evt.message || 'Something went wrong while building this paper.')}</p>
      <p class="t-small t-faint">What was found so far stays below.</p>
    </div>
    <div class="bv-outcome__actions">
      ${canRetry ? '<button class="btn btn--primary" type="button" data-retry><span class="btn__label">Try again</span></button>' : ''}
      <a class="btn" href="/">Back to all papers</a>
      <p class="field__error" data-retry-error role="alert"></p>
    </div>`;
  const retry = $('[data-retry]', outcome);
  if (retry) retry.addEventListener('click', async () => {
    if (retry.getAttribute('aria-busy') === 'true') return;
    retry.setAttribute('aria-busy', 'true');
    $('.btn__label', retry).textContent = 'Starting';
    const errEl = $('[data-retry-error]', outcome);
    errEl.textContent = '';
    try {
      const r = await fetch('/api/build', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ arxiv: lastInput.arxiv }) });
      const body = await r.json().catch(() => ({}));
      if (!r.ok || !body.jobId) throw new Error(body?.error?.message || 'The build could not start. Try again in a moment.');
      location.assign(`/build/${body.jobId}`);
    } catch (e) {
      errEl.textContent = e.message;
      retry.removeAttribute('aria-busy');
      $('.btn__label', retry).textContent = 'Try again';
    }
  });
}

function showNotFound(message) {
  st.finished = true;
  main.removeAttribute('aria-busy');
  main.innerHTML = `<div class="state bv-missing">${notFoundArt()}<h1 class="bv-missing__title">This build is not here anymore</h1><p>${esc(message || 'Builds are kept for an hour after they finish. Finished articles stay on the front page.')}</p><a class="btn btn--primary" href="/">Back to all papers</a></div>`;
  document.title = 'Thaw: build not found';
}

// ---------- events ----------
function handle(evt) {
  const now = performance.now();
  if (evt.at != null) {
    if (st.firstAt == null) st.firstAt = evt.at;
    st.lastAt = Math.max(st.lastAt ?? evt.at, evt.at);
  }
  st.lastRecv = now;
  switch (evt.type) {
    case 'stage': evt.state === 'start' ? stageStart(evt) : stageDone(evt); break;
    case 'log': addLine(evt); break;
    case 'digitized': figures.digitized(evt, st.pages.get(evt.label)); break;
    case 'attempt': figures.attempt(evt, st.lastBuild); break;
    case 'figure': figures.verdict(evt); break;
    case 'done': finish(evt); break;
    case 'error': showError(evt); break;
    default: break;
  }
  tick();
}

// live stream: the server sends every past event on each connect, so count what is drawn
let es = null;
let processed = 0;
let retryTimer = 0;
function connect() {
  es = new EventSource(`/api/build/${encodeURIComponent(jobId)}/events`);
  let idx = 0;
  es.onopen = () => { idx = 0; st.historyUntil = performance.now() + 350; };
  es.onmessage = (m) => {
    const i = idx++;
    if (i < processed) return;
    processed++;
    let evt;
    try { evt = JSON.parse(m.data); } catch { return; }
    handle(evt);
    if (evt.type === 'done' || evt.type === 'error') { es.close(); es = null; }
  };
  es.onerror = () => {
    if (st.finished || !es) return;
    if (es.readyState === EventSource.CONNECTING) { nowText.textContent = 'Connection lost, reconnecting'; return; }
    // closed for good: find out whether the job still exists
    es.close(); es = null;
    checkJob().then((ok) => { if (ok && !st.finished) retryTimer = setTimeout(connect, 3000); });
  };
}
async function checkJob() {
  try {
    const r = await fetch(`/api/build/${encodeURIComponent(jobId)}`);
    if (r.status === 404) { showNotFound('Builds are kept for an hour after they finish, and a server restart forgets running ones. Finished articles stay on the front page.'); return false; }
    if (!r.ok) return true;
    const job = await r.json();
    st.slug = job.slug || st.slug;
    return true;
  } catch { return true; }
}
cleanups.push(() => { clearTimeout(retryTimer); if (es) { es.close(); es = null; } });

async function startLive() {
  if (lastInput?.arxiv) titleEl.textContent = `Building an article from arXiv:${lastInput.arxiv}`;
  if (!/^[a-f0-9]{12}$/.test(jobId)) { showNotFound(); return; }
  const ok = await checkJob();
  if (!ok) return;
  drawPending();
  connect();
}

async function startReplay() {
  const note = $('[data-replay]');
  note.hidden = false;
  note.innerHTML = `<span class="bv-replay__tag">Replay of a saved run</span><span>Nothing is being built now. Long waits are shortened; times and costs are the ones the run recorded.</span>`;
  titleEl.textContent = 'Replaying a saved build';
  nowText.textContent = 'Loading the saved run';
  try {
    const { loadReplay, playReplay } = await import('./replay.js');
    const { article, events } = await loadReplay(replaySlug);
    if (article.createdAt) {
      const d = new Date(article.createdAt);
      if (!Number.isNaN(+d)) $('.bv-replay__tag', note).textContent = `Replay of a saved run from ${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`;
    }
    drawPending();
    const stop = playReplay(events, handle);
    cleanups.push(stop);
  } catch (e) {
    showNotFound(e.code === 'not_found' ? 'There is no saved run with this name. The saved examples are on the front page.' : 'The saved run could not be loaded.');
  }
}

(replaySlug ? startReplay() : startLive()).catch(() => showError({ message: 'The build view could not start. Reload the page to try again.' }));

addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
addEventListener('pagehide', () => { for (const c of cleanups.splice(0)) { try { c(); } catch { /* already gone */ } } });
