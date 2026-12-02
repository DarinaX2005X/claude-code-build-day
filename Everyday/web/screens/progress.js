// Progress: the real stages of the pipeline from GET /api/jobs/:id, the proof field running,
// and a clear way out when something stops. Reached from /tool/new after a file was chosen.
import { mountProofField } from '/kit/proof-field.js';
import { ill } from '/kit/illustrations.js';
import { uploadSheet, pollJob, takeUpload } from '/api.js';

const ICON = (id) => `<svg class="icon" aria-hidden="true"><use href="/assets/icons.svg#${id}"/></svg>`;
function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }

const STAGES = [
  { label: 'Reading the spreadsheet', keys: ['queued', 'parse', 'graph'] },
  { label: 'Finding the inputs, results and steps', keys: ['understand'] },
  { label: 'Writing the program', keys: ['prepare', 'translate'] },
  { label: 'Checking on 10,000 inputs', keys: ['prove', 'repair'] },
  { label: 'Looking for errors in the sheet', keys: ['audit', 'explain'] },
  { label: 'Comparing with the previous version', keys: ['diff'], versionOnly: true },
];

const FAILS = {
  no_formulas: { art: 'noFormulas', title: 'This sheet has no formulas' },
  no_outputs: { art: 'noFormulas', title: 'No results found in this sheet' },
  parse: { art: 'unsupported', title: 'This file could not be read' },
  timeout: { art: 'error', title: 'The check took too long' },
  network: { art: 'error', title: 'Could not reach the server' },
  no_key: { art: 'error', title: 'Your own file needs an API key' },
};

export function mount(root, { navigate }) {
  const pending = takeUpload();
  if (!pending) { navigate('/', { replace: true }); return () => {}; }
  const { file, toolId } = pending;
  let run = null;       // the current attempt: { ac, cleanups }
  let alive = true;

  function end() { if (run) { run.ac.abort(); run.cleanups.forEach((f) => { try { f(); } catch (e) { /* ignore */ } }); run = null; } }

  function start() {
    end();
    const my = { ac: new AbortController(), cleanups: [] };
    run = my;
    const stages = STAGES.filter((s) => !s.versionOnly || toolId);
    const seen = new Map(); // stage index -> first seen (ms)

    root.replaceChildren();
    document.title = `Reading ${file.name} · Tieout`;
    const sec = el('section', 'container progress');
    sec.innerHTML = `
      <div class="progress__text stack" style="--stack: var(--sp-5)">
        <h1 class="t-h1 progress__title"></h1>
        <p class="status" data-status="running" role="status"><span class="status__mark"></span><span data-message>Uploading the file</span></p>
        <ol class="stages" data-stages></ol>
        <div class="cluster"><a class="btn btn--quiet" href="/" data-link>${ICON('i-back')}Cancel and go back</a></div>
      </div>
      <div class="progress__field field-sheet-host" data-field></div>`;
    sec.querySelector('.progress__title').textContent = toolId ? `Checking the new version, ${file.name}` : `Reading ${file.name}`;
    root.append(sec);
    const list = sec.querySelector('[data-stages]');
    const msg = sec.querySelector('[data-message]');
    const items = stages.map((s) => {
      const li = el('li', 'stage'); const mark = el('span', 'stage__mark'); li.append(mark, s.label, el('span', 'stage__time'));
      list.append(li); return li;
    });
    const pf = mountProofField(sec.querySelector('[data-field]'), { cases: 10000, state: 'running', cursor: false, callouts: 0, cell: 13, intensity: 0.9 });
    my.cleanups.push(() => pf.destroy());

    function paint(idx, finished) {
      const now = Date.now();
      items.forEach((li, i) => {
        const state = finished || i < idx ? 'done' : i === idx ? 'now' : '';
        if (state) li.dataset.state = state; else li.removeAttribute('data-state');
        const mark = li.firstChild;
        mark.innerHTML = state === 'done' ? ICON('i-check') : '';
        const t = li.lastChild;
        const from = seen.get(i);
        if (from != null && state) {
          const to = seen.get(i + 1) != null ? seen.get(i + 1) : now;
          t.textContent = `${Math.max(0, Math.round((to - from) / 100) / 10).toFixed(1)} s`;
        } else t.textContent = '';
      });
    }
    function onJob(job) {
      let idx = stages.findIndex((s) => s.keys.includes(job.stage));
      if (job.stage === 'done') idx = stages.length;
      if (idx < 0) idx = 0;
      for (let i = 0; i <= Math.min(idx, stages.length - 1); i++) if (!seen.has(i)) seen.set(i, Date.now());
      paint(idx, job.stage === 'done');
      if (job.message) msg.textContent = job.round > 1 ? `${job.message} (attempt ${job.round})` : job.message;
      if (typeof job.progress === 'number') pf.update({ progress: job.progress });
    }
    seen.set(0, Date.now());
    paint(0, false);

    (async () => {
      try {
        const up = await uploadSheet(file, { toolId, signal: my.ac.signal });
        const job = await pollJob(up.jobId, onJob, { signal: my.ac.signal });
        if (!alive || run !== my) return;
        if (job.status === 'done') {
          paint(stages.length, true);
          const v = job.version && job.version > 1 ? `?v=${job.version}` : '';
          navigate(`/tool/${encodeURIComponent(job.toolId || up.toolId)}${v}`);
        } else {
          const e = job.error || {};
          fail({ userMessage: e.userMessage || job.message || 'Something went wrong while processing this sheet.', retryHint: e.retryHint, code: e.code }, items, stages, job.stage);
        }
      } catch (e) {
        if (e.aborted || !alive || run !== my) return;
        fail({ userMessage: e.userMessage || 'Something went wrong.', retryHint: e.retryHint, code: e.code }, items, stages, null);
      }
    })();
  }

  function fail(err, items, stages, stage) {
    if (run) run.cleanups.forEach((f) => { try { f(); } catch (e) { /* ignore */ } });
    if (run) run.cleanups = [];
    const info = FAILS[err.code] || { art: 'error', title: 'The check stopped' };
    document.title = `${info.title} · Tieout`;
    root.replaceChildren();
    const sec = el('section', 'container progress-fail');
    const box = el('div', 'state'); box.setAttribute('role', 'alert');
    const art = el('div', 'state__art'); art.innerHTML = ill[info.art]();
    const text = [err.userMessage, err.retryHint].filter(Boolean).join(' ');
    const h = el('h1', 'state__title', info.title); h.classList.add('t-h3');
    const row = el('div', 'cluster');
    // The way forward depends on why it stopped: without a key the saved examples lead; a file that
    // cannot become a tool needs another file, and retrying the same one would only fail again.
    const noKey = err.code === 'no_key';
    const badFile = ['parse', 'no_formulas', 'no_outputs'].includes(err.code);
    const again = el('button', noKey ? 'btn btn--quiet' : 'btn btn--primary', 'Try again'); again.type = 'button';
    again.addEventListener('click', () => start());
    const ex = el('a', noKey ? 'btn btn--primary' : 'btn btn--secondary', noKey ? 'Open a saved example' : 'Open an example instead'); ex.href = '/#examples'; ex.setAttribute('data-link', '');
    const other = el('a', badFile ? 'btn btn--primary' : 'btn btn--quiet', 'Choose another file'); other.href = '/#upload'; other.setAttribute('data-link', '');
    if (noKey) row.append(ex, again);
    else if (badFile) row.append(other, ex);
    else row.append(again, ex, other);
    box.append(art, h, el('p', 'state__text', text), row);
    sec.append(box);
    root.append(sec);
    (noKey ? ex : badFile ? other : again).focus();
  }

  start();
  return () => { alive = false; end(); };
}
