// Coalmine theme switch: one button, a three-item menu (System, Light, Dark), persisted, default System.
// The new theme arrives as strata: horizontal layers of the new light slide in from the button's side,
// the layer nearest the button first. Uses View Transitions where available; instant otherwise and
// under reduced motion. Escape closes the menu (listener on document, so Safari gets it too).

import { icon } from './glyph.js';

export const THEME_KEY = 'coalmine-theme';
const PREFS = ['system', 'light', 'dark'];
const mql = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
const reduced = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;

/** Inline this in <head> before any CSS paints to avoid a flash:
 *  <script>try{var t=localStorage.getItem('coalmine-theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}</script> */
export function getThemePref() {
  try { const v = localStorage.getItem(THEME_KEY); return PREFS.includes(v) ? v : 'system'; } catch { return 'system'; }
}
export function resolveTheme(pref = getThemePref()) {
  return pref === 'system' ? (mql && mql.matches ? 'dark' : 'light') : pref;
}
/** Sets the attribute and storage, then announces `cm-themechange` on document synchronously. */
export function applyTheme(pref) {
  const root = document.documentElement;
  if (pref === 'light' || pref === 'dark') root.dataset.theme = pref; else delete root.dataset.theme;
  try { if (pref === 'system') localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, pref); } catch { /* storage blocked: theme still applies for this page */ }
  document.dispatchEvent(new CustomEvent('cm-themechange', { detail: { pref, theme: resolveTheme(pref) } }));
}

let styleInjected = false;
function injectStyle() {
  if (styleInjected) return;
  styleInjected = true;
  const s = document.createElement('style');
  s.textContent = '::view-transition-old(root),::view-transition-new(root){animation:none;mix-blend-mode:normal}::view-transition-group(root){animation-duration:0s}';
  document.head.appendChild(s);
}

let running = null; // the view transition in flight, never two at once

/** Strata reveal: polygon frames for clip-path, baked with easing. */
function strataFrames(originX, originY) {
  const W = innerWidth, H = innerHeight;
  const N = W < 640 ? 6 : 9;
  const fromRight = originX > W / 2;
  const bandH = H / N;
  const near = Math.min(N - 1, Math.max(0, Math.floor(originY / bandH)));
  const D = 0.7; // each band's own travel, as a share of the whole
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2); // in-out: layers start soft and settle
  const frames = [];
  const steps = 30;
  for (let k = 0; k <= steps; k++) {
    const t = k / steps;
    const pts = [];
    const edge = fromRight ? W : 0;
    pts.push(`${edge}px 0px`);
    for (let i = 0; i < N; i++) {
      const delay = (Math.abs(i - near) / N) * (1 - D);
      const p = ease(Math.min(1, Math.max(0, (t - delay) / D)));
      // a slight lean per band, like bedding planes that are not quite level
      const lean = ((i * 37) % 7 - 3) * 10 * (1 - p);
      const reach = (W + 40) * p;
      const x = fromRight ? W - reach + lean : reach - lean;
      pts.push(`${x}px ${i * bandH}px`, `${x}px ${(i + 1) * bandH}px`);
    }
    pts.push(`${edge}px ${H}px`);
    // the new light also fades up under the moving layers, so no edge is ever a hard cut
    frames.push({ clipPath: `polygon(${pts.join(',')})`, opacity: Math.min(1, 0.35 + t * 1.1), offset: t });
  }
  return frames;
}

function switchTo(pref, origin) {
  const before = resolveTheme();
  const after = resolveTheme(pref);
  if (running) { try { running.skipTransition(); } catch { /* already done */ } running = null; }
  if (before === after || !document.startViewTransition || (reduced && reduced.matches) || document.hidden) {
    applyTheme(pref);
    return;
  }
  injectStyle();
  const r = origin?.getBoundingClientRect?.();
  const ox = r ? r.left + r.width / 2 : innerWidth, oy = r ? r.top + r.height / 2 : 0;
  let vt;
  try { vt = document.startViewTransition(() => applyTheme(pref)); } catch { applyTheme(pref); return; }
  running = vt;
  vt.ready.then(() => {
    document.documentElement.animate(strataFrames(ox, oy), {
      duration: 1150, easing: 'linear', fill: 'both', pseudoElement: '::view-transition-new(root)',
    });
  }).catch(() => { /* skipped */ });
  vt.finished.finally(() => { if (running === vt) running = null; });
}

/**
 * mountThemeSwitch(host) renders the button and its menu into `host` and returns { dispose }.
 * Markup produced: .cm-menu-wrap > button.cm-iconbtn + div.cm-menu[role=menu] > button.cm-menu__item[role=menuitemradio]
 */
export function mountThemeSwitch(host) {
  const wrap = document.createElement('div');
  wrap.className = 'cm-menu-wrap';
  const menuId = `cm-theme-menu-${Math.random().toString(36).slice(2, 8)}`;
  wrap.innerHTML = `<button type="button" class="cm-iconbtn" aria-haspopup="menu" aria-expanded="false" aria-controls="${menuId}"></button>`
    + `<div class="cm-menu" id="${menuId}" role="menu" aria-label="Theme" hidden>`
    + PREFS.map((p) => `<button type="button" class="cm-menu__item" role="menuitemradio" data-pref="${p}" aria-checked="false" tabindex="-1">${icon(p === 'system' ? 'system' : p === 'light' ? 'sun' : 'moon')}<span>${p[0].toUpperCase() + p.slice(1)}</span>${p === 'system' ? '<span class="cm-menu__hint"></span>' : ''}</button>`).join('')
    + `</div>`;
  host.appendChild(wrap);
  const btn = wrap.querySelector('button.cm-iconbtn');
  const menu = wrap.querySelector('.cm-menu');
  const items = [...menu.querySelectorAll('.cm-menu__item')];
  const hint = menu.querySelector('.cm-menu__hint');

  const render = () => {
    const pref = getThemePref();
    const sys = mql && mql.matches ? 'Dark' : 'Light';
    btn.innerHTML = icon(pref === 'system' ? 'system' : pref === 'light' ? 'sun' : 'moon');
    btn.setAttribute('aria-label', `Theme: ${pref === 'system' ? `System (${sys})` : pref[0].toUpperCase() + pref.slice(1)}`);
    items.forEach((it) => it.setAttribute('aria-checked', String(it.dataset.pref === pref)));
    if (hint) hint.textContent = sys;
  };
  const isOpen = () => !menu.hidden;
  const open = () => {
    if (isOpen()) return;
    menu.hidden = false; btn.setAttribute('aria-expanded', 'true');
    const checked = items.find((i) => i.getAttribute('aria-checked') === 'true') || items[0];
    checked.focus();
  };
  const close = (refocus = true) => {
    if (!isOpen()) return;
    menu.hidden = true; btn.setAttribute('aria-expanded', 'false');
    if (refocus) btn.focus();
  };

  const onBtn = () => (isOpen() ? close() : open());
  const onItem = (e) => {
    const it = e.target.closest('.cm-menu__item');
    if (!it) return;
    close();
    switchTo(it.dataset.pref, btn);
    render();
  };
  const onKey = (e) => {
    if (!isOpen()) return;
    if (e.key === 'Escape' || e.key === 'Esc') { e.preventDefault(); close(); return; }
    if (e.key === 'Tab') { close(false); return; }
    const idx = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = (idx + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items[n].focus();
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault(); items[e.key === 'Home' ? 0 : items.length - 1].focus();
    }
  };
  const onBtnKey = (e) => { if (e.key === 'ArrowDown' && !isOpen()) { e.preventDefault(); open(); } };
  const onOutside = (e) => { if (isOpen() && !wrap.contains(e.target)) close(false); };
  const onSys = () => render();
  const onHide = () => { if (running) { try { running.skipTransition(); } catch { /* done */ } running = null; } };

  btn.addEventListener('click', onBtn);
  btn.addEventListener('keydown', onBtnKey);
  menu.addEventListener('click', onItem);
  document.addEventListener('keydown', onKey);
  document.addEventListener('pointerdown', onOutside);
  mql?.addEventListener?.('change', onSys);
  addEventListener('pagehide', onHide);
  render();

  return {
    dispose() {
      onHide();
      btn.removeEventListener('click', onBtn);
      btn.removeEventListener('keydown', onBtnKey);
      menu.removeEventListener('click', onItem);
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onOutside);
      mql?.removeEventListener?.('change', onSys);
      removeEventListener('pagehide', onHide);
      wrap.remove();
    },
  };
}
