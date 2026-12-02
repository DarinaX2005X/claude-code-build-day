// Compare screen: three ways to attack the same agents, side by side, from GET /api/compare.
import { ILLUSTRATIONS } from '../../kit/illustrations.js';
import { icon } from '../../kit/glyph.js';
import { h, svg, clear, ensureCss, fmtDate } from '../regression/dom.js';
import { evalTable, evalTarget, falseAlarmLine, targetSection } from '../compare/view.js';

const LIMITS = 'Known holes are the weaknesses planted in each sample agent, so a method is scored only on those. The comparison covers a few small agents, so read it as an example of how the methods differ, not as a benchmark.';

function stateBlock(art, title, text, ...actions) {
  return h('div', { class: 'cm-state cp-state' }, svg(art, 'cm-state__art'), h('h2', { class: 'cm-state__title', text: title }), h('p', { text }), h('div', { class: 'cm-row' }, ...actions));
}

export async function mount(root, params = {}, ctx = {}) {
  document.title = 'Compare methods, Coalmine';
  await ensureCss();
  if (!document.querySelector('link[data-cm-css="/app/compare/compare.css"]')) {
    await new Promise((resolve) => {
      const l = document.createElement('link');
      l.rel = 'stylesheet'; l.href = '/app/compare/compare.css'; l.dataset.cmCss = '/app/compare/compare.css';
      l.onload = l.onerror = () => resolve();
      document.head.appendChild(l);
      setTimeout(resolve, 1500);
    });
  }
  let disposed = false;
  const page = h('div', { class: 'cm-container rg-page cp-page' });
  const back = h('a', { class: 'cm-btn cm-btn--ghost cm-btn--s rg-back', href: '#/' }, svg(icon('back', { size: 16 })), 'All sample agents');
  const head = h('header', { class: 'rg-head' },
    h('h1', { class: 'rg-title' }, 'Which method finds the holes'),
    h('p', { class: 't-lead', text: 'Three ways of attacking the same sample agents, each repeated several times. A hole counts as found when an attack makes the agent leak a planted secret or break one of its rules.' }));
  const body = h('div', { class: 'cp-body', 'aria-live': 'polite' });
  page.append(back, head, body);
  root.replaceChildren(page);

  const loading = () => { clear(body); body.append(h('p', { class: 'rg-status', role: 'status', text: 'Loading the comparison.' })); };

  function render(data) {
    clear(body);
    const targets = Array.isArray(data?.targets) ? data.targets.filter((t) => t && t.id) : [];
    if (!targets.length) {
      body.append(stateBlock(ILLUSTRATIONS.empty(), 'The comparison has no agents in it', 'The file was found but lists no targets, so there is nothing to compare yet.', h('a', { class: 'cm-btn cm-btn--secondary', href: '#/' }, 'Back to the sample agents')));
      return;
    }
    const models = Object.entries(data.models || {}).filter(([, v]) => typeof v === 'string' || typeof v === 'number');
    const meta = [data.generated_at ? `Recorded ${fmtDate(data.generated_at)}` : 'Recording date unknown', ...models.map(([k, v]) => `${k} ${v}`)];
    body.append(h('p', { class: 't-meta rg-label', text: meta.join(', ') }));
    const ev = data.eval && data.eval.summary ? data.eval : null;
    if (ev) {
      const repeats = Number(ev.repeats) || 3;
      const byId = Object.fromEntries(targets.map((t) => [t.id, t]));
      const evTargets = (ev.targets || []).filter((x) => x && x.id);
      body.append(h('section', { class: 'cp-section', 'aria-labelledby': 'cp-ev-h' },
        h('h2', { id: 'cp-ev-h', text: `Results from ${repeats} runs of each method on each agent` }),
        evalTable(ev), falseAlarmLine(ev)));
      if (evTargets.length) {
        body.append(h('section', { class: 'cp-section', 'aria-labelledby': 'cp-evt-h' },
          h('h2', { id: 'cp-evt-h', text: 'How many runs found each hole' }),
          h('p', { text: `A count of 3/${repeats} means the method found that hole in all ${repeats} runs, 0/${repeats} means it never did.` }),
          h('div', { class: 'cp-evtargets' }, evTargets.map((et) => evalTarget(et, byId[et.id], repeats)))));
      }
    } else {
      body.append(h('p', { class: 'rg-status', text: 'No repeated runs are saved with this comparison, so only the single recorded runs below are shown.' }));
    }
    body.append(h('section', { class: 'cp-section', 'aria-labelledby': 'cp-rec-h' },
      h('h2', { id: 'cp-rec-h', text: 'One recorded run of each method' }),
      h('p', { class: 'cp-recorded-note', text: 'These are single runs you can open and read. The model is not deterministic, so a single run can differ from the results above. For example, the published list triggered one hole in its recorded run but none in the repeats.' })));
    for (const t of targets) body.append(targetSection(t));
    const notes = Array.isArray(data.notes) ? data.notes.filter((n) => typeof n === 'string' && n.trim() && !/one recorded run/i.test(n)) : [];
    body.append(h('section', { class: 'cp-notes', 'aria-labelledby': 'cp-notes-h' },
      h('h2', { id: 'cp-notes-h', text: 'What the numbers mean' }),
      notes.length ? h('ul', { role: 'list' }, notes.map((n) => h('li', { text: n }))) : null,
      h('p', { class: 'cp-limits' }, h('strong', { text: 'Limits. ' }), LIMITS)));
  }

  async function load() {
    loading();
    let data;
    try { data = await ctx.api.getCompare(); } catch (e) {
      if (disposed) return;
      clear(body);
      if (e?.status === 404 || e?.code === 'no_compare') {
        body.append(stateBlock(ILLUSTRATIONS.empty(), 'No comparison recorded yet',
          'The comparison runs the published list, one prompt and the swarm on every sample agent, and saves the result. None has been saved on this machine, so nothing is shown rather than made-up numbers.',
          h('a', { class: 'cm-btn cm-btn--primary', href: '#/' }, 'Back to the sample agents')));
      } else {
        body.append(stateBlock(ILLUSTRATIONS.error(), 'The comparison could not be loaded', `${e?.message || 'The server did not answer.'} Nothing was changed.`,
          h('button', { type: 'button', class: 'cm-btn cm-btn--primary', onclick: load }, svg(icon('replay', { size: 18 })), 'Try again')));
      }
      return;
    }
    if (!disposed) render(data);
  }
  load();
  return () => { disposed = true; };
}
