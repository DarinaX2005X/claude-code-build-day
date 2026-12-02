// Tool report: /tool/:id (?v=N). The proof first, then errors found in the sheet, how it was proved,
// the inputs and results map, the program, the API and the facts of the run.
// Every string that came from a sheet or from the model goes in through textContent.
import { getTool, getVersion, uploadSheet, pollJob } from '/api.js';
import { mountProofField, casesFromProof } from '/kit/proof-field.js';
import { renderProgram } from '/kit/program.js';
import { bindCopy, toast, cellRefHTML, mountSelection, fadeChipRow } from '/kit/ui.js';
import { ill } from '/kit/illustrations.js';

export const ensureCss = (name) => {
  const id = `screen-css-${name}`;
  if (document.getElementById(id)) return;
  const l = document.createElement('link');
  l.id = id; l.rel = 'stylesheet'; l.href = `/screens/${name}.css`;
  document.head.appendChild(l);
};

/* ---------- small helpers ---------- */
const NS = 'http://www.w3.org/2000/svg';
export const h = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
export const icon = (id, cls = 'icon') => {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('class', cls); s.setAttribute('aria-hidden', 'true');
  const u = document.createElementNS(NS, 'use'); u.setAttribute('href', `/assets/icons.svg#${id}`);
  s.appendChild(u);
  return s;
};
export const cellRef = (addr, opts) => {
  const w = h('span'); w.innerHTML = cellRefHTML(addr, opts); // cellRefHTML escapes the address
  return w.firstChild;
};
// Saved runs carry text that was decoded twice somewhere upstream ("â€“"); put the usual marks back.
const FIX = [[/вЂ“/g, '–'], [/вЂ”/g, '—'], [/вЂ™/g, '’'], [/вЂњ/g, '“'], [/вЂќ/g, '”'], [/â€“/g, '–'], [/â€”/g, '—'], [/â€™/g, '’']];
export const clean = (s) => FIX.reduce((t, [re, to]) => t.replace(re, to), String(s ?? ''));
export const nf = (n, d = 0) => Number(n).toLocaleString('en-US', { maximumFractionDigits: d });
export const money = (n) => Number(n).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
export const pct = (s) => {
  if (!(s > 0)) return '0%';
  if (s >= 1) return '100%';
  if (s > 0.99) return Number((s * 100).toFixed(2)) + '%'; // 99.75%, never rounded up to 100%
  if (s < 0.001) return 'under 0.1%';
  return (s * 100).toFixed(s < 0.1 ? 1 : 0) + '%';
};
export const fmtValue = (v, unit) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return v == null ? '' : String(v);
  if (/^(usd|\$)/i.test(unit || '')) return money(v);
  if (unit === '%') return nf(v, 2) + '%';
  return nf(v, 4) + (unit ? ` ${unit}` : '');
};
export const dateText = (iso) => {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};
const seconds = (ms) => (ms < 950 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)} s`);
const label = (list, name) => clean((list || []).find((x) => x.name === name)?.label || name);

function stateBlock({ art, title, text, actions = [] }) {
  const s = h('div', 'state tr-state');
  const a = h('div', 'state__art'); a.innerHTML = ill[art](); // our own drawing, no sheet text
  s.append(a, h('p', 'state__title', title));
  if (text) s.append(h('p', 'state__text', text));
  if (actions.length) { const c = h('div', 'cluster'); c.append(...actions); s.append(c); }
  return s;
}
const button = (text, cls, onClick) => {
  const b = h('button', `btn ${cls}`); b.type = 'button';
  const t = h('span', null, text); t.dataset.label = ''; b.append(t);
  if (onClick) b.addEventListener('click', onClick);
  return b;
};
const STAGE_NAMES = {
  parse: 'Read the workbook', graph: 'Mapped the formulas', understand: 'Claude mapped inputs and results',
  prepare: 'Prepared the proof', translate: 'Claude wrote the program', repair: 'Claude repaired the program',
  prove: 'Checked on the test inputs', audit: 'Looked for errors in the sheet', explain: 'Wrote the explanations',
};

/* ---------- upload a new version: file -> job -> versions screen ---------- */
export function mountUploader(slot, { toolId, navigate, text = 'Upload a new version', cls = 'btn--secondary' }) {
  const ac = new AbortController();
  const input = h('input'); input.type = 'file'; input.hidden = true;
  input.accept = '.xlsx,.xlsm,.xls,.ods,.csv';
  const btn = button(text, cls); btn.prepend(icon('i-upload'));
  const panel = h('div', 'tr-up'); panel.hidden = true; panel.setAttribute('aria-live', 'polite');
  slot.append(btn, input, panel);
  let busy = false;

  function show(kind, msg, progress) {
    panel.hidden = false; panel.replaceChildren();
    const st = h('p', 'status'); st.dataset.status = kind;
    const mark = h('span', 'status__mark');
    if (kind === 'failed') mark.append(icon('i-alert'));
    st.append(mark, h('span', null, msg));
    panel.append(st);
    if (kind === 'running') {
      const bar = h('div', 'tr-bar'); bar.setAttribute('role', 'progressbar');
      bar.setAttribute('aria-valuemin', '0'); bar.setAttribute('aria-valuemax', '100');
      const fill = h('span'); fill.style.width = `${Math.round((progress || 0) * 100)}%`;
      bar.setAttribute('aria-valuenow', String(Math.round((progress || 0) * 100)));
      bar.append(fill); panel.append(bar);
    }
    if (kind === 'failed') panel.append(button('Choose another file', 'btn--secondary btn--sm', () => input.click()));
  }
  async function onFile() {
    const file = input.files && input.files[0]; input.value = '';
    if (!file || busy) return;
    busy = true; btn.setAttribute('aria-busy', 'true'); btn.disabled = true;
    show('running', `Uploading ${file.name}`, 0.02);
    try {
      const up = await uploadSheet(file, { toolId, signal: ac.signal });
      const job = await pollJob(up.jobId, (j) => {
        if (ac.signal.aborted) return;
        const p = j && typeof j.progress === 'number' ? (j.progress > 1 ? j.progress / 100 : j.progress) : 0;
        show('running', clean((j && (j.message || STAGE_NAMES[j.stage])) || 'Checking the new version'), Math.max(0.03, p));
      }, { signal: ac.signal });
      if (ac.signal.aborted) return;
      if (job && job.status === 'error') throw Object.assign(new Error(job.error || 'failed'), { userMessage: job.error });
      navigate(`/tool/${encodeURIComponent(toolId)}/versions`);
    } catch (e) {
      if (ac.signal.aborted) return;
      show('failed', e.userMessage || 'The new version could not be checked. Your file is saved; try again.');
    } finally {
      busy = false; btn.removeAttribute('aria-busy'); btn.disabled = false;
    }
  }
  const onBtn = () => input.click();
  btn.addEventListener('click', onBtn); input.addEventListener('change', onFile);
  return () => { ac.abort(); btn.removeEventListener('click', onBtn); input.removeEventListener('change', onFile); };
}

/* ---------- issues ---------- */
const SEV = { money: ['sev--money', 'Money'], risk: ['sev--risk', 'Risk'], info: ['sev--info', 'Note'] };
const verdictOf = (i) => (VERDICT_ORDER[i.verdict] != null ? i.verdict : 'check');
const VERDICT_ORDER = { error: 0, check: 1, intentional: 2 };
const SEV_ORDER = { money: 0, risk: 1, info: 2 };
const VERDICT_WORD = { error: 'Error', check: 'Check by hand', intentional: 'Intentional' };

function impactLine(i, spec) {
  const by = i.impact?.outputsChanged;
  if (!by) return null;
  const hit = Object.entries(by).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]);
  const n = i.impact.cases ? ` (measured on ${nf(i.impact.cases)} inputs)` : '';
  if (!hit.length) return `No result changed on the tested inputs${n}`;
  let t = `Changes ${label(spec.outputs, hit[0][0])} for ${pct(hit[0][1])} of inputs`;
  if (hit.length > 1) t += ` and ${hit.length - 1} other result${hit.length > 2 ? 's' : ''}`;
  return t + n;
}
function exampleLine(i, spec) {
  const ex = i.impact?.example;
  if (!ex || typeof ex.before !== 'number') return null;
  const o = (spec.outputs || []).find((x) => x.name === ex.output);
  return `On one test input ${label(spec.outputs, ex.output)} is ${fmtValue(ex.before, o?.unit)} now and ${fmtValue(ex.after, o?.unit)} with the fix.`;
}

function issueCard(i, spec) {
  const v = verdictOf(i);
  const card = h('article', 'card issue tr-issue'); card.dataset.verdict = v;
  const head = h('div', 'issue__head');
  const vc = h('span', `sev ${v === 'error' ? 'sev--money' : v === 'check' ? 'sev--risk' : 'sev--info'}`); vc.append(icon(v === 'error' ? 'i-alert' : v === 'check' ? 'i-info' : 'i-check'), VERDICT_WORD[v]);
  head.append(vc, cellRef(i.cell, { miss: v === 'error' }));
  card.append(head);
  if (i.title) card.append(h('p', 'issue__title', clean(i.title)));
  card.append(h('p', 'issue__text', clean(i.why || i.evidence || i.title)));
  if (i.fix?.formula) {
    const fx = h('div', 'issue__fix'); const ins = h('ins', null, `=${String(i.fix.formula).replace(/^=/, '')}`);
    fx.append(h('span', 'tr-fixlabel', `Suggested for ${String(i.fix.cell || i.cell).split('!').pop()}`), ins);
    card.append(fx);
  }
  if (Array.isArray(i.cells) && i.cells.length) {
    const c = h('div', 'cluster'); i.cells.slice(0, 6).forEach((a) => c.append(cellRef(a))); card.append(c);
  }
  const foot = h('div', 'tr-issue__foot');
  const imp = impactLine(i, spec);
  if (imp) foot.append(h('p', 'tr-impact', imp));
  const ex = exampleLine(i, spec); if (ex) foot.append(h('p', 'tr-note', ex));
  if (i.evidence && i.evidence !== i.why) {
    const d = h('details', 'tr-evidence'); d.append(h('summary', null, 'Evidence'), h('p', 'tr-note', clean(i.evidence)));
    foot.append(d);
  }
  card.append(foot);
  return card;
}

/* ---------- mount ---------- */
export function mount(root, { params, query, navigate }) {
  ensureCss('tool');
  const cleanups = [];
  const ac = new AbortController();
  let dead = false, retryTimer = 0;
  const id = params.id;
  const page = h('div', 'container tr');
  root.replaceChildren(page);
  cleanups.push(mountSelection());

  const nav = (e) => {
    const a = e.target.closest('a[data-nav]');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault(); navigate(a.getAttribute('href'));
  };
  page.addEventListener('click', nav);
  cleanups.push(() => page.removeEventListener('click', nav));
  const navLink = (href, cls, text) => { const a = h('a', cls, text); a.href = href; a.dataset.nav = ''; return a; };

  function skeleton() {
    page.replaceChildren();
    const s = h('div', 'tr-skel'); s.setAttribute('aria-busy', 'true');
    for (const [w, ht] of [['40%', 44], ['70%', 20], ['100%', 260]]) { const k = h('div', 'skeleton'); k.style.width = w; k.style.height = `${ht}px`; s.append(k); }
    s.append(h('span', 'visually-hidden', 'Loading the report'));
    page.append(s);
  }
  function showError(e, notFound) {
    page.replaceChildren(stateBlock(notFound
      ? { art: 'notFound', title: 'No tool at this address', text: 'The link may be from a version that was replaced.', actions: [navLink('/', 'btn btn--primary', 'Back to your tools')] }
      : { art: 'error', title: 'The report did not load', text: (e && e.userMessage) || 'Your sheet is saved. Try again in a moment.', actions: [button('Try again', 'btn--primary', load)] }));
  }

  async function load() {
    if (dead) return;
    skeleton();
    try {
      const tool = await getTool(id, { signal: ac.signal });
      if (dead) return;
      const versions = tool.versions || [];
      const want = Number(query && query.v) || tool.latestProvedVersion || tool.latestVersion || versions[versions.length - 1]?.version;
      if (!want) {
        if (tool.pending && !tool.failed) {
          page.replaceChildren(stateBlock({ art: 'empty', title: 'Still checking this sheet', text: 'The first version is being proved. This page updates when it is ready.' }));
          retryTimer = setTimeout(load, 2500);
          return;
        }
        return showError({ userMessage: 'The check for this sheet did not finish. Your file is saved; upload it again.' });
      }
      const run = await getVersion(id, want, { signal: ac.signal });
      if (dead) return;
      render(tool, run);
    } catch (e) {
      if (dead || (e && e.name === 'AbortError')) return;
      showError(e, e && (e.status === 404 || /no such|not found/i.test(e.message || '')));
    }
  }

  function render(tool, run) {
    page.replaceChildren();
    const spec = run.spec || { inputs: [], outputs: [], blocks: [] };
    const proof = run.proof || null;
    const versions = tool.versions || [];
    const latest = tool.latestVersion || versions[versions.length - 1]?.version || run.version;
    const formUrl = `${location.origin}/t/${encodeURIComponent(id)}`;
    const failed = run.status === 'failed' || !proof;
    const partial = !failed && (run.status === 'partial' || proof.mismatched > 0 || proof.unsupported > 0);
    const fieldCleanups = [];

    /* header */
    const head = h('header', 'tr-head');
    head.append(navLink('/', 'btn btn--quiet btn--sm tr-back', 'All tools'));
    head.firstChild.prepend(icon('i-back', 'icon icon--sm'));
    head.append(h('h1', null, clean(spec.title || tool.name || tool.fileName || 'Untitled sheet')));
    if (spec.summary) head.append(h('p', 't-body tr-summary', clean(spec.summary)));
    const meta = h('ul', 'facts tr-meta'); meta.setAttribute('role', 'list');
    const bits = [`Version ${run.version}`, dateText(run.createdAt), run.workbookMeta?.fileName && clean(run.workbookMeta.fileName), run.source === 'saved' && 'Saved run, opens without a key'].filter(Boolean);
    bits.forEach((b) => meta.append(h('li', null, b)));
    head.append(meta);
    if (run.version !== latest) {
      const old = h('p', 'status'); old.dataset.status = 'saved';
      const m = h('span', 'status__mark'); m.append(icon('i-version'));
      const t = h('span', null, `You are looking at version ${run.version}. `);
      t.append(navLink(`/tool/${encodeURIComponent(id)}`, 'link', `Open version ${latest}`));
      old.append(m, t); head.append(old);
    }
    page.append(head);

    /* the proof */
    if (failed) {
      const st = stateBlock({ art: 'error', title: 'This sheet could not be checked', text: clean(run.statusLine || 'The check did not finish. Your file is saved; upload it again.') });
      const c = h('div', 'cluster'); const up = h('div', 'tr-uploader');
      fieldCleanups.push(mountUploader(up, { toolId: id, navigate, text: 'Upload a fixed version', cls: 'btn--primary' }));
      c.append(up); st.append(c); page.append(st);
    } else {
      const hero = h('section', 'tr-hero'); hero.setAttribute('aria-label', 'Result of the proof');
      const bf = h('div', 'brand-field tr-mark');
      const pm = h('div', 'proof-mark'); if (partial) pm.dataset.status = 'partial';
      const sign = h('span', 'proof-mark__sign'); sign.append(icon(partial ? 'i-differs' : 'i-equals'));
      const fig = h('span', 'proof-mark__figure', nf(proof.matched)); fig.append(h('small', null, `of ${nf(proof.total)}`));
      pm.append(sign, fig, h('span', 'proof-mark__text', partial ? 'inputs match the sheet' : 'inputs give the same results as the sheet'));
      bf.append(pm);
      let line = clean(run.statusLine || (partial ? `Matches on ${nf(proof.matched)} of ${nf(proof.total)} inputs.` : `Matches the sheet on ${nf(proof.total)} of ${nf(proof.total)} inputs.`));
      if (proof.unsupported > 0 && !/unsupported|could not/i.test(line)) line += ` ${nf(proof.unsupported)} could not be checked.`;
      bf.append(h('p', 'tr-mark__line', line));
      const sheet = h('div', 'tr-sheet field-sheet');
      const pfHost = h('div', 'tr-sheet__field');
      const tip = h('div', 'tr-tip'); tip.hidden = true; tip.setAttribute('aria-hidden', 'true');
      sheet.append(pfHost, tip);
      hero.append(bf, sheet);
      page.append(hero);

      const outputCell = (c) => {
        const d = c && (c.data || c);
        const o = (spec.outputs || []).find((x) => d && d.expected && d.actual && d.expected[x.name] !== d.actual[x.name]);
        return (o || spec.outputs?.[0])?.cell;
      };
      const cases = casesFromProof(proof, { cellOf: outputCell });
      requestAnimationFrame(() => {
        if (dead) return;
        const pf = mountProofField(pfHost, {
          cases, state: 'done', frame: true, callouts: 3,
          onCellHover: (info) => {
            if (!info) { tip.hidden = true; return; }
            const c = info.case || {};
            let t = `Input ${nf(info.index + 1)}: `;
            if (c.ok === false) t += `differs${c.cell ? ` in ${c.cell}` : ''}`;
            else if (c.ok === null) t += 'could not be checked';
            else t += 'same as the sheet';
            tip.textContent = t; tip.hidden = false;
            tip.style.left = `${Math.min(info.x + 14, Math.max(0, sheet.clientWidth - 200))}px`;
            tip.style.top = `${info.y + 14}px`;
          },
        });
        fieldCleanups.push(() => pf.destroy());
      });
    }

    /* the team form link */
    const formPanel = h('section', 'tr-form'); formPanel.setAttribute('aria-labelledby', 'tr-form-h');
    const ftxt = h('div', 'tr-form__text');
    ftxt.append(h('h2', 't-h3', 'Form for your team'), h('p', 'tr-note', `${nf((spec.inputs || []).length)} inputs, ${nf((spec.outputs || []).length)} results. Your team uses this instead of the file.`));
    ftxt.firstChild.id = 'tr-form-h';
    const link = h('input', 'input tr-form__url'); link.readOnly = true; link.value = formUrl; link.setAttribute('aria-label', 'Form link');
    link.addEventListener('focus', () => link.select());
    const copy = button('Copy form link', 'btn--secondary'); copy.prepend(icon('i-copy')); copy.dataset.copy = '';
    fieldCleanups.push(bindCopy(copy, formUrl, { done: 'Copied' }));
    const open = navLink(`/t/${encodeURIComponent(id)}`, 'btn btn--primary', 'Open form');
    const fr = h('div', 'tr-form__row'); fr.append(link, copy, open);
    formPanel.append(ftxt, fr);
    page.append(formPanel);

    /* upload a new version */
    const upRow = h('div', 'tr-uprow');
    const upSlot = h('div', 'tr-uploader');
    fieldCleanups.push(mountUploader(upSlot, { toolId: id, navigate }));
    upRow.append(upSlot);
    if (versions.length > 1 || latest > 1) upRow.append(navLink(`/tool/${encodeURIComponent(id)}/versions`, 'btn btn--quiet', 'See versions'));
    page.append(upRow);

    /* jump row */
    const seen = new Set();
    const issues = [...(run.issues || []), ...(run.intentional || [])].filter((i) => { const k = i.id || `${i.kind}:${i.cell}`; if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => (VERDICT_ORDER[verdictOf(a)] - VERDICT_ORDER[verdictOf(b)]) || ((SEV_ORDER[a.severity] ?? 3) - (SEV_ORDER[b.severity] ?? 3)));
    const shown = issues.filter((i) => verdictOf(i) !== 'intentional');
    const folded = issues.filter((i) => verdictOf(i) === 'intentional');
    const sections = [];
    const jump = h('nav', 'tr-jump chip-row'); jump.setAttribute('aria-label', 'Sections of the report');
    const section = (key, title, count) => {
      const s = h('section', 'tr-section'); s.id = `tr-${key}`;
      const hd = h('h2', 't-h2', title); hd.id = `tr-${key}-h`; s.setAttribute('aria-labelledby', hd.id);
      s.append(hd);
      const b = button(title, 'btn--secondary btn--sm');
      if (count != null) b.append(h('span', 'tab__count', String(count)));
      b.addEventListener('click', () => s.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }));
      jump.append(b); sections.push(s); page.append(s);
      return s;
    };
    const jumpAnchor = h('div'); page.append(jumpAnchor);

    /* (a) errors in the sheet */
    {
      const nErr = shown.filter((i) => verdictOf(i) === 'error').length;
      const s = section('errors', 'Errors found in the sheet', shown.length || null);
      if (!issues.length) {
        s.append(stateBlock({ art: 'noFormulas', title: 'No errors found in the sheet', text: 'Tieout checked every formula for typed-over values, ranges that miss a row, broken references and links to other files.' }));
      } else {
        s.append(h('p', 't-body tr-lead', shown.length
          ? shown.length === 1 && nErr === 1 ? 'One error. Claude judged it; the share of inputs it changes was measured by running the sheet.'
          : `${nErr ? `${nf(nErr)} ${nErr === 1 ? 'is an error' : 'are errors'}` : 'None is certain'}${shown.length - nErr ? `${nErr ? ', ' : '; '}${nf(shown.length - nErr)} to check by hand` : ''}. Claude sorted them; the share of inputs each one changes was measured by running the sheet.`
          : 'Everything that looked suspicious reads as intentional.'));
        const grid = h('div', 'card-grid'); s.append(grid);
        const FIRST = 6;
        shown.slice(0, FIRST).forEach((i) => grid.append(issueCard(i, spec)));
        if (shown.length > FIRST) {
          const more = button(`Show ${nf(shown.length - FIRST)} more`, 'btn--secondary');
          const wrap = h('div', 'cluster tr-more'); wrap.append(more); s.append(wrap);
          more.addEventListener('click', () => { shown.slice(FIRST).forEach((i) => grid.append(issueCard(i, spec))); wrap.remove(); });
        }
        if (folded.length) {
          const d = h('details', 'tr-fold');
          d.append(h('summary', null, `Looked suspicious, reads as intentional (${nf(folded.length)})`));
          const g = h('div', 'card-grid'); folded.forEach((i) => g.append(issueCard(i, spec))); d.append(g); s.append(d);
        }
      }
    }

    /* (b) how it was proved */
    if (proof) {
      const s = section('proof', 'How it was proved');
      const rounds = run.rounds || [];
      const first = rounds[0], last = rounds[rounds.length - 1];
      let lead;
      if (first && rounds.length > 1) lead = `A single prompt gave a program that matched ${nf(first.matched)} of ${nf(first.total)} inputs. After ${nf(rounds.length - 1)} repair ${rounds.length > 2 ? 'rounds' : 'round'} it matched ${nf(last.matched)}.`;
      else if (first) lead = `A single prompt gave a program that matched ${nf(first.matched)} of ${nf(first.total)} inputs${first.matched === first.total ? ', so no repair was needed' : ''}.`;
      else lead = `The program matched ${nf(proof.matched)} of ${nf(proof.total)} inputs.`;
      s.append(h('p', 't-body tr-lead', lead));
      const cols = h('div', 'tr-two');
      const rl = h('ol', 'tr-rounds'); rl.setAttribute('aria-label', 'Matches per round');
      (rounds.length ? rounds : [{ round: 0, matched: proof.matched, total: proof.total, note: 'Final program' }]).forEach((r) => {
        const li = h('li', 'tr-round');
        li.append(h('span', 'tr-round__name', clean(r.note || (r.round ? `After repair round ${r.round}` : 'First draft'))), h('span', 'tr-round__n', `${nf(r.matched)} of ${nf(r.total)}`));
        // a strip of 50 cells, each two percent of the inputs: green where they matched, red ink where they differed
        const strip = h('span', 'tr-round__cells'); strip.setAttribute('aria-hidden', 'true');
        const share = r.total ? r.matched / r.total : 0;
        const ok = r.matched >= r.total ? 50 : Math.min(49, Math.floor(share * 50));
        for (let k = 0; k < 50; k++) { const c = h('i'); if (k >= ok) c.dataset.miss = ''; strip.append(c); }
        li.append(strip);
        rl.append(li);
      });
      cols.append(rl);
      const kinds = proof.byKind || {};
      const KN = { observed: ['Values in the sheet', 'The sheet’s own saved inputs'], edge: ['Edge values', 'Minimums, maximums and values at thresholds'], random: ['Random values', 'Spread across each input’s range'] };
      const entries = Object.entries(kinds);
      if (entries.length) {
        const tw = h('div', 'table-wrap'); const tb = h('table', 'cells cells--stack');
        tb.innerHTML = '<thead><tr><th>Kind of input</th><th class="num">Inputs</th><th class="num">Differ</th></tr></thead>';
        const body = h('tbody');
        entries.forEach(([k, v]) => {
          const tr = h('tr'); if (v.mismatched) tr.dataset.state = 'miss';
          const td = (txt, lab, cls) => { const e = h('td', cls, txt); e.dataset.label = lab; return e; };
          const first = td((KN[k] || [k])[0], 'Kind'); if (KN[k]) first.title = KN[k][1];
          tr.append(first, td(nf(v.total), 'Inputs', 'num'), td(nf(v.mismatched), 'Differ', 'num'));
          body.append(tr);
        });
        tb.append(body); tw.append(tb); cols.append(tw);
      }
      s.append(cols);
      s.append(h('p', 'tr-note', `Compared with a tolerance of ${proof.tolerance?.abs ?? 1e-6} absolute or ${proof.tolerance?.rel ?? 1e-9} relative. The sheet is computed by HyperFormula, a spreadsheet engine, not by the model.`));
      if (proof.mismatched > 0 && (proof.cases || []).length) {
        const d = h('details', 'tr-fold'); d.append(h('summary', null, `The first ${nf(Math.min(proof.cases.length, 5))} inputs that differ`));
        const tw = h('div', 'table-wrap'); const tb = h('table', 'cells cells--stack');
        tb.innerHTML = '<thead><tr><th>Result</th><th class="num">Sheet</th><th class="num">Program</th></tr></thead>';
        const body = h('tbody');
        proof.cases.slice(0, 5).forEach((c) => {
          const o = (spec.outputs || []).find((x) => c.expected && c.actual && c.expected[x.name] !== c.actual[x.name]);
          if (!o) return;
          const tr = h('tr'); tr.dataset.state = 'miss';
          const td = (el, lab, cls) => { const e = h('td', cls); e.dataset.label = lab; e.append(el); return e; };
          const rc = h('span'); rc.append(clean(o.label), ' ', cellRef(o.cell, { miss: true }));
          tr.append(td(rc, 'Result'), td(fmtValue(c.expected[o.name], o.unit), 'Sheet', 'num expected'), td(fmtValue(c.actual[o.name], o.unit), 'Program', 'num differs'));
          body.append(tr);
        });
        tb.append(body); tw.append(tb); d.append(tw); s.append(d);
      }
    }

    /* (c) inputs and results map, blocks */
    const mapRows = new Map();
    {
      const s = section('map', 'Inputs and results');
      s.append(h('p', 't-body tr-lead', `Claude found ${nf((spec.inputs || []).length)} inputs and ${nf((spec.outputs || []).length)} results. Each row is a cell in the sheet.`));
      const tw = h('div', 'table-wrap tr-map'); tw.tabIndex = 0; tw.setAttribute('role', 'region'); tw.setAttribute('aria-label', 'Inputs and results'); const tb = h('table', 'cells cells--stack');
      tb.innerHTML = '<thead><tr><th>Cell</th><th>Name</th><th>Unit</th><th>Range</th><th class="num">Value in the sheet</th></tr></thead>';
      const body = h('tbody');
      const group = (t) => { const tr = h('tr', 'group'); const td = h('td', null, t); td.colSpan = 5; tr.append(td); body.append(tr); };
      const row = (f, isIn) => {
        const tr = h('tr'); mapRows.set(f.cell, tr);
        const td = (el, lab, cls) => { const e = h('td', cls); e.dataset.label = lab; e.append(el); return e; };
        const nm = h('span'); nm.append(clean(f.label || f.name), h('code', 'tr-code', f.name));
        const range = isIn ? (f.options ? `${f.options.length} choices` : (f.min != null || f.max != null) ? `${f.min != null ? nf(f.min, 4) : '…'} to ${f.max != null ? nf(f.max, 4) : '…'}` : '—') : '—';
        tr.append(td(cellRef(f.cell), 'Cell'), td(nm, 'Name'), td(f.unit || '—', 'Unit'), td(range, 'Range'), td(isIn ? fmtValue(f.value) : '—', 'Value in the sheet', 'num'));
        body.append(tr);
      };
      group('Inputs'); (spec.inputs || []).forEach((f) => row(f, true));
      group('Results'); (spec.outputs || []).forEach((f) => row(f, false));
      tb.append(body); tw.append(tb); s.append(tw);
      if ((spec.blocks || []).length) {
        s.append(h('h3', 't-h3 tr-sub', 'What the formulas do, block by block'));
        const g = h('div', 'card-grid');
        spec.blocks.forEach((b) => {
          const c = h('article', 'card tr-block');
          c.append(h('h4', 'tr-block__title', clean(b.title)), h('p', 'card__body', clean(b.explanation)));
          if ((b.cells || []).length) { const cl = h('div', 'cluster'); b.cells.slice(0, 8).forEach((a) => cl.append(cellRef(a))); c.append(cl); }
          g.append(c);
        });
        s.append(g);
      }
    }

    /* (d) the program */
    if (run.program) {
      const s = section('program', 'The program');
      s.append(h('p', 't-body tr-lead', 'Plain JavaScript that gives the same results as the sheet. Cell addresses in the comments point back to the sheet.'));
      const prog = h('div', 'program');
      const bar = h('div', 'program__bar'); bar.append(icon('i-api', 'icon icon--sm'), 'calculate.js');
      const cp = button('Copy', 'btn--quiet btn--sm'); cp.prepend(icon('i-copy', 'icon icon--sm')); bar.append(cp);
      fieldCleanups.push(bindCopy(cp, run.program));
      const pre = h('pre', 'tr-pre'); pre.tabIndex = 0; pre.setAttribute('aria-label', 'Program source');
      fieldCleanups.push(renderProgram(pre, run.program, {
        cellHref: (a) => `#cell-${encodeURIComponent(a)}`,
        onCell: (addr) => {
          const tr = mapRows.get(addr);
          if (!tr) { toast('That cell is a constant or a step inside the formulas, not an input or a result.'); return; }
          mapRows.forEach((r) => r.removeAttribute('aria-selected'));
          tr.setAttribute('aria-selected', 'true');
          tr.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
        },
      }));
      prog.append(bar, pre); s.append(prog);
      if (run.programNotes) { const d = h('details', 'tr-fold'); d.append(h('summary', null, 'Notes from Claude on the program'), h('p', 'tr-note', clean(run.programNotes))); s.append(d); }
    }

    /* (e) API */
    {
      const s = section('api', 'API');
      s.append(h('p', 't-body tr-lead', 'Anything that can send a request can use the proved program. Each call is saved with the version that answered it.'));
      const inputs = {}; (spec.inputs || []).forEach((f) => { inputs[f.name] = f.value ?? 0; });
      const body = JSON.stringify({ inputs, version: run.version });
      const curl = `curl -X POST ${location.origin}/api/tools/${encodeURIComponent(id)}/calculate \\\n  -H "content-type: application/json" \\\n  -d '${body.replace(/'/g, "'\\''")}'`;
      const outs = {}; (spec.outputs || []).forEach((f) => { outs[f.name] = 0; });
      const reply = `{\n  "outputs": ${JSON.stringify(outs, null, 4).replace(/\n/g, '\n  ').replace(/: 0/g, ': <number>')},\n  "version": ${run.version},\n  "calcId": <number>\n}`;
      for (const [title, code, doCopy] of [['Request', curl, true], ['Reply', reply, false]]) {
        const p = h('div', 'program tr-api');
        const bar = h('div', 'program__bar'); bar.append(icon('i-api', 'icon icon--sm'), title);
        if (doCopy) { const b = button('Copy', 'btn--quiet btn--sm'); b.prepend(icon('i-copy', 'icon icon--sm')); bar.append(b); fieldCleanups.push(bindCopy(b, code)); }
        const pre = h('pre', 'program__code tr-pre', code); pre.tabIndex = 0; pre.setAttribute('aria-label', title);
        p.append(bar, pre); s.append(p);
      }
    }

    /* (f) the run */
    {
      const s = section('run', 'About this run');
      if (run.source === 'saved') {
        const st = h('p', 'status'); st.dataset.status = 'saved';
        const m = h('span', 'status__mark'); m.append(icon('i-version'));
        st.append(m, h('span', null, `Saved run from ${dateText(run.savedAt || run.createdAt)}. Claude and the proof ran on a real sheet; this page shows the recording.`));
        s.append(st);
      }
      const dl = h('dl', 'tr-facts');
      const fact = (k, v) => { const w = h('div'); w.append(h('dt', null, k), h('dd', null, v)); dl.append(w); };
      fact('Run on', dateText(run.createdAt));
      fact('Cost of the run', run.cost ? `${money(run.cost.usd)}${run.cost.calls ? ` for ${nf(run.cost.calls)} Claude calls` : ''}` : '—');
      fact('Total time', run.timing?.totalMs ? seconds(run.timing.totalMs) : '—');
      const mods = run.models ? Object.entries(run.models).map(([k, v]) => `${k}: ${v}`).join(', ') : '—';
      fact('Models', mods);
      if (run.cost?.inputTokens) fact('Tokens', `${nf(run.cost.inputTokens)} in, ${nf(run.cost.outputTokens)} out`);
      if (run.workbookMeta?.sheets) fact('Workbook', `${nf(run.workbookMeta.sheets.length)} sheets, ${nf(run.workbookMeta.formulaCells ?? 0)} formulas`);
      s.append(dl);
      const stg = run.timing?.stages ? Object.entries(run.timing.stages).filter(([k]) => STAGE_NAMES[k]) : [];
      if (stg.length) {
        const ol = h('ol', 'stages');
        stg.forEach(([k, ms]) => {
          const li = h('li', 'stage'); li.dataset.state = 'done';
          const m = h('span', 'stage__mark'); m.append(icon('i-check'));
          li.append(m, STAGE_NAMES[k], h('span', 'stage__time', seconds(ms)));
          ol.append(li);
        });
        s.append(ol);
      }
    }

    // jump row sits after the form and upload, before the first section
    page.insertBefore(jump, jumpAnchor); jumpAnchor.remove();
    fieldCleanups.push(fadeChipRow(jump));
    cleanups.push(...fieldCleanups);
  }

  load();
  return () => {
    dead = true; clearTimeout(retryTimer); ac.abort();
    cleanups.splice(0).forEach((f) => { try { f(); } catch { /* already gone */ } });
  };
}
