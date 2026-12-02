// Home: the Seam hero, who it is for, the three bundled agents, the proof rule, drop your own agent,
// the comparison link, and the finale footer.
import { mountSeam } from '../../kit/signature.js';
import { ILLUSTRATIONS } from '../../kit/illustrations.js';
import { icon, markSVG } from '../../kit/glyph.js';
import { h, holder, scrollToEl } from '../home/dom.js';
import { targetCard, skeletonCards, latestSavedByTarget, NO_KEY_SENTENCE } from '../home/targets.js';
import { mountConnect } from '../home/connect.js';
import { pickBreach, breachSection, fixSection, compareSection, costSection, siteFooter } from '../home/story.js';
import { mountLamp } from '../../kit/lamp.js';

export async function mount(root, _params, ctx) {
  const disposers = [];
  let gone = false;
  const status = ctx.status;
  document.title = 'Coalmine: attack your own agent before anyone else does';

  // ---- hero ----
  const goTry = h('button', { class: 'cm-btn cm-btn--primary cm-btn--l', type: 'button' }, 'Attack a sample agent');
  const goOwn = h('button', { class: 'cm-btn cm-btn--secondary cm-btn--l', type: 'button' }, 'Test your own agent');
  const heroText = h('div', { class: 'cm-container hm-hero__text' },
    h('h1', { class: 't-rock' }, 'Attack your own agent before anyone else does'),
    h('p', { class: 't-lead', text: 'For teams shipping an AI agent with tools. A swarm of Claude attackers hides instructions in the email, pages, files and order notes your agent reads, and a breach counts only when a planted canary token really leaves through a tool call.' }),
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

  // ---- story: filled from saved runs and the comparison once they load ----
  const storySlot = h('div', { class: 'hm-storyslot' });
  const afterSlot = h('div', { class: 'hm-storyslot' });

  // ---- connect ----
  const connectHost = h('div', {});
  const ownSection = h('section', { class: 'hm-section', id: 'own', 'aria-labelledby': 'h-own' },
    h('div', { class: 'cm-container' },
      h('h2', { id: 'h-own', text: 'Test your own agent' }),
      h('p', { class: 'hm-sub t-quiet', text: 'Describe your agent in one JSON file: its system prompt, tools, data and the places it reads. Coalmine checks the file first and shows the field to fix when something is wrong.' }),
      connectHost));

  // ---- finale and the site footer under it ----
  const finLinks = h('div', { class: 'cm-row hm-finale__links' });
  const finaleTop = h('div', { class: 'cm-container hm-finale__top' },
    h('p', { class: 'hm-finale__line', text: 'Find the hole before someone else does.' }),
    finLinks);
  const finale = h('section', { class: 'hm-finale', 'aria-label': 'Coalmine' }, finaleTop);
  const footer = siteFooter({ onTry: () => go(trySection), onOwn: () => go(ownSection) });
  root.replaceChildren(hero, storySlot, trySection, afterSlot, ownSection, finale, footer.el);

  // scroll helpers (href stays #/ so the links are real, the router never sees a bare #id)
  const go = (el) => scrollToEl(el, el.querySelector('h2'));
  goTry.addEventListener('click', () => go(trySection));
  goOwn.addEventListener('click', () => go(ownSection));
  const finTry = h('button', { class: 'cm-btn cm-btn--primary cm-btn--l', type: 'button' }, 'Attack a sample agent');
  finTry.addEventListener('click', () => go(trySection));
  finLinks.append(finTry, h('a', { class: 'cm-btn cm-btn--secondary cm-btn--l', href: '#/compare' }, 'Compare methods'));

  // ---- signature scenes ----
  disposers.push(mountSeam(hero, { mode: 'hero', avoid: heroText }));
  disposers.push(mountSeam(finale, { mode: 'finale', avoid: finaleTop }));
  disposers.push(mountLamp(root));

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
    footer.setSaved(saved.find((r) => r.kind === 'swarm')?.id || saved[0]?.id);
    buildStory(saved);
  }
  // the story sections: a real breach, the real fix, the real comparison, cost and where it runs
  let storyBuilt = false;
  async function buildStory(saved) {
    if (storyBuilt || gone) return;
    storyBuilt = true;
    const pick = pickBreach(saved);
    const reg = saved.find((r) => r.kind === 'regression' && r.complete !== false && r.target_id === pick?.run?.target_id)
      || saved.find((r) => r.kind === 'regression' && r.complete !== false);
    const first = [];
    if (pick) first.push(breachSection(pick));
    storySlot.replaceChildren(...first);
    let cmp = null;
    try { cmp = await ctx.api.getCompare(); } catch { cmp = null; }
    if (gone) return;
    const later = [];
    if (reg) later.push(fixSection(reg));
    const c = cmp && compareSection(cmp);
    if (c) later.push(c);
    later.push(costSection(cmp, (t) => ctx.toast(t)));
    afterSlot.replaceChildren(...later);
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
