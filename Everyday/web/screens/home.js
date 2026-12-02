// Home: what Tieout does, the drop zone, real saved examples, how it is checked, your tools.
import { mountProofField, casesFromProof } from '/kit/proof-field.js';
import { bindDropzone, toast } from '/kit/ui.js';
import { ill } from '/kit/illustrations.js';
import { getExamples, getTools, openExample, stashUpload, checkFile, ACCEPT } from '/api.js';

const fmt = (n) => Number(n).toLocaleString('en-US');
const ICON = (id) => `<svg class="icon" aria-hidden="true"><use href="/assets/icons.svg#${id}"/></svg>`;

// examples are kept between visits so Back returns to a finished page at the same scroll position
let examplesCache = null;
let toolsCache = null;

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

function modelName(id) {
  const m = /^claude-([a-z]+)-(\d+)-(\d+)/.exec(id || '');
  return m ? `Claude ${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}.${m[3]}` : (id || '');
}
function shortDate(iso) {
  const d = new Date(iso);
  return Number.isNaN(+d) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
const seconds = (ms) => (ms >= 60000 ? `${Math.floor(ms / 60000)} min ${Math.round((ms % 60000) / 1000)} s` : `${Math.round(ms / 1000)} s`);

/** Cover data from the run: a field of cells with the share that differed. */
function coverCases(proof) {
  const total = 600;
  if (!proof || !proof.total) return casesFromProof({ total, mismatched: 0, cases: [] });
  const miss = proof.matched >= proof.total ? 0 : Math.max(1, Math.round(total * (1 - proof.matched / proof.total)));
  return casesFromProof({ total, mismatched: miss, cases: [] });
}

function statusText(proof, status) {
  if (!proof) return status === 'failed' ? 'Could not be checked' : 'Not checked yet';
  if (proof.matched >= proof.total) return `Matches on ${fmt(proof.total)} inputs`;
  return `Matches on ${fmt(proof.matched)} of ${fmt(proof.total)} inputs`;
}

function buildCard(tag, { href, art, title, body, label, foot, status, onClick }) {
  const card = el(tag, 'card home-card');
  if (tag === 'a') { card.href = href; card.setAttribute('data-link', ''); } else card.type = 'button';
  const artEl = el('div', 'card__art'); artEl.dataset.cover = '';
  card.append(artEl);
  if (label) card.append(el('p', 'home-card__label t-small', label));
  card.append(el('p', 'card__title home-card__title', title));
  if (body) card.append(el('p', 'card__body home-card__body', body));
  const f = el('div', 'card__foot');
  const st = el('span', 'status home-card__status');
  st.dataset.status = status;
  const mark = el('span', 'status__mark'); mark.innerHTML = ICON(status === 'proved' ? 'i-equals' : status === 'partial' ? 'i-differs' : 'i-alert');
  st.append(mark, el('span', null, foot.status));
  f.append(st);
  if (foot.meta) f.append(el('span', 'home-card__meta', foot.meta));
  card.append(f);
  if (onClick) card.addEventListener('click', onClick);
  card.__art = { el: artEl, cases: art };
  return card;
}

export function mount(root, { navigate }) {
  const cleanups = [];
  const fields = [];
  let alive = true;
  const ac = new AbortController();
  cleanups.push(() => { alive = false; ac.abort(); });

  root.innerHTML = `
    <section class="home-hero" aria-labelledby="home-title">
      <div class="home-hero__field" data-hero-field></div>
      <div class="home-hero__inner container">
        <div class="home-hero__text">
          <h1 class="t-display home-hero__title" id="home-title">Your <span class="plate">pricing sheet</span> as a form</h1>
          <p class="t-lead home-hero__lead">Upload the spreadsheet your prices depend on. Tieout gives your team a form and an API for it, proves on 10,000 inputs that it gives the same results as the sheet, and lists the errors it finds in the sheet by cell address.</p>
        </div>
        <div class="home-drop" id="upload" data-drop-host></div>
        <p class="home-hero__more t-ui"><a class="link" href="#examples">Or open a real example</a></p>
      </div>
    </section>
    <section class="container home-section" id="examples" aria-labelledby="examples-h">
      <div class="home-section__head">
        <h2 id="examples-h">Open a real example</h2>
        <p class="t-quiet">Saved runs on spreadsheets from the Enron archive. Opening one needs no key and costs nothing.</p>
      </div>
      <div class="card-grid" data-examples aria-live="polite"></div>
    </section>
    <section class="container home-section" id="how" aria-labelledby="how-h">
      <div class="home-section__head"><h2 id="how-h">How it is checked</h2></div>
      <ol class="home-steps" role="list">
        <li class="home-step"><span class="home-step__n" aria-hidden="true">1</span>
          <h3>Claude reads the sheet</h3>
          <p class="t-quiet">It names the inputs and the results, groups the formulas into steps a person can follow and writes the calculation as a short program in plain JavaScript.</p></li>
        <li class="home-step"><span class="home-step__n" aria-hidden="true">2</span>
          <h3>Code checks the program</h3>
          <p class="t-quiet">A spreadsheet engine, HyperFormula, recalculates your original sheet on 10,000 inputs: the values in the file, edge cases and random ones. Each result is compared with the program's. Where they differ, Claude is shown those inputs and tries again.</p></li>
        <li class="home-step"><span class="home-step__n" aria-hidden="true">3</span>
          <h3>The sheet is checked too</h3>
          <p class="t-quiet">Numbers typed inside formulas, sums that miss a row, broken references and inconsistent formulas are listed by cell address, with the formula that would fix each.</p></li>
      </ol>
      <p class="home-api t-ui" id="api">Every tool also answers over HTTP. Send the inputs as JSON to <code>POST /api/tools/:id/calculate</code> and get the results back, computed by the proved program.</p>
    </section>
    <section class="container home-section" id="tools" aria-labelledby="tools-h" hidden>
      <div class="home-section__head"><h2 id="tools-h">Your tools</h2></div>
      <div class="card-grid" data-tools></div>
    </section>`;

  const q = (s) => root.querySelector(s);

  /* ---- hero field: full-bleed, behind the text ---- */
  const hero = mountProofField(q('[data-hero-field]'), {
    cases: 10000, state: 'idle', cell: 13, frame: true, intensity: 0.8, quietFloor: 0.3,
    quiet: { x: 0.16, y: 0.14, w: 0.68, h: 0.74 }, idleLabels: ['Quote!F14', 'Rates!C5', 'Quote!D22'],
  });
  cleanups.push(() => hero.destroy());

  /* ---- drop zone ---- */
  const host = q('[data-drop-host]');
  let dropCleanup = null;
  function showDrop() {
    if (dropCleanup) { dropCleanup(); dropCleanup = null; }
    host.replaceChildren();
    const zone = el('label', 'dropzone home-dropzone');
    zone.dataset.drop = '';
    const input = document.createElement('input');
    input.type = 'file'; input.accept = ACCEPT.join(','); input.setAttribute('aria-describedby', 'drop-hint');
    const art = el('span', 'dropzone__art'); art.innerHTML = ill.drop();
    const text = el('span', 'home-dropzone__text');
    text.append(el('span', 'dropzone__title', 'Drop your spreadsheet here, or choose a file'));
    const hint = el('span', 'dropzone__hint', 'xlsx, xls, xlsm, ods or csv, up to 8 MB. Macros are listed, not run.'); hint.id = 'drop-hint';
    text.append(hint);
    zone.append(input, art, text);
    host.append(zone);
    dropCleanup = bindDropzone(zone, onFile);
  }
  function showProblem(problem) {
    if (dropCleanup) { dropCleanup(); dropCleanup = null; }
    host.replaceChildren();
    const box = el('div', 'state home-problem');
    box.setAttribute('role', 'alert');
    const art = el('div', 'state__art');
    art.innerHTML = problem.kind === 'empty' ? ill.empty() : problem.kind === 'unsupported' ? ill.unsupported() : ill.error();
    const title = el('p', 'state__title', problem.title);
    const text = el('p', 'state__text', problem.text);
    const row = el('div', 'cluster');
    const again = el('button', 'btn btn--primary', 'Choose another file'); again.type = 'button';
    again.addEventListener('click', () => { showDrop(); host.querySelector('input').click(); });
    row.append(again);
    box.append(art, title, text, row);
    host.append(box);
    again.focus();
  }
  function onFile(file) {
    const problem = checkFile(file);
    if (problem) { showProblem(problem); return; }
    stashUpload(file);
    navigate('/tool/new');
  }
  showDrop();
  cleanups.push(() => { if (dropCleanup) dropCleanup(); });

  /* ---- examples ---- */
  const grid = q('[data-examples]');
  function skeletons() {
    grid.replaceChildren();
    for (let i = 0; i < 2; i++) {
      const c = el('div', 'card home-card home-card--wait');
      c.setAttribute('aria-hidden', 'true');
      c.innerHTML = '<div class="card__art"></div><div class="skeleton" style="height:20px;width:70%"></div><div class="skeleton" style="height:14px"></div><div class="skeleton" style="height:14px;width:85%"></div>';
      grid.append(c);
    }
  }
  function drawCovers(container) {
    container.querySelectorAll('.home-card').forEach((card) => {
      if (!card.__art) return;
      const f = mountProofField(card.__art.el, { cases: card.__art.cases, state: 'done', cursor: false, callouts: 0, seed: 11 + fields.length });
      fields.push(f);
    });
  }
  function renderExamples(list, all = false) {
    grid.replaceChildren();
    if (grid.__more) { grid.__more.remove(); grid.__more = null; }
    if (!list.length) {
      grid.removeAttribute('class');
      const s = el('div', 'state'); const a = el('div', 'state__art'); a.innerHTML = ill.empty();
      s.append(a, el('p', 'state__title', 'No saved examples'), el('p', 'state__text', 'Upload a spreadsheet above to see Tieout work on your own file.'));
      grid.append(s); return;
    }
    const shown = all ? list : list.slice(0, 6);
    const more = list.length - shown.length;
    for (const ex of shown) {
      const when = ex.createdAt || ex.savedAt;
      const label = ['Saved run', when ? shortDate(when) : '', ex.models ? modelName(ex.models.translate || ex.models.understand) : ''].filter(Boolean).join(' · ');
      const bits = [];
      if (ex.issues != null) bits.push(`${fmt(ex.issues)} ${ex.issues === 1 ? 'error' : 'errors'} found in the sheet`);
      const run = [];
      if (ex.cost && ex.cost.usd != null) run.push(`$${ex.cost.usd.toFixed(2)}`);
      if (ex.totalMs) run.push(seconds(ex.totalMs));
      const card = buildCard('button', {
        art: coverCases(ex.proof),
        label,
        title: ex.title,
        body: ex.summary,
        foot: { status: statusText(ex.proof, ex.status), meta: [...bits, ...run].join(' · ') },
        status: ex.status === 'proved' ? 'proved' : ex.status === 'partial' ? 'partial' : 'failed',
        onClick: async () => {
          if (card.getAttribute('aria-busy') === 'true') return;
          card.setAttribute('aria-busy', 'true');
          try {
            const r = await openExample(ex.slug, { signal: ac.signal });
            if (alive) navigate(`/tool/${encodeURIComponent(r.toolId)}`);
          } catch (e) {
            if (e.aborted) return;
            card.removeAttribute('aria-busy');
            toast(e.userMessage || 'Could not open this example.', { tone: 'error' });
          }
        },
      });
      card.title = ex.fileName ? `Source file: ${ex.fileName}` : '';
      grid.append(card);
    }
    if (more > 0) {
      const b = el('button', 'btn btn--secondary home-more', `Show all ${list.length} examples`); b.type = 'button';
      b.addEventListener('click', () => renderExamples(list, true));
      grid.after(b); grid.__more = b;
    }
    drawCovers(grid);
  }
  if (examplesCache) renderExamples(examplesCache);
  else {
    skeletons();
    getExamples({ signal: ac.signal }).then((list) => { examplesCache = list; if (alive) renderExamples(list); }).catch((e) => {
      if (!alive || e.aborted) return;
      grid.removeAttribute('class'); grid.replaceChildren();
      const s = el('div', 'state'); const a = el('div', 'state__art'); a.innerHTML = ill.error();
      const retry = el('button', 'btn btn--secondary', 'Try again'); retry.type = 'button';
      retry.addEventListener('click', () => { grid.className = 'card-grid'; skeletons(); getExamples({ signal: ac.signal }).then((l) => { examplesCache = l; if (alive) renderExamples(l); }).catch(() => { if (alive) { grid.replaceChildren(); grid.append(el('p', 't-quiet', 'The examples still did not load. Reload the page.')); } }); });
      const c = el('div', 'cluster'); c.append(retry);
      s.append(a, el('p', 'state__title', 'The examples did not load'), el('p', 'state__text', e.userMessage), c);
      grid.append(s);
    });
  }

  /* ---- your tools ---- */
  const toolsSec = q('#tools');
  function renderTools(list) {
    if (!list.length) { toolsSec.hidden = true; return; }
    const g = q('[data-tools]'); g.replaceChildren();
    for (const t of list) {
      const proved = t.status === 'proved';
      const when = t.updatedAt ? shortDate(t.updatedAt) : '';
      const card = buildCard('a', {
        href: `/tool/${encodeURIComponent(t.id)}`,
        art: casesFromProof({ total: 600, mismatched: proved ? 0 : t.status === 'partial' ? 4 : 0, cases: [] }),
        label: t.source === 'saved' ? 'Saved run' : '',
        title: t.name || t.fileName,
        body: t.fileName && t.fileName !== t.name ? t.fileName : '',
        foot: { status: t.pending ? 'Working on a new version' : proved ? 'Proved' : t.status === 'partial' ? 'Partly proved' : t.failed ? 'Could not be checked' : 'Not proved', meta: [`Version ${t.latestVersion || 1}`, when].filter(Boolean).join(', ') },
        status: proved ? 'proved' : t.status === 'partial' ? 'partial' : 'failed',
      });
      g.append(card);
    }
    toolsSec.hidden = false;
    drawCovers(g);
  }
  if (toolsCache) renderTools(toolsCache);
  getTools({ signal: ac.signal }).then((l) => { toolsCache = l; if (alive) renderTools(l); }).catch(() => { /* the section simply stays hidden */ });

  return () => {
    cleanups.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
    fields.forEach((f) => f.destroy());
  };
}
