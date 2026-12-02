// Team form: /t/:id. What a colleague or customer uses instead of the spreadsheet.
// Inputs with units and ranges, results that update while typing, every calculation saved with its version.
import { getTool, getVersion, calculate, getCalculations } from '/api.js';
import { cellRefHTML, mountSelection } from '/kit/ui.js';
import { ill } from '/kit/illustrations.js';
import { ensureCss, h, icon, clean, nf, money, dateText } from '/screens/tool.js';

const DEBOUNCE = 350, TIMEOUT = 15000;
const withTimeout = (p, ms) => new Promise((res, rej) => {
  const t = setTimeout(() => rej(Object.assign(new Error('timeout'), { userMessage: 'The calculation took too long. Try again.' })), ms);
  p.then((v) => { clearTimeout(t); res(v); }, (e) => { clearTimeout(t); rej(e); });
});

const isMoney = (u) => /^usd\b|^\$/i.test(u || '');
const perOf = (u) => (/^usd\/(.+)/i.exec(u || '') || [])[1];
const fmtOut = (v, unit) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return v == null ? '—' : String(v);
  if (isMoney(unit)) return money(v);
  if (unit === '%') return `${nf(v, 2)}%`;
  return nf(v, 4);
};
const outUnit = (u) => (!u || isMoney(u) || u === '%' ? '' : u);
const optValue = (o) => (o && typeof o === 'object' ? o.value : o);
const optLabel = (o) => clean(o && typeof o === 'object' ? o.label ?? o.value : o);

// A percent input holds a fraction in the sheet (0.18) and is typed as 18.
const asPercent = (f) => f.kind === 'percent' && Math.abs(Number(f.value) || 0) <= 1 && (f.max == null || f.max <= 1);

function rangeText(f, pc) {
  const k = f.kind;
  const sc = pc ? 100 : 1;
  const lo = f.min != null ? nf(f.min * sc, 4) : null, hi = f.max != null ? nf(f.max * sc, 4) : null;
  const what = k === 'integer' ? 'Whole number' : 'Number';
  if (lo != null && hi != null) return `${what} from ${lo} to ${hi}`;
  if (lo != null) return `${what}, ${lo} or more`;
  if (hi != null) return `${what}, ${hi} or less`;
  return what;
}

export function mount(root, { params, query, navigate }) {
  ensureCss('form');
  const id = params.id;
  const cleanups = [mountSelection()];
  const ac = new AbortController();
  let dead = false, timer = 0, seq = 0, lastGood = null;
  const page = h('div', 'fm');
  root.replaceChildren(page);

  const nav = (e) => {
    const a = e.target.closest('a[data-nav]');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault(); navigate(a.getAttribute('href'));
  };
  page.addEventListener('click', nav);
  cleanups.push(() => page.removeEventListener('click', nav));

  function stateView(art, title, text, retry) {
    page.replaceChildren();
    const s = h('div', 'state fm-state'); const a = h('div', 'state__art'); a.innerHTML = ill[art]();
    s.append(a, h('p', 'state__title', title), h('p', 'state__text', text));
    if (retry) { const c = h('div', 'cluster'); const b = h('button', 'btn btn--primary', 'Try again'); b.type = 'button'; b.addEventListener('click', retry); c.append(b); s.append(c); }
    page.append(s);
  }

  async function load() {
    if (dead) return;
    page.replaceChildren();
    const sk = h('div', 'fm-skel'); sk.setAttribute('aria-busy', 'true');
    for (const [w, ht] of [['60%', 36], ['100%', 56], ['100%', 56], ['100%', 56]]) { const k = h('div', 'skeleton'); k.style.width = w; k.style.height = `${ht}px`; sk.append(k); }
    sk.append(h('span', 'visually-hidden', 'Loading the form'));
    page.append(sk);
    try {
      const tool = await getTool(id, { signal: ac.signal });
      if (dead) return;
      const versions = tool.versions || [];
      const proved = versions.filter((v) => v.status === 'proved' || v.status === 'partial');
      const want = Number(query && query.v) || tool.latestProvedVersion || proved[proved.length - 1]?.version || tool.latestVersion;
      if (!want) return stateView('empty', 'This form is not ready yet', 'The sheet behind it is still being checked. Try again in a minute.', load);
      const run = await getVersion(id, want, { signal: ac.signal });
      if (dead) return;
      if (!run.spec || !(run.spec.inputs || []).length || run.status === 'failed') return stateView('error', 'This form is not available', 'The sheet behind it could not be checked, so it does not give answers. Ask its owner to upload it again.');
      build(tool, run);
    } catch (e) {
      if (dead || (e && e.name === 'AbortError')) return;
      if (e && (e.status === 404 || /no such|not found/i.test(e.message || ''))) return stateView('notFound', 'No form at this address', 'The link may be from a version that was replaced. Ask for the current link.');
      stateView('error', 'The form did not load', (e && e.userMessage) || 'Check your connection and try again.', load);
    }
  }

  function build(tool, run) {
    page.replaceChildren();
    const spec = run.spec, proof = run.proof;
    const partial = run.status === 'partial' || (proof && (proof.mismatched > 0 || proof.unsupported > 0));
    const fields = spec.inputs.map((f) => ({ f, pc: asPercent(f), el: null, input: null, err: null, value: f.value }));
    const byName = new Map(fields.map((x) => [x.f.name, x]));

    /* header */
    const head = h('header', 'fm-head');
    head.append(h('h1', null, clean(spec.title || tool.name || 'Calculator')));
    if (spec.summary) head.append(h('p', 'fm-summary', clean(spec.summary)));
    page.append(head);

    const layout = h('div', 'fm-layout'); page.append(layout);

    /* inputs */
    const form = h('form', 'fm-form'); form.noValidate = true; form.setAttribute('aria-label', 'Inputs');
    form.addEventListener('submit', (e) => { e.preventDefault(); schedule(0); });
    const grid = h('div', 'fm-fields'); form.append(grid);
    const uid = Math.random().toString(36).slice(2, 7);
    fields.forEach((x, n) => {
      const f = x.f; const fid = `fm-${uid}-${n}`;
      const wrap = h('div', 'field'); wrap.dataset.cell = f.cell;
      const top = h('div', 'field__top');
      const lab = h('label', 'field__label', clean(f.label || f.name)); lab.htmlFor = fid;
      const cr = h('span'); cr.innerHTML = cellRefHTML(f.cell).replace('class="cell-ref"', 'class="cell-ref field__cell"'); // kit escapes the address
      top.append(lab, cr.firstChild); wrap.append(top);
      let ctl;
      if (f.kind === 'choice' && Array.isArray(f.options)) {
        ctl = h('select', 'select'); ctl.id = fid;
        f.options.forEach((o) => { const op = h('option', null, optLabel(o)); op.value = String(optValue(o)); ctl.append(op); });
        ctl.value = String(f.value ?? optValue(f.options[0]));
        wrap.append(ctl);
      } else {
        const ui = h('div', 'unit-input');
        ctl = h('input'); ctl.id = fid;
        const text = f.kind === 'text';
        ctl.type = 'text'; if (!text) ctl.inputMode = f.kind === 'integer' ? 'numeric' : 'decimal';
        ctl.autocomplete = 'off'; ctl.spellcheck = false;
        const v = x.pc ? (Number(f.value) || 0) * 100 : f.value;
        ctl.value = v == null ? '' : (typeof v === 'number' ? String(Math.round(v * 1e6) / 1e6) : String(v));
        const unit = x.pc ? '%' : f.unit;
        if (isMoney(unit)) ui.append(h('span', 'unit-input__unit', '$'), ctl);
        else if (unit && !text) ui.append(ctl, h('span', 'unit-input__unit', clean(unit)));
        else ui.append(ctl);
        wrap.append(ui);
      }
      const hint = h('p', 'field__hint');
      hint.id = `${fid}-hint`;
      if (f.kind !== 'choice' && f.kind !== 'text') hint.textContent = rangeText(f, x.pc) + (perOf(f.unit) ? `, per ${perOf(f.unit)}` : '');
      if (hint.textContent) wrap.append(hint);
      const err = h('p', 'field__error'); err.id = `${fid}-err`; err.hidden = true; err.setAttribute('role', 'alert');
      wrap.append(err);
      ctl.setAttribute('aria-describedby', `${hint.textContent ? hint.id + ' ' : ''}${err.id}`);
      x.el = wrap; x.input = ctl; x.err = err;
      const on = () => { validate(x); schedule(DEBOUNCE); };
      ctl.addEventListener('input', on); ctl.addEventListener('change', on);
      cleanups.push(() => { ctl.removeEventListener('input', on); ctl.removeEventListener('change', on); });
      grid.append(wrap);
    });
    layout.append(form);

    /* results */
    const side = h('aside', 'fm-side'); side.setAttribute('aria-label', 'Results');
    const res = h('section', 'fm-results'); res.setAttribute('aria-labelledby', 'fm-res-h');
    const rh = h('h2', 't-h3', 'Result'); rh.id = 'fm-res-h';
    const list = h('dl', 'fm-out');
    const rows = (spec.outputs || []).map((o, i) => {
      const w = h('div', i === 0 ? 'fm-out__row fm-out__row--main' : 'fm-out__row');
      const dt = h('dt', null, clean(o.label || o.name)); const dd = h('dd', null, '—');
      if (outUnit(o.unit)) dd.dataset.unit = clean(outUnit(o.unit));
      w.append(dt, dd); list.append(w);
      return { o, dd };
    });
    const live = h('p', 'fm-live'); live.setAttribute('role', 'status'); live.setAttribute('aria-live', 'polite');
    const failLine = h('div', 'fm-fail'); failLine.hidden = true; failLine.setAttribute('role', 'alert');
    const failText = h('span'); const retry = h('button', 'btn btn--secondary btn--sm', 'Retry'); retry.type = 'button';
    failLine.append(icon('i-alert'), failText, retry);
    retry.addEventListener('click', () => schedule(0));
    const proofLine = h('p', 'status fm-proof'); proofLine.dataset.status = partial ? 'partial' : 'proved';
    const pm = h('span', 'status__mark'); pm.append(icon(partial ? 'i-differs' : 'i-equals'));
    const pt = h('span');
    if (proof) {
      pt.append(partial ? `Matches the sheet on ${nf(proof.matched)} of ${nf(proof.total)} test inputs. ` : 'Matches the sheet on ');
      if (!partial) pt.append(h('strong', null, `${nf(proof.matched)} of ${nf(proof.total)}`), ' test inputs. ');
    } else pt.append('Not checked against the sheet. ');
    const verEl = h('span', 'fm-ver', `Sheet version ${run.version}`); pt.append(verEl);
    proofLine.append(pm, pt);
    res.append(rh, list, failLine, live, proofLine);
    side.append(res);

    const hist = h('section', 'fm-hist'); hist.hidden = true; hist.setAttribute('aria-labelledby', 'fm-hist-h');
    const hh = h('h2', 't-h3', 'Recent calculations'); hh.id = 'fm-hist-h';
    const hl = h('ol', 'fm-hist__list'); hist.append(hh, hl);
    side.append(hist);
    layout.append(side);

    /* mobile result bar: the main result stays in view while typing */
    const bar = h('div', 'fm-bar'); bar.setAttribute('aria-hidden', 'true');
    const barL = h('span', 'fm-bar__label', clean(spec.outputs?.[0]?.label || 'Result')); const barV = h('strong', 'fm-bar__value', '—');
    bar.append(barL, barV); page.append(bar);

    const foot = h('p', 'fm-foot');
    const fl = h('a', 'link', 'Owner report'); fl.href = `/tool/${encodeURIComponent(id)}`; fl.dataset.nav = '';
    foot.append(`Built from ${clean(run.workbookMeta?.fileName || tool.fileName || 'a spreadsheet')}. `, fl);
    page.append(foot);

    /* validation */
    function parse(x) {
      const f = x.f, raw = x.input.value.trim();
      if (f.kind === 'choice') return { ok: true, v: (f.options.find((o) => String(optValue(o)) === x.input.value) !== undefined) ? optValue(f.options.find((o) => String(optValue(o)) === x.input.value)) : x.input.value };
      if (f.kind === 'text') return { ok: true, v: x.input.value };
      if (!raw) return { ok: false, msg: 'Enter a number.' };
      const s = raw.replace(/[,\s$]/g, '').replace(/%$/, '');
      if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return { ok: false, msg: 'Use digits only, for example 1250 or 9.85.' };
      let n = Number(s);
      if (f.kind === 'integer' && !Number.isInteger(n)) return { ok: false, msg: 'Enter a whole number.' };
      if (x.pc) n /= 100;
      const sc = x.pc ? 100 : 1;
      if ((f.min != null && n < f.min - 1e-12) || (f.max != null && n > f.max + 1e-12)) {
        const lo = f.min != null ? nf(f.min * sc, 4) : null, hi = f.max != null ? nf(f.max * sc, 4) : null;
        return { ok: false, msg: lo != null && hi != null ? `Enter a value from ${lo} to ${hi}.` : lo != null ? `Enter ${lo} or more.` : `Enter ${hi} or less.` };
      }
      return { ok: true, v: x.pc ? Math.round(n * 1e10) / 1e10 : n };
    }
    function validate(x) {
      const r = parse(x);
      if (r.ok) { x.input.removeAttribute('aria-invalid'); x.err.hidden = true; x.err.replaceChildren(); }
      else {
        x.input.setAttribute('aria-invalid', 'true');
        x.err.replaceChildren(icon('i-alert'), r.msg); x.err.hidden = false;
      }
      return r;
    }

    /* calculate */
    const flash = (el) => { el.classList.remove('is-new'); void el.offsetWidth; el.classList.add('is-new'); };
    function setBusy(b) { res.setAttribute('aria-busy', String(b)); }
    function showOutputs(outs) {
      rows.forEach(({ o, dd }, i) => {
        const t = fmtOut(outs[o.name], o.unit);
        if (dd.textContent !== t) { dd.textContent = t; flash(dd); }
        if (i === 0) barV.textContent = t;
      });
    }
    function schedule(ms) {
      clearTimeout(timer);
      timer = setTimeout(run_, ms);
    }
    async function run_() {
      if (dead) return;
      const inputs = {}; let firstBad = null;
      for (const x of fields) {
        const r = validate(x);
        if (!r.ok) firstBad = firstBad || x; else inputs[x.f.name] = r.v;
      }
      if (firstBad) {
        failLine.hidden = true; res.dataset.stale = '';
        live.textContent = 'Fix the highlighted field to see the result.';
        return;
      }
      delete res.dataset.stale;
      const my = ++seq;
      setBusy(true); live.textContent = 'Calculating';
      try {
        const r = await withTimeout(calculate(id, inputs, run.version), TIMEOUT);
        if (dead || my !== seq) return;
        failLine.hidden = true; setBusy(false);
        showOutputs(r.outputs || {});
        lastGood = { inputs, outputs: r.outputs };
        live.textContent = `Saved as calc ${/^\d+$/.test(String(r.calcId)) ? '#' : ''}${r.calcId} · version ${r.version ?? run.version}`;
        pushHistory({ id: r.calcId, version: r.version ?? run.version, inputs, outputs: r.outputs, at: new Date().toISOString() });
      } catch (e) {
        if (dead || my !== seq) return;
        setBusy(false);
        failText.textContent = (e && e.userMessage) || 'The calculation did not finish. Your numbers are still here.';
        failLine.hidden = false; live.textContent = '';
        res.dataset.stale = '';
      }
    }

    /* history */
    const shownCalcs = [];
    function histItem(c) {
      const li = h('li', 'fm-hist__item');
      const main = spec.outputs?.[0];
      const t = h('span', 'fm-hist__t');
      t.append(h('strong', null, `Calc ${/^\d+$/.test(String(c.id)) ? '#' : ''}${c.id}`), ` · version ${c.version}`);
      const v = c.outputs && main ? fmtOut(c.outputs[main.name], main.unit) : '';
      const d = h('span', 'fm-hist__v', [v, c.at ? new Date(c.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : ''].filter(Boolean).join(' · '));
      const b = h('button', 'btn btn--quiet btn--sm', 'Use these inputs'); b.type = 'button';
      b.addEventListener('click', () => {
        for (const [name, val] of Object.entries(c.inputs || {})) {
          const x = byName.get(name); if (!x) continue;
          x.input.value = x.pc ? String(Math.round(val * 1e8) / 1e6) : String(val);
          validate(x);
        }
        schedule(0);
      });
      li.append(t, d, b);
      return li;
    }
    function pushHistory(c) {
      if (shownCalcs[0] && JSON.stringify(shownCalcs[0].inputs) === JSON.stringify(c.inputs) && shownCalcs[0].id === c.id) return;
      shownCalcs.unshift(c); shownCalcs.length = Math.min(shownCalcs.length, 5);
      hl.replaceChildren(...shownCalcs.map(histItem)); hist.hidden = false;
    }
    getCalculations(id, { signal: ac.signal }).then((r) => {
      if (dead) return;
      const arr = (Array.isArray(r) ? r : r?.calculations || []).slice(0, 5);
      if (!arr.length) return;
      const norm = arr.map((c) => ({ id: c.id ?? c.calcId, version: c.version, inputs: c.inputs, outputs: c.outputs, at: c.createdAt || c.at }));
      // calculations made in this visit are already in the list
      norm.forEach((c) => { if (!shownCalcs.some((s) => s.id === c.id)) shownCalcs.push(c); });
      shownCalcs.sort((a, b) => (b.id || 0) - (a.id || 0)); shownCalcs.length = Math.min(shownCalcs.length, 5);
      hl.replaceChildren(...shownCalcs.map(histItem)); hist.hidden = false;
    }).catch(() => { /* history is a convenience; the form works without it */ });

    schedule(0);
  }

  load();
  return () => {
    dead = true; clearTimeout(timer); ac.abort();
    cleanups.splice(0).forEach((f) => { try { f(); } catch { /* already gone */ } });
  };
}
