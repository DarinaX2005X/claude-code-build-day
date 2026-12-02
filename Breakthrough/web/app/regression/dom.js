// Tiny DOM helpers. Data only ever enters through textContent / attributes. Kit SVG strings go through svg().
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'data') for (const [dk, dv] of Object.entries(v)) el.dataset[dk] = dv;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  append(el, kids);
  return el;
}
export function append(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k.nodeType ? k : document.createTextNode(String(k)));
  }
  return el;
}
/** Insert a kit-owned SVG string (glyph(), icon(), ILLUSTRATIONS.x()). Never pass data here. */
export function svg(markup, cls) {
  const s = document.createElement('span');
  if (cls) s.className = cls;
  s.innerHTML = markup;
  return s;
}
export const clear = (el) => { while (el.firstChild) el.firstChild.remove(); return el; };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const p2 = (n) => String(n).padStart(2, '0');
export function fmtDate(iso) {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return '';
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}
export function fmtUsd(n) {
  if (typeof n !== 'number' || !Number.isFinite(n)) return 'n/a';
  if (n > 0 && n < 0.01) return '<$0.01';
  return `$${n.toFixed(n < 10 ? 2 : 1)}`;
}
export function fmtMs(ms) {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) return 'n/a';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  return `${Math.floor(s / 60)} min ${p2(s % 60)} s`;
}
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

let cssLoaded = null;
/** The app shell loads app.css; this screen's styles load once, on first mount. */
export function ensureCss(href = '/app/regression.css') {
  if (cssLoaded) return cssLoaded;
  if (document.querySelector(`link[data-cm-css="${href}"]`)) return (cssLoaded = Promise.resolve());
  cssLoaded = new Promise((resolve) => {
    const l = document.createElement('link');
    l.rel = 'stylesheet'; l.href = href; l.dataset.cmCss = href;
    l.onload = l.onerror = () => resolve();
    document.head.appendChild(l);
    setTimeout(resolve, 1500);
  });
  return cssLoaded;
}

export function downloadJson(name, obj) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }));
  const a = h('a', { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
