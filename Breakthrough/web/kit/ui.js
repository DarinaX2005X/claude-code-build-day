// Small behaviours for kit primitives. Each mount returns { dispose } and removes everything it added.

/** Tabs: <div class="cm-tabs" role="tablist"><button class="cm-tab" role="tab" aria-selected aria-controls>…
 *  Sliding indicator under stable labels, arrow keys, Home/End. onChange(id, tabEl) is optional. */
export function mountTabs(list, { onChange } = {}) {
  const tabs = [...list.querySelectorAll('[role="tab"]')];
  const ind = document.createElement('span');
  ind.className = 'cm-tabs__ind';
  ind.setAttribute('aria-hidden', 'true');
  list.prepend(ind);
  const place = () => {
    const sel = tabs.find((t) => t.getAttribute('aria-selected') === 'true') || tabs[0];
    if (!sel) return;
    ind.style.setProperty('--x', `${sel.offsetLeft}px`);
    ind.style.setProperty('--w', `${sel.offsetWidth}px`);
  };
  const select = (tab, focus = false) => {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      const panel = t.getAttribute('aria-controls') && document.getElementById(t.getAttribute('aria-controls'));
      if (panel) panel.hidden = !on;
    });
    if (focus) tab.focus();
    place();
    onChange?.(tab.id || tab.getAttribute('aria-controls'), tab);
  };
  const onClick = (e) => { const t = e.target.closest('[role="tab"]'); if (t && tabs.includes(t)) select(t); };
  const onKey = (e) => {
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    let n = null;
    if (e.key === 'ArrowRight') n = (i + 1) % tabs.length;
    if (e.key === 'ArrowLeft') n = (i - 1 + tabs.length) % tabs.length;
    if (e.key === 'Home') n = 0;
    if (e.key === 'End') n = tabs.length - 1;
    if (n !== null) { e.preventDefault(); select(tabs[n], true); }
  };
  list.addEventListener('click', onClick);
  list.addEventListener('keydown', onKey);
  const ro = new ResizeObserver(place);
  ro.observe(list);
  tabs.forEach((t) => { t.tabIndex = t.getAttribute('aria-selected') === 'true' ? 0 : -1; });
  place();
  list.classList.add('is-ready');
  return {
    select: (i) => tabs[i] && select(tabs[i]),
    dispose() { list.removeEventListener('click', onClick); list.removeEventListener('keydown', onKey); ro.disconnect(); ind.remove(); list.classList.remove('is-ready'); },
  };
}

/** Toasts: one polite live region per page. toast(text, { tone: 'breach'|'fixed', action: {label, onClick}, ms }) */
let region = null;
const timers = new Set();
export function toast(text, { tone, action, ms = 4200 } = {}) {
  if (!region || !region.isConnected) {
    region = document.createElement('div');
    region.className = 'cm-toasts';
    region.setAttribute('role', 'status');
    region.setAttribute('aria-live', 'polite');
    document.body.appendChild(region);
  }
  const el = document.createElement('div');
  el.className = 'cm-toast';
  if (tone) el.dataset.tone = tone;
  const span = document.createElement('span');
  span.textContent = text;
  el.appendChild(span);
  let btn = null;
  const leave = () => {
    if (!el.isConnected) return;
    el.classList.add('is-leaving');
    const t = setTimeout(() => { el.remove(); timers.delete(t); }, 170);
    timers.add(t);
  };
  if (action) {
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cm-btn cm-btn--s';
    btn.textContent = action.label;
    btn.addEventListener('click', () => { action.onClick?.(); leave(); }, { once: true });
    el.appendChild(btn);
  }
  region.appendChild(el);
  const t = setTimeout(() => { leave(); timers.delete(t); }, ms);
  timers.add(t);
  return { dismiss: leave };
}
export function disposeToasts() { timers.forEach(clearTimeout); timers.clear(); region?.remove(); region = null; }

/** Drop zone: <label class="cm-drop"> with an <input type="file"> inside.
 *  onFiles(FileList) is called for drops and for the picker. */
export function mountDrop(zone, { onFiles } = {}) {
  const input = zone.querySelector('input[type="file"]');
  let depth = 0;
  const over = (e) => { e.preventDefault(); if (e.type === 'dragenter') depth++; zone.classList.add('is-over'); };
  const leave = () => { depth = Math.max(0, depth - 1); if (!depth) zone.classList.remove('is-over'); };
  const drop = (e) => { e.preventDefault(); depth = 0; zone.classList.remove('is-over'); if (e.dataTransfer?.files?.length) onFiles?.(e.dataTransfer.files); };
  const pick = () => { if (input?.files?.length) onFiles?.(input.files); };
  zone.addEventListener('dragenter', over);
  zone.addEventListener('dragover', over);
  zone.addEventListener('dragleave', leave);
  zone.addEventListener('drop', drop);
  input?.addEventListener('change', pick);
  return {
    dispose() {
      zone.removeEventListener('dragenter', over); zone.removeEventListener('dragover', over);
      zone.removeEventListener('dragleave', leave); zone.removeEventListener('drop', drop);
      input?.removeEventListener('change', pick);
    },
  };
}

/** Chip rows fade at the edge only while more chips are hidden there. */
export function mountChipRow(row) {
  const upd = () => row.classList.toggle('is-end', row.scrollLeft + row.clientWidth >= row.scrollWidth - 2);
  row.addEventListener('scroll', upd, { passive: true });
  const ro = new ResizeObserver(upd); ro.observe(row); upd();
  return { dispose() { row.removeEventListener('scroll', upd); ro.disconnect(); } };
}
