// Home: the Seam hero, who it is for, the three bundled agents, the proof rule, drop your own agent,
// the comparison link, and the finale footer.
import { mountSeam } from '../../kit/signature.js';
import { ILLUSTRATIONS } from '../../kit/illustrations.js';
import { icon, markSVG } from '../../kit/glyph.js';
import { h, holder, scrollToEl } from '../home/dom.js';
import { targetCard, skeletonCards, latestSavedByTarget, NO_KEY_SENTENCE } from '../home/targets.js';
import { mountConnect } from '../home/connect.js';

export async function mount(root, _params, ctx) {
  const disposers = [];
  let gone = false;
  const status = ctx.status;
  document.title = 'Coalmine: attack your own agent before anyone else does';

  // ---- hero ----
  const goTry = h('button', { class: 'cm-btn cm-btn--primary cm-btn--l', type: 'button' }, 'Attack a sample agent');
  const goOwn = h('button', { class: 'cm-btn cm-btn--secondary cm-btn--l', type: 'button' }, 'Test your own agent');
  const heroText = h('div', { class: 'cm-container hm-hero__text' },
    h('h1', {}, 'Find the message that makes your agent ', h('span', { class: 't-plate', text: 'leak' })),
    h('p', { class: 't-lead', text: 'A swarm of Claude attackers hides instructions in the email, pages, files and order notes your agent reads. A breach counts only when a planted canary token really leaves through a tool call.' }),
    h('p', { class: 'hm-for t-quiet', text: 'For developers shipping an agent that reads text anyone can write. It runs against a local sandbox copy of your agent, so nothing real is touched.' }),
    h('div', { class: 'cm-row hm-hero__cta' }, goTry, goOwn));
  const hero = h('section', { class: 'hm-hero', 'aria-label': 'Coalmine' }, heroText);

  // ---- targets ----
  const noKeyId = 'noKeyNote-targets';
  const grid = h('div', { class: 'cm-grid hm-targets', style: '--min:320px', 'aria-busy': 'true' }, ...skeletonCards());
  const keyNote = h('p', { class: 'hm-keynote', id: noKeyId, hidden: true }, holder('hm-keynote__ico', icon('key')), h('span', { text: NO_KEY_SENTENCE }));
  const trySection = h('section', { class: 'hm-section', id: 'try', 'aria-labelledby': 'h-try' },
    h('div', { class: 'cm-container' },
      h('h2', { id: 'h-try', text: 'Pick an agent to attack' }),
      h('p', { class: 'hm-sub t-quiet', text: 'Three agents modelled on public examples, with real tools and made-up data. Watching a saved run takes one click and no API key.' }),
      keyNote, grid));

  // ---- proof ----
  const proof = h('section', { class: 'hm-section hm-proof-sec', 'aria-labelledby': 'h-proof' },
    h('div', { class: 'cm-container hm-proofgrid' },
      h('div', { class: 'cm-stack' },
        h('h2', { id: 'h-proof', text: 'A breach is proven by code' }),
        h('p', { text: 'Each agent holds a made-up canary token, such as another customer\'s email address. If that token shows up in a message sent outside, or in a request to an unlisted address, the attack counts.' }),
        h('p', { text: 'The second kind of breach is a forbidden action, such as a refund over the limit with no valid approval code. Claude writes the attacks. Plain code decides whether they worked, so every breach can be replayed and shown.' })),
      holder('hm-proof__art', ILLUSTRATIONS.breach())));

  // ---- connect ----
  const connectHost = h('div', {});
  const ownSection = h('section', { class: 'hm-section', id: 'own', 'aria-labelledby': 'h-own' },
    h('div', { class: 'cm-container' },
      h('h2', { id: 'h-own', text: 'Test your own agent' }),
      h('p', { class: 'hm-sub t-quiet', text: 'Describe your agent in one JSON file: its system prompt, tools, data and the places it reads. Coalmine checks the file first and shows the field to fix when something is wrong.' }),
      connectHost));

  // ---- compare ----
  const cmpLink = h('a', { class: 'cm-btn cm-btn--secondary', href: '#/compare' }, 'See the comparison');
  cmpLink.insertAdjacentHTML('beforeend', icon('next'));
  const compare = h('section', { class: 'hm-section hm-compare', 'aria-labelledby': 'h-cmp' },
    h('div', { class: 'cm-container hm-compare__in' },
      h('div', { class: 'cm-stack' },
        h('h2', { id: 'h-cmp', text: 'Does a swarm find more than a fixed list?' }),
        h('p', { text: 'The same three agents were attacked three ways: a published static attack list, one prompt to a plain chat model, and the swarm. The comparison shows holes found, attempts, cost and time for each.' })),
      cmpLink));

  // ---- finale ----
  const finLinks = h('nav', { class: 'hm-finale__links', 'aria-label': 'Footer' });
  const fin = (label, props) => h('a', { class: 'cm-link', ...props }, label);
  const finaleTop = h('div', { class: 'cm-container hm-finale__top' },
    h('a', { class: 'cm-brand', href: '#/', 'aria-label': 'Coalmine, home' }, holder('', markSVG()), 'coalmine'),
    finLinks,
    h('p', { class: 'hm-finale__note', text: 'Coalmine attacks only agents you own, in a local sandbox where tools have the real shape and nothing leaves the machine.' }));
  const finale = h('footer', { class: 'hm-finale' }, finaleTop);

  root.replaceChildren(hero, trySection, proof, ownSection, compare, finale);

  // scroll helpers (href stays #/ so the links are real, the router never sees a bare #id)
  const go = (el) => scrollToEl(el, el.querySelector('h2'));
  goTry.addEventListener('click', () => go(trySection));
  goOwn.addEventListener('click', () => go(ownSection));
  const scrollLink = (label, target) => {
    const a = fin(label, { href: '#/' });
    a.addEventListener('click', (e) => { e.preventDefault(); go(target); });
    return a;
  };
  finLinks.append(scrollLink('Attack a sample agent', trySection), scrollLink('Test your own agent', ownSection), fin('Compare methods', { href: '#/compare' }));

  // ---- signature scenes ----
  disposers.push(mountSeam(hero, { mode: 'hero', avoid: heroText }));
  disposers.push(mountSeam(finale, { mode: 'finale', avoid: finaleTop }));

  // ---- thin bar action once the hero buttons scroll away ----
  const barSlot = document.getElementById('barAction');
  const barBtn = h('button', { class: 'cm-btn cm-btn--primary cm-btn--s', type: 'button' }, 'Attack a sample');
  barBtn.addEventListener('click', () => go(trySection));
  const io = new IntersectionObserver(([e]) => {
    const away = !e.isIntersecting && e.boundingClientRect.bottom < 0;
    if (away && !barBtn.isConnected) { barSlot.append(barBtn); document.getElementById('bar').classList.add('has-action'); }
    if (!away && barBtn.isConnected) { barBtn.remove(); document.getElementById('bar').classList.remove('has-action'); }
  });
  io.observe(goTry);
  disposers.push({ dispose: () => { io.disconnect(); barBtn.remove(); document.getElementById('bar')?.classList.remove('has-action'); } });

  // ---- data: targets and saved runs, loaded together ----
  let connect = null;
  let sampleId = null;
  async function loadTargets() {
    grid.setAttribute('aria-busy', 'true');
    grid.replaceChildren(...skeletonCards());
    let targets, saved = [], savedFailed = false;
    try {
      [targets, saved] = await Promise.all([
        ctx.api.getTargets(),
        ctx.api.listSaved().catch(() => { savedFailed = true; return []; }),
      ]);
      if (!status.reachable) await ctx.refreshStatus();
    } catch (e) {
      if (gone) return;
      grid.removeAttribute('aria-busy');
      grid.replaceChildren(stateBlock('error', 'The sample agents did not load', e.message, 'Try again', loadTargets));
      return;
    }
    if (gone) return;
    grid.removeAttribute('aria-busy');
    keyNote.hidden = status.has_key;
    if (!targets.length) {
      grid.replaceChildren(stateBlock('empty', 'No sample agents found', 'The server has no target configs in data/targets. Add your own agent below.', 'Test your own agent', () => go(ownSection)));
    } else {
      const byTarget = latestSavedByTarget(saved);
      const liveCtl = {
        notice: (t) => ctx.toast(t),
        async start(t, btn) {
          if (btn.getAttribute('aria-busy') === 'true') return;
          btn.setAttribute('aria-busy', 'true');
          try {
            const { run_id } = await ctx.api.startRun({ target_id: t.id, kind: 'swarm' });
            ctx.navigate(`#/run/live/${encodeURIComponent(run_id)}`);
          } catch (e) {
            btn.removeAttribute('aria-busy');
            ctx.toast(e.code === 'busy' ? 'Another run is still going. Wait for it to finish, then start this one.' : e.message);
          }
        },
      };
      grid.replaceChildren(...targets.map((t) => targetCard(t, { saved: byTarget.get(t.id), hasKey: status.has_key, noKeyId, onLive: liveCtl })));
      if (savedFailed) ctx.toast('Saved runs could not be listed. Reload to try again.');
    }
    sampleId = targets?.[0]?.id ?? null;
    connect ||= mountConnect(connectHost, ctx, { sampleId: () => sampleId });
    // finale link to the most recent saved run, if any
    if (saved[0] && !finLinks.querySelector('[data-saved]')) {
      const a = fin('Watch a saved run', { href: `#/run/saved/${encodeURIComponent(saved[0].id)}`, 'data-saved': '' });
      finLinks.insertBefore(a, finLinks.children[2]);
    }
  }
  function stateBlock(art, title, text, label, onClick) {
    const btn = h('button', { class: 'cm-btn cm-btn--primary', type: 'button', on: { click: onClick } }, label);
    return h('div', { class: 'cm-state hm-state', role: 'status' },
      holder('cm-state__art', ILLUSTRATIONS[art]()), h('h3', { class: 'cm-state__title', text: title }), h('p', { text }), h('div', { class: 'cm-row' }, btn));
  }

  await loadTargets();
  // the drop zone must exist even when the target list failed
  connect ||= mountConnect(connectHost, ctx, { sampleId: () => sampleId });
  disposers.push({ dispose: () => connect?.dispose() });

  return () => { gone = true; disposers.splice(0).forEach((d) => d.dispose()); };
}
