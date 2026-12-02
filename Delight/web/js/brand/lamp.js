// Pointer lamp: one delegated listener. Surfaces that listen (cards, buttons, plates, frames) read
// --lx / --ly (pointer position inside the element, px) and --tx / --ty (-1..1 from its centre).
// Fine pointers only; decorative, so nothing depends on it. initLamp(root?) -> destroy().
const SELECTOR = ".card, .btn, .pane__frame, .checks__scene, .step, .pair__ctrl, .source__row, .chip, .foot__line";

export function initLamp(root = document) {
  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return () => {};
  let raf = 0, ev = null;
  const apply = () => {
    raf = 0;
    if (!ev) return;
    const el = ev.target instanceof Element ? ev.target.closest(SELECTOR) : null;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = ev.clientX - r.left, y = ev.clientY - r.top;
    el.style.setProperty("--lx", `${x.toFixed(1)}px`);
    el.style.setProperty("--ly", `${y.toFixed(1)}px`);
    el.style.setProperty("--tx", ((x / (r.width || 1)) * 2 - 1).toFixed(3));
    el.style.setProperty("--ty", ((y / (r.height || 1)) * 2 - 1).toFixed(3));
  };
  const onMove = (e) => { ev = e; if (!raf) raf = requestAnimationFrame(apply); };
  root.addEventListener("pointermove", onMove, { passive: true });
  return () => { cancelAnimationFrame(raf); root.removeEventListener("pointermove", onMove); };
}
