// Ink title: the whole headline is printed in engraved horizontal lines (ink with paper-coloured
// slits and worn speckle). A pointer, or a slow wanderer when nobody points, thaws the lines under it
// into live ink, and the lines lean away from the pointer; they refreeze as it leaves.
// Markup: <h1 data-ink-title><span class="ink-title__base">Text</span><span class="ink-title__live" aria-hidden="true">Text</span></h1>
// initInkTitle(h1, { host }) -> destroy(). Listens on host (default: parent). Still frame under reduced motion.
import { makeLoop, prefersReduced, coarse } from "./life.js";

export function initInkTitle(title, { host = title.parentElement } = {}) {
  const reduced = prefersReduced();
  const touch = coarse();
  let clock = 0, w = 1, h = 1;
  const P = { x: 0, y: 0, tx: 0, ty: 0, on: false, heat: 0 }; // smoothed probe, target, pointer inside, 0..1 strength
  const set = () => {
    title.style.setProperty("--mx", `${P.x.toFixed(1)}px`);
    title.style.setProperty("--my", `${P.y.toFixed(1)}px`);
    title.style.setProperty("--mk", P.heat.toFixed(3));
    title.style.setProperty("--ph", `${(P.y * -0.12 + clock * 3).toFixed(2)}px`);
  };
  const measure = () => { const r = title.getBoundingClientRect(); w = r.width || 1; h = r.height || 1; };

  const loop = makeLoop(title, (dt) => {
    clock += dt;
    if (!P.on) {
      // a slow reading-light drifting across the lines
      P.tx = w * (0.5 + 0.36 * Math.sin(clock * 0.27));
      P.ty = h * (0.5 + 0.3 * Math.sin(clock * 0.41 + 0.8));
    }
    const k = 1 - Math.exp(-dt * (P.on ? 9 : 2.4));
    P.x += (P.tx - P.x) * k; P.y += (P.ty - P.y) * k;
    const goal = P.on ? 1 : 0.5;
    P.heat += (goal - P.heat) * (1 - Math.exp(-dt * (P.on ? 7 : 1.1)));
    set();
    return true;
  });

  const move = (e) => {
    if (e.pointerType === "touch") return;
    const r = title.getBoundingClientRect();
    P.tx = e.clientX - r.left; P.ty = e.clientY - r.top; P.on = true; w = r.width; h = r.height;
  };
  const leave = () => { P.on = false; };

  measure();
  const ro = new ResizeObserver(measure); ro.observe(title);
  if (reduced) {
    P.x = w * 0.62; P.y = h * 0.5; P.heat = 0.8; set();
  } else {
    P.x = P.tx = w * 0.5; P.y = P.ty = h * 0.5; P.heat = 0.5;
    if (!touch) { host.addEventListener("pointermove", move); host.addEventListener("pointerleave", leave); }
    loop.wake();
  }
  return () => {
    host.removeEventListener("pointermove", move);
    host.removeEventListener("pointerleave", leave);
    ro.disconnect(); loop.destroy();
  };
}
