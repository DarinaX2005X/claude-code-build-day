// Tieout small behaviours shared by every screen. Each mount function returns a cleanup function:
// a screen calls them all when it is replaced, so no handler or timer outlives its screen.

const ICONS = () => document.documentElement.dataset.icons || '/assets/icons.svg';
const icon = (id, cls = 'icon') => `<svg class="${cls}" aria-hidden="true"><use href="${ICONS()}#${id}"/></svg>`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- toast: secondary confirmations (copied, saved). Critical results stay on the page. ---------- */
let region = null;
export function toast(text, { tone = 'ok', action = null, timeout = 3200 } = {}) {
  if (!region || !region.isConnected) {
    region = document.createElement('div');
    region.className = 'toasts';
    region.setAttribute('role', 'status');
    region.setAttribute('aria-live', 'polite');
    document.body.appendChild(region);
  }
  const el = document.createElement('div');
  el.className = 'toast';
  el.dataset.tone = tone;
  el.innerHTML = `<span class="toast__mark">${icon(tone === 'error' ? 'i-alert' : 'i-check', 'icon icon--sm')}</span><span class="toast__text">${esc(text)}</span>`;
  let timer = 0;
  const remove = () => {
    clearTimeout(timer);
    if (!el.isConnected) return;
    el.dataset.leaving = '';
    setTimeout(() => el.remove(), 180);
  };
  if (action) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'btn btn--sm'; b.textContent = action.label;
    b.addEventListener('click', () => { try { action.onClick(); } finally { remove(); } });
    el.appendChild(b);
  }
  region.appendChild(el);
  timer = setTimeout(remove, timeout);
  el.addEventListener('pointerenter', () => clearTimeout(timer));
  el.addEventListener('pointerleave', () => { timer = setTimeout(remove, 1600); });
  return remove;
}

/* ---------- copy button: the label turns into its past tense, then back ---------- */
export function bindCopy(btn, getText, { done = 'Copied', toastText = null } = {}) {
  const label = btn.querySelector('[data-label]') || btn;
  const original = label.textContent;
  let t = 0;
  async function onClick() {
    try {
      await navigator.clipboard.writeText(typeof getText === 'function' ? getText() : getText);
      btn.dataset.done = '';
      label.textContent = done;
      marchOnce(btn);
      if (toastText) toast(toastText);
      clearTimeout(t);
      t = setTimeout(() => { delete btn.dataset.done; label.textContent = original; }, 1800);
    } catch (e) {
      toast('Could not copy. Select the text and copy it by hand.', { tone: 'error' });
    }
  }
  btn.addEventListener('click', onClick);
  return () => { clearTimeout(t); btn.removeEventListener('click', onClick); };
}

/* ---------- tabs: roving focus, arrow keys, a plate that slides under the selected tab ---------- */
export function initTabs(list, { onChange } = {}) {
  const tabs = [...list.querySelectorAll('[role="tab"]')];
  let ind = list.querySelector('.tabs__ind');
  if (!ind) { ind = document.createElement('span'); ind.className = 'tabs__ind'; ind.setAttribute('aria-hidden', 'true'); list.prepend(ind); }
  const place = () => {
    const sel = tabs.find(t => t.getAttribute('aria-selected') === 'true') || tabs[0];
    ind.style.width = sel.offsetWidth + 'px';
    ind.style.transform = `translateX(${sel.offsetLeft}px)`;
  };
  const select = (tab, focus) => {
    tabs.forEach(t => {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(t.getAttribute('aria-controls'));
      if (panel) panel.hidden = !on;
    });
    if (focus) tab.focus();
    place();
    onChange && onChange(tab);
  };
  const onClick = (e) => { const t = e.target.closest('[role="tab"]'); if (t) select(t, false); };
  const onKey = (e) => {
    const i = tabs.indexOf(document.activeElement); if (i < 0) return;
    let n = -1;
    if (e.key === 'ArrowRight') n = (i + 1) % tabs.length;
    if (e.key === 'ArrowLeft') n = (i - 1 + tabs.length) % tabs.length;
    if (e.key === 'Home') n = 0;
    if (e.key === 'End') n = tabs.length - 1;
    if (n >= 0) { e.preventDefault(); select(tabs[n], true); }
  };
  list.addEventListener('click', onClick);
  list.addEventListener('keydown', onKey);
  const ro = new ResizeObserver(place); ro.observe(list);
  tabs.forEach(t => { t.tabIndex = t.getAttribute('aria-selected') === 'true' ? 0 : -1; });
  place();
  list.dataset.ready = '';
  return () => { list.removeEventListener('click', onClick); list.removeEventListener('keydown', onKey); ro.disconnect(); };
}

/* ---------- sticky "back to search": shows when the search field has scrolled out of view ---------- */
export function watchBackStrip(searchEl, strip, { onBack } = {}) {
  const io = new IntersectionObserver(([e]) => {
    if (e.isIntersecting) delete strip.dataset.shown; else if (e.boundingClientRect.top < 0) strip.dataset.shown = '';
  });
  io.observe(searchEl);
  const btn = strip.querySelector('[data-back]');
  const go = () => {
    searchEl.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
    const input = searchEl.matches('input') ? searchEl : searchEl.querySelector('input');
    input && input.focus({ preventScroll: true });
    onBack && onBack();
  };
  btn && btn.addEventListener('click', go);
  return () => { io.disconnect(); btn && btn.removeEventListener('click', go); };
}

/* ---------- chip row: fade the edge that has more chips behind it ---------- */
export function fadeChipRow(row) {
  const upd = () => {
    const s = row.scrollLeft, max = row.scrollWidth - row.clientWidth;
    const st = s > 2, en = s < max - 2;
    if (st && en) row.dataset.more = 'both'; else if (en) row.dataset.more = 'end'; else if (st) row.dataset.more = 'start'; else delete row.dataset.more;
  };
  row.addEventListener('scroll', upd, { passive: true });
  const ro = new ResizeObserver(upd); ro.observe(row);
  upd();
  return () => { row.removeEventListener('scroll', upd); ro.disconnect(); };
}

/* ---------- drop zone: drag state on the zone, file handed to onFile ---------- */
export function bindDropzone(zone, onFile) {
  const input = zone.querySelector('input[type="file"]');
  let depth = 0;
  const enter = (e) => { e.preventDefault(); depth++; zone.dataset.drag = 'over'; };
  const over = (e) => { e.preventDefault(); };
  const leave = () => { depth = Math.max(0, depth - 1); if (!depth) delete zone.dataset.drag; };
  const drop = (e) => { e.preventDefault(); depth = 0; delete zone.dataset.drag; const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) onFile(f); };
  const change = () => { const f = input.files[0]; if (f) onFile(f); input.value = ''; };
  zone.addEventListener('dragenter', enter); zone.addEventListener('dragover', over);
  zone.addEventListener('dragleave', leave); zone.addEventListener('drop', drop);
  input && input.addEventListener('change', change);
  return () => {
    zone.removeEventListener('dragenter', enter); zone.removeEventListener('dragover', over);
    zone.removeEventListener('dragleave', leave); zone.removeEventListener('drop', drop);
    input && input.removeEventListener('change', change);
  };
}

/* ---------- cell reference markup: "Quote!F14" -> sheet in quiet ink, address in full ---------- */
export function cellRefHTML(addr, { href = null, miss = false } = {}) {
  const s = String(addr); const k = s.lastIndexOf('!');
  const sheet = k > 0 ? s.slice(0, k + 1) : ''; const cell = k > 0 ? s.slice(k + 1) : s;
  const cls = 'cell-ref' + (miss ? ' cell-ref--miss' : '');
  const inner = `${sheet ? `<span class="cell-ref__sheet">${esc(sheet)}</span>` : ''}${esc(cell)}`;
  return href ? `<a class="${cls}" href="${esc(href)}">${inner}</a>` : `<span class="${cls}">${inner}</span>`;
}


/* ---------- copied region: marching ants around what was copied, as in a spreadsheet ---------- */
export function marchOnce(el, ms = 1800) {
  el.classList.add('is-copied');
  clearTimeout(el._march);
  el._march = setTimeout(() => el.classList.remove('is-copied'), ms);
}

/* ---------- the selection frame: keyboard focus is shown as the sheet's cell cursor ----------
   One frame for the whole page travels from the previously focused control to the new one, keeps the
   control's own corner radius, carries the fill handle and, when the control (or its row) has
   data-cell="Quote!B4", a tag with that address. Call once per page; returns cleanup. */
export function mountSelection() {
  const layer = document.createElement('div');
  layer.className = 'sel';
  layer.setAttribute('aria-hidden', 'true');
  layer.innerHTML = '<span class="sel__tag"></span>';
  document.body.appendChild(layer);
  const tag = layer.firstChild;
  let target = null, raf = 0;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const frameFor = (el) => el.closest('.unit-input, .dropzone, [data-sel-target]') || el;
  function place() {
    raf = 0;
    if (!target || !target.isConnected) { hide(); return; }
    const r = target.getBoundingClientRect();
    if (!r.width && !r.height) { hide(); return; }
    const pad = 3, br = parseFloat(getComputedStyle(target).borderTopLeftRadius) || 0;
    layer.style.transform = `translate(${r.left - pad}px, ${r.top - pad}px)`;
    layer.style.width = r.width + pad * 2 + 'px';
    layer.style.height = r.height + pad * 2 + 'px';
    layer.style.borderRadius = br ? br + pad + 'px' : '3px';
  }
  const queue = () => { if (!raf) raf = requestAnimationFrame(place); };
  function show(el) {
    const first = !layer.hasAttribute('data-on');
    target = frameFor(el);
    const cellEl = el.closest('[data-cell]');
    tag.textContent = cellEl ? cellEl.dataset.cell : '';
    tag.hidden = !cellEl;
    if (first || reduce.matches) { layer.style.transition = 'none'; place(); void layer.offsetWidth; layer.style.transition = ''; }
    else place();
    layer.setAttribute('data-on', '');
    document.documentElement.setAttribute('data-sel', '');
  }
  function hide() { target = null; layer.removeAttribute('data-on'); }
  const onIn = (e) => { const el = e.target; if (el instanceof Element && el.matches(':focus-visible')) show(el); else hide(); };
  const onOut = () => { setTimeout(() => { const a = document.activeElement; if (!a || a === document.body || !a.matches(':focus-visible')) hide(); }, 0); };
  document.addEventListener('focusin', onIn);
  document.addEventListener('focusout', onOut);
  addEventListener('scroll', queue, { passive: true, capture: true });
  addEventListener('resize', queue);
  const ro = new ResizeObserver(queue); ro.observe(document.body);
  return () => {
    document.removeEventListener('focusin', onIn); document.removeEventListener('focusout', onOut);
    removeEventListener('scroll', queue, { capture: true }); removeEventListener('resize', queue);
    ro.disconnect(); if (raf) cancelAnimationFrame(raf); layer.remove();
    document.documentElement.removeAttribute('data-sel');
  };
}
