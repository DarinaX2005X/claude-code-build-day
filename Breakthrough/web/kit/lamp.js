// The lamp: a miner's light the pointer carries. One delegated pointer listener on `root` writes
// --lx / --ly (pixels, relative to the element) on the card, button or rock headline under the pointer,
// and CSS draws the light from those values (kit.css: .cm-card, .cm-attempt, .cm-btn, .cm-state; base.css: .t-rock).
// Fine pointers only, one write per animation frame, nothing for touch, keyboard or reduced motion.
// mountLamp(root = document, { selector }) → { dispose }

const DEFAULT = '.t-rock, .cm-card, .cm-attempt, .cm-btn, .cm-state, .cm-lamp';

export function mountLamp(root = document, { selector = DEFAULT } = {}) {
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let raf = 0, last = null, ev = null;

  const apply = () => {
    raf = 0;
    if (!ev) return;
    const el = ev.target instanceof Element ? ev.target.closest(selector) : null;
    if (last && last !== el) { last.classList.remove('is-lit'); }
    if (!el) { last = null; return; }
    const r = el.getBoundingClientRect();
    el.style.setProperty('--lx', `${Math.round(ev.clientX - r.left)}px`);
    el.style.setProperty('--ly', `${Math.round(ev.clientY - r.top)}px`);
    el.classList.add('is-lit');
    last = el;
  };
  const onMove = (e) => {
    if (!fine.matches || reduce.matches) return;
    ev = e;
    if (!raf) raf = requestAnimationFrame(apply);
  };
  const onLeave = () => { if (last) last.classList.remove('is-lit'); last = null; ev = null; };

  root.addEventListener('pointermove', onMove, { passive: true });
  root.addEventListener('pointerleave', onLeave);
  return {
    dispose() {
      if (raf) cancelAnimationFrame(raf);
      root.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerleave', onLeave);
      onLeave();
    },
  };
}
