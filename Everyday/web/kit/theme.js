// Tieout theme: System / Light / Dark behind one button with a three-item menu.
// The new theme arrives as cells flipping open from the button outward (View Transitions + a clip path
// made of squares). Without View Transitions, or with reduced motion, the theme changes at once.
//
// Put this in <head> before the stylesheets so the first paint is already in the right theme:
//   <script>try{var t=localStorage.getItem('tieout-theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}</script>
//
//   import { mountThemeSwitch } from '/kit/theme.js';
//   const off = mountThemeSwitch(document.querySelector('#theme-slot'));  // off() removes it and its listeners

const KEY = 'tieout-theme';
const CHOICES = [
  { id: 'system', label: 'System', icon: 'i-system' },
  { id: 'light', label: 'Light', icon: 'i-sun' },
  { id: 'dark', label: 'Dark', icon: 'i-moon' },
];
const mqDark = matchMedia('(prefers-color-scheme: dark)');
const mqReduce = matchMedia('(prefers-reduced-motion: reduce)');
let running = null; // the active view transition, skipped on navigation (WebKit crashes otherwise)

export function getTheme() {
  try { const t = localStorage.getItem(KEY); if (t === 'light' || t === 'dark') return t; } catch (e) { /* storage blocked */ }
  return 'system';
}
export function resolvedTheme(choice = getTheme()) {
  return choice === 'system' ? (mqDark.matches ? 'dark' : 'light') : choice;
}

function apply(choice) {
  const root = document.documentElement;
  if (choice === 'system') root.removeAttribute('data-theme'); else root.dataset.theme = choice;
  try { choice === 'system' ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, choice); } catch (e) { /* ignore */ }
  document.dispatchEvent(new CustomEvent('themechange', { detail: { choice, resolved: resolvedTheme(choice) } }));
}

let styleAdded = false;
function addStyle() {
  if (styleAdded) return; styleAdded = true;
  const s = document.createElement('style');
  s.textContent = '::view-transition-old(root),::view-transition-new(root){animation:none;mix-blend-mode:normal}::view-transition-group(root){animation-duration:0s}';
  document.head.appendChild(s);
}

// Keyframes of a clip path built from square cells that grow open in a wave from (x, y).
function cellFrames(x, y) {
  const W = innerWidth, H = innerHeight;
  const cell = W < 768 ? 24 : 32;
  const cols = Math.ceil(W / cell), rows = Math.ceil(H / cell);
  const maxD = Math.max(Math.hypot(x, y), Math.hypot(W - x, y), Math.hypot(x, H - y), Math.hypot(W - x, H - y));
  const K = 18, frames = [];
  const ds = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const cx = c * cell + cell / 2, cy = r * cell + cell / 2;
    // a little seeded unevenness so the wave reads as cells, not as a circle
    const j = ((Math.sin(c * 12.9898 + r * 78.233) * 43758.5453) % 1 + 1) % 1;
    ds.push([cx, cy, Math.min(1, Math.hypot(cx - x, cy - y) / maxD) * 0.82 + j * 0.18]);
  }
  for (let k = 0; k <= K; k++) {
    const t = k / K;
    let p = '';
    for (const [cx, cy, d] of ds) {
      let l = (t * 1.6 - d) / 0.6; l = l < 0 ? 0 : l > 1 ? 1 : l;
      const e = l < 0.5 ? 4 * l * l * l : 1 - Math.pow(-2 * l + 2, 3) / 2; // ease in-out per cell
      const s = e >= 1 ? cell + 1 : cell * e;
      const h = s / 2;
      p += `M${(cx - h).toFixed(1)} ${(cy - h).toFixed(1)}h${s.toFixed(1)}v${s.toFixed(1)}h${(-s).toFixed(1)}z`;
    }
    frames.push({ clipPath: `path('${p}')` });
  }
  return frames;
}

/** Change the theme. origin = { x, y } in viewport px where the new theme starts (the button). */
export function setTheme(choice, origin) {
  if (!CHOICES.some(c => c.id === choice)) return;
  const before = resolvedTheme(getTheme());
  const after = resolvedTheme(choice);
  const canAnimate = document.startViewTransition && !mqReduce.matches && !document.hidden && before !== after && !running;
  if (!canAnimate) { apply(choice); return; }
  addStyle();
  const o = origin || { x: innerWidth - 40, y: 32 };
  try {
    running = document.startViewTransition(() => apply(choice));
    running.ready.then(() => {
      const dur = 1300;
      document.documentElement.animate(cellFrames(o.x, o.y), { duration: dur, easing: 'linear', pseudoElement: '::view-transition-new(root)' });
      // each cell of the new theme also fades up as it opens, so the edge of the wave is soft light, not a hard cut
      document.documentElement.animate([{ opacity: 0.35 }, { opacity: 1, offset: 0.7 }, { opacity: 1 }], { duration: dur, easing: 'cubic-bezier(.4,0,.2,1)', pseudoElement: '::view-transition-new(root)' });
      // the old theme dims a little as the cells of the new one open over it, so the change reads as light, not a cut
      document.documentElement.animate([{ opacity: 1 }, { opacity: 0.6 }], { duration: dur, easing: 'cubic-bezier(.4,0,.2,1)', pseudoElement: '::view-transition-old(root)' });
    }).catch(() => {});
    running.finished.finally(() => { running = null; });
  } catch (e) { running = null; apply(choice); }
}

addEventListener('pagehide', () => { if (running) { try { running.skipTransition(); } catch (e) { /* ignore */ } running = null; } });

/**
 * Render the theme button + menu into `slot`. Returns a cleanup function.
 * opts.icons: URL of the icon sprite (default '/assets/icons.svg').
 */
export function mountThemeSwitch(slot, opts = {}) {
  const icons = opts.icons || '/assets/icons.svg';
  const use = (id) => `<svg class="icon" aria-hidden="true"><use href="${icons}#${id}"/></svg>`;
  const wrap = document.createElement('div');
  wrap.className = 'menu-anchor';
  wrap.innerHTML = `<button type="button" class="btn btn--quiet btn--icon theme-btn" aria-haspopup="menu" aria-expanded="false"></button>`;
  const btn = wrap.firstElementChild;
  slot.appendChild(wrap);
  let menu = null;

  function paintButton() {
    const ch = getTheme();
    const c = CHOICES.find(x => x.id === ch);
    btn.innerHTML = use(c.icon);
    btn.setAttribute('aria-label', `Theme: ${c.label}`);
    btn.title = `Theme: ${c.label}`;
  }

  function open(focusChecked) {
    if (menu) return;
    const ch = getTheme();
    menu = document.createElement('div');
    menu.className = 'menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'Theme');
    menu.innerHTML = CHOICES.map(c => `<button type="button" class="menu__item" role="menuitemradio" data-choice="${c.id}" aria-checked="${c.id === ch}" tabindex="-1">${use(c.icon)}<span>${c.label}</span><svg class="icon icon--sm menu__tick" aria-hidden="true"><use href="${icons}#i-check"/></svg></button>`).join('')
      + (ch === 'system' ? `<p class="menu__note">Now ${resolvedTheme('system')}, as on this device</p>` : '');
    wrap.appendChild(menu);
    btn.setAttribute('aria-expanded', 'true');
    const items = [...menu.querySelectorAll('.menu__item')];
    (focusChecked ? items.find(i => i.getAttribute('aria-checked') === 'true') : items[0]).focus();
    menu.addEventListener('click', onPick);
    menu.addEventListener('keydown', onMenuKey);
    setTimeout(() => document.addEventListener('pointerdown', onOutside, true), 0);
  }

  function close(returnFocus) {
    if (!menu) return;
    const m = menu; menu = null;
    btn.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', onOutside, true);
    if (mqReduce.matches) m.remove();
    else { m.dataset.closing = ''; m.addEventListener('animationend', () => m.remove(), { once: true }); setTimeout(() => m.remove(), 200); }
    if (returnFocus) btn.focus();
  }

  function onPick(e) {
    const item = e.target.closest('.menu__item'); if (!item) return;
    const r = btn.getBoundingClientRect();
    close(true);
    setTheme(item.dataset.choice, { x: r.left + r.width / 2, y: r.top + r.height / 2 });
    paintButton();
  }

  function onMenuKey(e) {
    const items = [...menu.querySelectorAll('.menu__item')];
    const i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
    else if (e.key === 'Home') { e.preventDefault(); items[0].focus(); }
    else if (e.key === 'End') { e.preventDefault(); items[items.length - 1].focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); close(true); }
    else if (e.key === 'Tab') close(false);
  }

  function onOutside(e) { if (!wrap.contains(e.target)) close(false); }
  function onBtnClick() { menu ? close(true) : open(true); }
  function onBtnKey(e) { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); open(true); } }
  function onSystem() { if (getTheme() === 'system') document.dispatchEvent(new CustomEvent('themechange', { detail: { choice: 'system', resolved: resolvedTheme('system') } })); }
  // Escape also closes when focus has left the menu (Safari does not focus buttons on click)
  function onDocKey(e) { if (e.key === 'Escape' && menu) close(true); }

  btn.addEventListener('click', onBtnClick);
  btn.addEventListener('keydown', onBtnKey);
  document.addEventListener('keydown', onDocKey);
  mqDark.addEventListener('change', onSystem);
  paintButton();

  return function destroy() {
    close(false);
    btn.removeEventListener('click', onBtnClick);
    btn.removeEventListener('keydown', onBtnKey);
    document.removeEventListener('keydown', onDocKey);
    mqDark.removeEventListener('change', onSystem);
    wrap.remove();
  };
}
