// Tieout shell and router. History API, one screen at a time; each screen is a module with
//   export function mount(root, { params, query, navigate }) { ...; return cleanup }
// The router calls the previous screen's cleanup before mounting the next one.

import { mountThemeSwitch } from '/kit/theme.js';
import { mountSelection } from '/kit/ui.js';
import { mountProofField } from '/kit/proof-field.js';
import { ill, logo } from '/kit/illustrations.js';
import { getTools } from '/api.js';

const ROUTES = [
  { re: /^\/$/, load: () => import('/screens/home.js'), title: 'Tieout: your spreadsheet as a form, proved to match' },
  { re: /^\/tool\/new\/?$/, load: () => import('/screens/progress.js'), title: 'Reading your spreadsheet · Tieout' },
  { re: /^\/tool\/([^/]+)\/versions\/?$/, load: () => import('/screens/versions.js'), keys: ['id'], title: 'Versions · Tieout' },
  { re: /^\/tool\/([^/]+)\/?$/, load: () => import('/screens/tool.js'), keys: ['id'], title: 'Tool · Tieout' },
  { re: /^\/t\/([^/]+)\/?$/, load: () => import('/screens/form.js'), keys: ['id'], minimal: true, title: 'Form · Tieout' },
];

const view = document.getElementById('view');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const shellCleanups = [];
let cleanup = null;
let token = 0;
let currentKey = null;

history.scrollRestoration = 'manual';

/* ---------------- shell ---------------- */
function mountShell() {
  document.getElementById('logo-slot').innerHTML = logo();
  shellCleanups.push(mountSelection());
  shellCleanups.push(mountThemeSwitch(document.getElementById('theme-slot')));
  const ribbon = mountProofField(document.getElementById('foot-ribbon'), { layout: 'ribbon', rows: 6, cases: 0, state: 'idle', cursor: false });
  shellCleanups.push(() => ribbon.destroy());
}

let toolsReq = 0;
async function refreshToolsNav() {
  const mine = ++toolsReq;
  try {
    const tools = await getTools();
    if (mine !== toolsReq) return;
    document.querySelector('[data-nav="tools"]').hidden = !tools.length;
  } catch (e) { /* the nav simply stays without the link */ }
}

/* ---------------- routing ---------------- */
function match(pathname) {
  for (const r of ROUTES) {
    const m = r.re.exec(pathname);
    if (m) { const params = {}; (r.keys || []).forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); }); return { route: r, params }; }
  }
  return null;
}

function rememberScroll() { try { history.replaceState({ ...(history.state || {}), y: scrollY }, ''); } catch (e) { /* ignore */ } }

function notFound(root, navigate) {
  root.innerHTML = '<section class="container route-state"><div class="state"><div class="state__art"></div><h1 class="state__title t-h3"></h1><p class="state__text"></p><div class="cluster"><a class="btn btn--secondary" href="/" data-link><svg class="icon" aria-hidden="true"><use href="/assets/icons.svg#i-back"/></svg>Back to Tieout</a></div></div></section>';
  root.querySelector('.state__art').innerHTML = ill.notFound();
  root.querySelector('.state__title').textContent = 'There is nothing at this address';
  root.querySelector('.state__text').textContent = 'The link may be mistyped or from a tool that was removed. Your tools are on the first page.';
  document.title = 'Not found · Tieout';
}

function applyHash(hash) {
  if (!hash || hash === '#') return false;
  let el = null;
  try { el = document.getElementById(decodeURIComponent(hash.slice(1))); } catch (e) { /* bad escape */ }
  if (!el) return false;
  el.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });
  const input = el.querySelector && el.querySelector('input[type="file"]');
  if (input) input.focus({ preventScroll: true });
  return true;
}

async function render({ restoreY = null } = {}) {
  const my = ++token;
  const { pathname, search, hash } = location;
  const key = pathname + search;
  const hit = match(pathname);
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  view.replaceChildren();
  document.body.toggleAttribute('data-minimal', !!(hit && hit.route.minimal));
  currentKey = key;
  const query = Object.fromEntries(new URLSearchParams(search));
  const root = document.createElement('div');
  root.className = 'route-enter';
  view.appendChild(root);
  let fn = null;
  if (!hit) notFound(root, navigate);
  else {
    document.title = hit.route.title;
    try {
      const mod = await hit.route.load();
      if (my !== token) return;
      fn = await mod.mount(root, { params: hit.params, query, navigate });
    } catch (e) {
      if (my !== token) return;
      console.error(e);
      root.replaceChildren();
      root.innerHTML = '<section class="container route-state"><div class="state"><div class="state__art"></div><h1 class="state__title t-h3"></h1><p class="state__text"></p><div class="cluster"><button class="btn btn--primary" type="button">Reload</button></div></div></section>';
      root.querySelector('.state__art').innerHTML = ill.error();
      root.querySelector('.state__title').textContent = 'This page did not open';
      root.querySelector('.state__text').textContent = 'Something stopped it from loading. Reload to try again.';
      root.querySelector('button').addEventListener('click', () => location.reload());
    }
    if (my !== token) { if (typeof fn === 'function') try { fn(); } catch (e) { /* ignore */ } return; }
  }
  cleanup = typeof fn === 'function' ? fn : null;
  if (restoreY != null) scrollTo({ top: restoreY, behavior: 'instant' });
  else if (!applyHash(hash)) { scrollTo({ top: 0, behavior: 'instant' }); view.focus({ preventScroll: true }); }
  if (hit && !hit.route.minimal) refreshToolsNav();
  document.querySelectorAll('.site-head__nav a').forEach((a) => a.removeAttribute('aria-current'));
}

export function navigate(to, { replace = false } = {}) {
  const url = new URL(to, location.origin);
  if (url.origin !== location.origin) { location.href = to; return; }
  const next = url.pathname + url.search + url.hash;
  if (url.pathname + url.search === currentKey) {
    // same screen: only the hash may change
    if (next !== location.pathname + location.search + location.hash) history.pushState({}, '', next);
    if (!applyHash(url.hash)) scrollTo({ top: 0, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
    return;
  }
  rememberScroll();
  history[replace ? 'replaceState' : 'pushState']({}, '', next);
  render();
}

addEventListener('popstate', () => {
  const y = history.state && typeof history.state.y === 'number' ? history.state.y : null;
  if (location.pathname + location.search === currentKey) { if (!applyHash(location.hash) && y != null) scrollTo({ top: y, behavior: 'instant' }); return; }
  render({ restoreY: y });
});

document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target instanceof Element ? e.target.closest('a[data-link]') : null;
  if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin) return;
  e.preventDefault();
  navigate(url.pathname + url.search + url.hash);
});

addEventListener('pagehide', () => { rememberScroll(); });

mountShell();
render({ restoreY: history.state && typeof history.state.y === 'number' ? history.state.y : null });
