// Shared plumbing for decorative canvases: DPR sizing, theme colours, a rAF loop that
// runs only while something moves, pauses offscreen and on hidden tabs, 30 fps on phones.

export const prefersReduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
export const coarse = () => window.matchMedia("(pointer: coarse)").matches;

export function readColors(el, names) {
  const cs = getComputedStyle(el);
  const o = {};
  for (const n of names) o[n] = cs.getPropertyValue(`--${n}`).trim() || "#000";
  return o;
}

/** Loop that sleeps. step(dt) returns true while it still needs frames. */
export function makeLoop(host, step) {
  let raf = 0, last = 0, visible = true, pageVisible = !document.hidden, awake = false;
  const minDt = coarse() ? 1000 / 30 : 0;
  const frame = (t) => {
    raf = 0;
    if (!visible || !pageVisible) { awake = false; return; }
    const dt = last ? Math.min(48, t - last) : 16;
    if (dt < minDt) { raf = requestAnimationFrame(frame); return; }
    last = t;
    const more = step(dt / 1000);
    if (more) raf = requestAnimationFrame(frame); else { awake = false; last = 0; }
  };
  const wake = () => { if (!raf && visible && pageVisible) { awake = true; raf = requestAnimationFrame(frame); } };
  const io = new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible && awake) wake(); });
  io.observe(host);
  const onVis = () => { pageVisible = !document.hidden; if (pageVisible && awake) { last = 0; wake(); } };
  document.addEventListener("visibilitychange", onVis);
  return {
    wake,
    destroy() { cancelAnimationFrame(raf); io.disconnect(); document.removeEventListener("visibilitychange", onVis); },
  };
}

/** Watch theme changes (attribute + system) and resizes. */
export function watchEnv(host, onTheme, onResize) {
  const mo = new MutationObserver(onTheme);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  mq.addEventListener("change", onTheme);
  let ro = null;
  if (onResize) { ro = new ResizeObserver(() => onResize()); ro.observe(host); }
  return () => { mo.disconnect(); mq.removeEventListener("change", onTheme); ro && ro.disconnect(); };
}

export function sizeCanvas(canvas, w, h) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.max(1, Math.round(w * dpr));
  canvas.height = Math.max(1, Math.round(h * dpr));
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}
