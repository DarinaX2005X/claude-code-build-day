// Versions: /tool/:id/versions. Every version with its proof, and what changed between the latest two.
import { getTool, getVersion } from '/api.js';
import { mountSelection } from '/kit/ui.js';
import { ill } from '/kit/illustrations.js';
import { ensureCss, h, icon, cellRef, clean, nf, pct, dateText, mountUploader } from '/screens/tool.js';

const STATUS = {
  proved: ['proved', 'i-equals', 'Proved'],
  partial: ['partial', 'i-differs', 'Partly proved'],
  failed: ['failed', 'i-alert', 'Not checked'],
};
const delta = (n) => (Number.isFinite(n) ? `${n > 0 ? '+' : n < 0 ? '−' : ''}${nf(Math.abs(n), Math.abs(n) >= 100 ? 0 : Math.abs(n) >= 1 ? 2 : 4)}` : '—');
const labelOf = (list, name) => clean((list || []).find((x) => x.name === name)?.label || name);

export function mount(root, { params, navigate }) {
  ensureCss('tool'); ensureCss('versions');
  const id = params.id;
  const cleanups = [mountSelection()];
  const ac = new AbortController();
  let dead = false;
  const page = h('div', 'container vr');
  root.replaceChildren(page);

  const nav = (e) => {
    const a = e.target.closest('a[data-nav]');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault(); navigate(a.getAttribute('href'));
  };
  page.addEventListener('click', nav);
  cleanups.push(() => page.removeEventListener('click', nav));
  const navLink = (href, cls, text) => { const a = h('a', cls, text); a.href = href; a.dataset.nav = ''; return a; };
  const tBtn = (text, cls, fn) => { const b = h('button', `btn ${cls}`, text); b.type = 'button'; b.addEventListener('click', fn); return b; };

  function stateView(art, title, text, actions = []) {
    page.replaceChildren();
    const s = h('div', 'state vr-state'); const a = h('div', 'state__art'); a.innerHTML = ill[art]();
    s.append(a, h('p', 'state__title', title), h('p', 'state__text', text));
    if (actions.length) { const c = h('div', 'cluster'); actions.forEach((x) => c.append(x)); s.append(c); }
    page.append(s);
  }

  async function load() {
    if (dead) return;
    page.replaceChildren();
    const sk = h('div', 'tr-skel'); sk.setAttribute('aria-busy', 'true');
    for (const [w, ht] of [['40%', 40], ['100%', 56], ['100%', 56]]) { const k = h('div', 'skeleton'); k.style.width = w; k.style.height = `${ht}px`; sk.append(k); }
    sk.append(h('span', 'visually-hidden', 'Loading versions')); page.append(sk);
    try {
      const tool = await getTool(id, { signal: ac.signal });
      if (dead) return;
      const versions = (tool.versions || []).slice().sort((a, b) => b.version - a.version);
      if (!versions.length) return stateView('empty', 'No versions yet', 'The first version of this sheet is not ready.', [navLink(`/tool/${encodeURIComponent(id)}`, 'btn btn--primary', 'Open the report')]);
      const [a, b] = versions; // newest, previous
      const [latest, prev] = await Promise.all([
        getVersion(id, a.version, { signal: ac.signal }),
        b ? getVersion(id, b.version, { signal: ac.signal }).catch(() => null) : null,
      ]);
      if (dead) return;
      render(tool, versions, latest, prev);
    } catch (e) {
      if (dead || (e && e.name === 'AbortError')) return;
      if (e && (e.status === 404 || /no such|not found/i.test(e.message || ''))) return stateView('notFound', 'No tool at this address', 'The link may be from a version that was replaced.', [navLink('/', 'btn btn--primary', 'Back to your tools')]);
      stateView('error', 'Versions did not load', (e && e.userMessage) || 'Your sheet is saved. Try again in a moment.', [tBtn('Try again', 'btn--primary', load)]);
    }
  }

  function render(tool, versions, latest, prev) {
    page.replaceChildren();
    const spec = latest.spec || { inputs: [], outputs: [] };
    const head = h('header', 'tr-head');
    const back = navLink(`/tool/${encodeURIComponent(id)}`, 'btn btn--quiet btn--sm tr-back', 'Back to the report');
    back.prepend(icon('i-back', 'icon icon--sm'));
    head.append(back, h('h1', null, 'Versions'), h('p', 'tr-summary', clean(spec.title || tool.name || '')));
    const upSlot = h('div', 'tr-uploader');
    cleanups.push(mountUploader(upSlot, { toolId: id, navigate, text: 'Upload a new version', cls: 'btn--primary' }));
    head.append(upSlot);
    page.append(head);

    if (versions.length < 2) {
      const s = h('div', 'state vr-state'); const a = h('div', 'state__art'); a.innerHTML = ill.empty();
      s.append(a, h('p', 'state__title', 'This is the first version'), h('p', 'state__text', 'Upload the next version of the sheet. Tieout proves it again and shows what changed in the results.'));
      page.append(s);
    }

    /* change between the latest two */
    if (versions.length >= 2) {
      const d = latest.diff;
      const s = h('section', 'vr-change'); s.setAttribute('aria-labelledby', 'vr-change-h');
      const hd = h('h2', 't-h2', `Version ${versions[1].version} to version ${versions[0].version}`); hd.id = 'vr-change-h';
      s.append(hd);
      if (!d) {
        s.append(h('p', 't-body tr-lead', `No behaviour comparison was saved for version ${versions[0].version}.`));
      } else {
        const vs = (v) => { const r = (versions.find((x) => x.version === v) || {}); return r; };
        const nCmp = Object.keys(d.perOutput || {}).length;
        const wasIds = new Set(((prev && prev.issues) || []).filter((i) => i.verdict !== 'intentional').map((i) => i.id));
        const nowIds = new Set((latest.issues || []).map((i) => i.id));
        const nFixed = [...wasIds].filter((x) => !nowIds.has(x)).length;
        const headText = !nCmp && nFixed ? `Version ${versions[0].version} fixes ${nFixed === 1 ? 'an error' : `${nFixed} errors`} in the sheet` : clean(d.headline || 'No change in the results');
        const hl = h('p', 'vr-headline', headText);
        s.append(hl);
        const strip = h('div', 'vr-strip');
        const fig = (num, lab) => { const f = h('div', 'vr-fig'); const lead = h('span', 'vr-fig__dots'); lead.setAttribute('aria-hidden', 'true'); f.append(h('span', 'vr-fig__l', lab), lead, h('span', 'vr-fig__n', num)); return f; };
        strip.append(fig(nf(d.total), 'same inputs run through both versions'));
        if (nCmp) strip.append(fig(d.changedShare != null ? pct(d.changedShare) : '—', 'of them gave a different result'));
        strip.append(fig(`${nf(vs(versions[0].version).proof?.matched ?? 0)} of ${nf(vs(versions[0].version).proof?.total ?? 0)}`, `inputs where version ${versions[0].version} matches the sheet`));
        s.append(strip);
        const entries = Object.entries(d.perOutput || {});
        if (entries.length) {
          const tw = h('div', 'table-wrap'); const tb = h('table', 'cells cells--stack');
          tb.innerHTML = '<thead><tr><th>Result</th><th class="num">Changed for</th><th class="num">Average change</th><th class="num">Largest change</th></tr></thead>';
          const body = h('tbody');
          entries.sort((x, y) => y[1].changedShare - x[1].changedShare).forEach(([name, p]) => {
            const tr = h('tr'); if (p.changedShare > 0) tr.dataset.state = 'miss';
            const td = (t, lab, cls) => { const e = h('td', cls, t); e.dataset.label = lab; return e; };
            tr.append(td(labelOf((prev && prev.spec ? prev.spec.outputs : []).concat(spec.outputs), name), 'Result'), td(`${pct(p.changedShare)} of inputs`, 'Changed for', 'num'), td(delta(p.meanDelta), 'Average change', 'num'), td(delta(p.maxDelta), 'Largest change', 'num'));
            body.append(tr);
          });
          tb.append(body); tw.append(tb); s.append(tw);
        }

        if ((d.segments || []).length) {
          s.append(h('h3', 't-h3 vr-sub', 'Where it changed'));
          const ul = h('ul', 'vr-seg');
          d.segments.forEach((g) => {
            const li = h('li', 'vr-seg__item');
            const [lo, hi] = g.range || [];
            const nm = labelOf((prev && prev.spec ? prev.spec.inputs : []).concat(spec.inputs), g.input);
            const where = lo != null && hi != null ? `${nm} from ${nf(lo, 4)} to ${nf(hi, 4)}` : nm;
            li.append(h('span', 'vr-seg__where', where), h('span', 'vr-seg__n', `${pct(g.changedShare)} changed`));
            const bar = h('span', 'tr-round__bar'); const f = h('span'); f.style.width = `${Math.min(1, g.changedShare) * 100}%`; bar.append(f); li.append(bar);
            ul.append(li);
          });
          s.append(ul);
        }
        const specPrev = prev && prev.spec ? prev.spec : { inputs: [], outputs: [] };
        const names = (list, from) => (list || []).map((n) => labelOf(from.inputs.concat(from.outputs), n));
        const lists = [
          ['Results only in version ' + versions[0].version, names(d.outputsAdded, spec)],
          ['Results only in version ' + versions[1].version, names(d.outputsRemoved, specPrev)],
          ['Inputs only in version ' + versions[0].version, names(d.inputsAdded, spec)],
          ['Inputs only in version ' + versions[1].version, names(d.inputsRemoved, specPrev)],
        ].filter(([, l]) => l.length);
        if (lists.length) {
          if (!nCmp) s.append(h('p', 't-body tr-lead', 'The two versions name their results differently, so Tieout cannot compare them one by one. Open each report to read what it calculates.'));
          const grid = h('div', 'vr-names');
          lists.forEach(([t, l]) => {
            const box = h('div', 'vr-names__box'); box.append(h('h3', 't-small vr-names__t', t));
            const ul = h('ul', 'vr-names__list'); l.slice(0, 8).forEach((x) => ul.append(h('li', null, x)));
            if (l.length > 8) ul.append(h('li', 'tr-note', `and ${nf(l.length - 8)} more`));
            box.append(ul); grid.append(box);
          });
          s.append(grid);
        }
      }

      /* errors fixed and new */
      if (prev) {
        const was = new Map((prev.issues || []).map((i) => [i.id, i]));
        const now = new Map((latest.issues || []).map((i) => [i.id, i]));
        const fixed = [...was.values()].filter((i) => !now.has(i.id) && i.verdict !== 'intentional');
        const fresh = [...now.values()].filter((i) => !was.has(i.id) && i.verdict !== 'intentional');
        const grp = (title, list, kind) => {
          const w = h('div', 'vr-issues'); w.append(h('h3', 't-h3', `${title} (${nf(list.length)})`));
          if (!list.length) { w.append(h('p', 'tr-note', kind === 'fixed' ? 'No error from the earlier version was removed.' : 'No new error was found.')); return w; }
          const ul = h('ul', 'vr-issue-list');
          list.slice(0, 8).forEach((i) => {
            const li = h('li', 'vr-issue'); li.dataset.kind = kind;
            const top = h('span', 'vr-issue__top'); top.append(icon(kind === 'fixed' ? 'i-check' : 'i-alert'), cellRef(i.cell, { miss: kind === 'new' }));
            li.append(top, h('span', 'vr-issue__title', clean(i.title || i.why || i.evidence)));
            if (i.why && i.title) li.append(h('span', 'tr-note', clean(i.why)));
            ul.append(li);
          });
          w.append(ul);
          if (list.length > 8) w.append(h('p', 'tr-note', `and ${nf(list.length - 8)} more in the report`));
          return w;
        };
        const two = h('div', 'tr-two vr-issues-row');
        two.append(grp('Fixed in this version', fixed, 'fixed'), grp('New in this version', fresh, 'new'));
        s.append(two);
      }
      page.append(s);
    }

    /* the list */
    const sec = h('section', 'vr-list'); sec.setAttribute('aria-labelledby', 'vr-list-h');
    const lh = h('h2', 't-h2', 'All versions'); lh.id = 'vr-list-h'; sec.append(lh);
    const tw = h('div', 'table-wrap'); const tb = h('table', 'cells cells--stack');
    tb.innerHTML = '<thead><tr><th>Version</th><th>Date</th><th>Status</th><th class="num">Proof</th><th class="num">Errors found</th></tr></thead>';
    const body = h('tbody');
    versions.forEach((v, n) => {
      const tr = h('tr'); if (n === 0) tr.setAttribute('aria-selected', 'true');
      const td = (el, lab, cls) => { const e = h('td', cls); e.dataset.label = lab; e.append(el); return e; };
      const a = navLink(`/tool/${encodeURIComponent(id)}?v=${v.version}`, 'link', `Version ${v.version}`);
      const vc = h('span', 'vr-ver'); vc.append(a); if (n === 0) vc.append(h('span', 'chip chip--output vr-latest', 'Latest'));
      if (v.source === 'saved') vc.append(h('span', 'chip chip--input vr-latest', 'Saved run'));
      const [st, ic, word] = STATUS[v.status] || STATUS.failed;
      const stEl = h('span', 'status'); stEl.dataset.status = st;
      const mk = h('span', 'status__mark'); mk.append(icon(ic)); stEl.append(mk, h('span', null, word));
      tr.append(
        td(vc, 'Version'),
        td(dateText(v.createdAt), 'Date'),
        td(stEl, 'Status'),
        td(v.proof ? `${nf(v.proof.matched)} of ${nf(v.proof.total)}` : '—', 'Proof', 'num'),
        td(v.issues != null ? nf(v.issues) : '—', 'Errors found', 'num'),
      );
      body.append(tr);
    });
    tb.append(body); tw.append(tb); sec.append(tw);
    page.append(sec);
  }

  load();
  return () => {
    dead = true; ac.abort();
    cleanups.splice(0).forEach((f) => { try { f(); } catch { /* already gone */ } });
  };
}
