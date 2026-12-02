// Coalmine shell: hash router, shared ctx, theme switch, scroll and focus handling.
// Screens live in app/screens/<name>.js and export mount(root, params, ctx) -> dispose() (sync or async).

import * as api from './api.js';
import { mountThemeSwitch } from '../kit/theme.js';
import { markSVG } from '../kit/glyph.js';
import { toast } from '../kit/ui.js';
import { mountNotFound, mountUnavailable, mountFailed } from './screens/notfound.js';

const $ = (s) => document.querySelector(s);
const root = $('#app');
const bar = $('#bar');
$('#brandMark').innerHTML = markSVG();
mountThemeSwitch($('#themeSlot'));

// ---- shared context --------------------------------------------------------------------------
// status is one object that is refreshed in place, so screens may keep a reference to it.
const status = { has_key: false, models: {}, saved_runs: 0, active_run: null, reachable: true, error: null };
async function refreshStatus() {
  try {
    const s = await api.getStatus();
    Object.assign(status, s, { reachable: true, error: null });
  } catch (err) {
    Object.assign(status, { reachable: false, error: err.message });
  }
  return status;
}

const ctx = {
  api,
  status,
  refreshStatus,
  navigate(hash, { replace = false } = {}) {
    const target = hash.startsWith('#') ? hash : `#${hash}`;
    if (location.hash === target) { render(false); return; }
    if (replace) { location.replace(target); } else { location.hash = target; }
  },
  toast(text, opts) { return toast(text, opts); },
};

// ---- routes ----------------------------------------------------------------------------------
// params passed to screens: run/regression -> { mode: 'live' | 'saved', id }, others -> {}.
const seg = '([^/?#]+)';
const ROUTES = [
  { name: 'home', re: /^#?\/?$/, load: () => import('./screens/home.js'), params: () => ({}) },
  { name: 'run', re: new RegExp(`^#/run/(live|saved)/${seg}$`), load: () => import('./screens/run.js'), params: (m) => ({ mode: m[1], id: decodeURIComponent(m[2]) }) },
  { name: 'regression', re: new RegExp(`^#/regression/(live|saved)/${seg}$`), load: () => import('./screens/regression.js'), params: (m) => ({ mode: m[1], id: decodeURIComponent(m[2]) }) },
  { name: 'comparison', re: /^#\/compare\/?$/, load: () => import('./screens/compare.js'), params: () => ({}) },
];

function match(hash) {
  for (const r of ROUTES) {
    const m = r.re.exec(hash);
    if (m) {
      try { return { route: r, params: r.params(m) }; } catch { return null; } // bad %-encoding in the id
    }
  }
  return null;
}

// ---- scroll memory: one position per history entry, restored only on Back/Forward -----------
history.scrollRestoration = 'manual';
const positions = new Map();
let entryKey = null;
let nextKey = 1;
const keyOf = () => {
  if (!history.state || typeof history.state.cm !== 'number') history.replaceState({ ...(history.state || {}), cm: nextKey++ }, '');
  return history.state.cm;
};
let scrollTick = 0;
addEventListener('scroll', () => {
  if (scrollTick || entryKey === null) return;
  scrollTick = requestAnimationFrame(() => { scrollTick = 0; positions.set(entryKey, scrollY); });
}, { passive: true });

// the thin bar edge once the page has scrolled
const sentinel = Object.assign(document.createElement('div'), {});
sentinel.style.cssText = 'position:absolute;top:0;height:1px;width:1px;pointer-events:none';
document.body.prepend(sentinel);
new IntersectionObserver(([e]) => bar.classList.toggle('is-scrolled', !e.isIntersecting)).observe(sentinel);

// ---- render ----------------------------------------------------------------------------------
let dispose = null;   // dispose of the screen on show
let token = 0;        // newest navigation wins
let firstRender = true;
let slowTimer = 0;

function clearScreen() {
  try { dispose?.(); } catch (err) { console.error(err); }
  dispose = null;
  root.replaceChildren();
  document.getElementById('barAction')?.replaceChildren();
  bar.classList.remove('has-action');
  document.title = 'Coalmine';
}

async function render(restore) {
  const mine = ++token;
  clearTimeout(slowTimer);
  const key = keyOf();
  const savedPos = restore ? positions.get(key) : undefined; // read before the old screen's removal clamps the scroll
  entryKey = null;                                          // no recording while screens swap
  clearScreen();
  const hash = location.hash || '#/';
  const hit = match(hash);

  if (!hit) {
    dispose = mountNotFound(root, { hash }, ctx);
    finish(mine, key, savedPos);
    return;
  }

  // a calm placeholder only if the screen is slow to arrive
  slowTimer = setTimeout(() => {
    if (mine !== token || root.hasChildNodes()) return; // the screen already drew itself
    const p = document.createElement('p');
    p.className = 'cm-container t-meta nf';
    p.textContent = 'Opening...';
    root.replaceChildren(p);
  }, 350);

  const { route, params } = hit;
  const retry = () => render(false);
  let mod;
  try {
    mod = await route.load();
    if (typeof mod.mount !== 'function') throw new Error('no mount export');
  } catch {
    clearTimeout(slowTimer);
    if (mine !== token) return;
    root.replaceChildren();
    mountUnavailable(root, ctx, { name: route.name, retry });
    finish(mine, key, savedPos);
    return;
  }
  if (mine !== token) return;

  let result;
  try {
    root.replaceChildren();
    result = await mod.mount(root, params, ctx);
  } catch (err) {
    clearTimeout(slowTimer);
    if (mine !== token) return;
    root.replaceChildren();
    mountFailed(root, ctx, { name: route.name, error: err, retry });
    finish(mine, key, savedPos);
    return;
  }
  clearTimeout(slowTimer);
  const d = typeof result === 'function' ? result : (result && typeof result.dispose === 'function' ? () => result.dispose() : null);
  if (mine !== token) { try { d?.(); } catch (err) { console.error(err); } return; } // navigated away while mounting
  dispose = d;
  finish(mine, key, savedPos);
}

function finish(mine, key, savedPos) {
  if (mine !== token) return;
  entryKey = key;
  scrollTo({ top: savedPos ?? 0, left: 0, behavior: 'instant' });
  if (!firstRender) {
    // keyboard and screen-reader users land at the new screen, not on a link that no longer exists
    root.focus({ preventScroll: true });
  }
  firstRender = false;
}

// A hash change from a link is a new entry (no state yet): start at the top. Back/Forward entries have state: restore.
addEventListener('hashchange', () => render(history.state && typeof history.state.cm === 'number'));

(async () => {
  await refreshStatus();
  await render(false);
})();
