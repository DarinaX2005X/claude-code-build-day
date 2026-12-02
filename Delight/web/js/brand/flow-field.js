// Print field: the hero's far plane. Engraved lines of a printed plate undulate slowly and
// continuously (a pure function of time), with a few printed markers sitting on them. The pointer
// leans the lines away and thaws them into live ink; they refreeze over 1.4 s. On touch screens a
// slow invisible light wanders instead. Calm by design: faint ink, long wavelengths.
// initFlowField(host) -> destroy(). host: positioned element; the canvas goes behind its content and
// has pointer-events:none; listeners are on host.
import { makeLoop, watchEnv, readColors, sizeCanvas, prefersReduced, coarse } from "./life.js";

const R = 140;          // reach of the pointer, px
const PUSH = 30;        // how far lines lean away at the pointer centre, px
const REFREEZE = 1.4;   // s

export function initFlowField(host) {
  const canvas = document.createElement("canvas");
  canvas.className = "deco flow-field";
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, { position: "absolute", inset: "0", width: "100%", height: "100%", zIndex: "0" });
  host.prepend(canvas);

  const reduced = prefersReduced();
  const touch = coarse();
  let ctx = null, W = 0, H = 0, colors = {}, clock = reduced ? 4 : 0;
  let rows = 0, cols = 0, gap = 26, stepX = 14;
  let off = new Float32Array(0), heat = new Float32Array(0), ys = new Float32Array(0);
  let marks = [];
  const P = { x: -1e4, y: -1e4, on: false };

  const baseY = (i, x, t) => {
    const u = i / Math.max(1, rows - 1);
    return gap * (i + 0.5)
      + (5 + 7 * Math.sin(u * 3.1 + 0.6)) * Math.sin(x * 0.0042 + t * 0.21 + i * 0.28)
      + 4 * Math.sin(x * 0.011 - t * 0.16 + i * 0.17);
  };

  function layout() {
    const r = host.getBoundingClientRect();
    W = r.width; H = r.height;
    if (!W || !H) return;
    ctx = sizeCanvas(canvas, W, H);
    gap = W < 640 ? 22 : 26;
    stepX = W < 640 ? 18 : 14;
    rows = Math.ceil(H / gap);
    cols = Math.ceil(W / stepX) + 1;
    off = new Float32Array(rows * cols); heat = new Float32Array(rows * cols); ys = new Float32Array(rows * cols);
    // printed markers: a fixed, seeded handful on the lines, like points read off a plate
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    marks = Array.from({ length: Math.round(Math.min(14, 6 + W / 160)) }, () => ({ i: Math.floor(rnd() * rows * 0.8), j: 2 + Math.floor(rnd() * (cols - 4)) }));
    // keep markers off the text block
    const t = host.querySelector(".hero__text");
    if (t) {
      const hr = host.getBoundingClientRect(), tr = t.getBoundingClientRect();
      const x0 = W * (W < 760 ? 0.04 : 0.22), x1 = W * (W < 760 ? 0.96 : 0.78);
      marks = marks.filter((m) => { const x = m.j * stepX, y = baseY(m.i, x, 0); return !(y > tr.top - hr.top - 12 && y < tr.bottom - hr.top + 12 && x > x0 && x < x1); });
    }
    paint();
  }

  function paint() {
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    for (let i = 0; i < rows; i++) {
      const o = i * cols;
      for (let j = 0; j < cols; j++) { const x = j * stepX; ys[o + j] = baseY(i, x, clock) + off[o + j]; }
    }
    // cold ink: one path per line, a single stroke for the whole plate
    ctx.strokeStyle = colors["paper-ink"] || "#222";
    ctx.globalAlpha = 0.13; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < rows; i++) {
      const o = i * cols;
      ctx.moveTo(0, ys[o]);
      for (let j = 1; j < cols; j++) ctx.lineTo(j * stepX, ys[o + j]);
    }
    ctx.stroke();
    // live ink where thawed
    ctx.strokeStyle = colors.live || "#0b6e80";
    for (let i = 0; i < rows; i++) {
      const o = i * cols;
      for (let j = 0; j < cols - 1; j++) {
        const h = Math.max(heat[o + j], heat[o + j + 1]);
        if (h < 0.05) continue;
        ctx.globalAlpha = Math.min(0.8, h * 0.8);
        ctx.lineWidth = 1 + h * 1.1;
        ctx.beginPath(); ctx.moveTo(j * stepX, ys[o + j]); ctx.lineTo((j + 1) * stepX, ys[o + j + 1]); ctx.stroke();
      }
    }
    // printed markers
    ctx.fillStyle = colors.paper || "#f6f2ea"; ctx.lineWidth = 1.4;
    for (const m of marks) {
      const k = m.i * cols + m.j;
      const h = heat[k];
      ctx.globalAlpha = 0.5 + h * 0.4;
      ctx.strokeStyle = h > 0.3 ? colors.live : colors["paper-ink"];
      ctx.beginPath(); ctx.arc(m.j * stepX, ys[k], 3.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  const loop = makeLoop(host, (dt) => {
    clock += Math.min(dt, 0.05);
    let px = P.x, py = P.y, on = P.on;
    let wander = false;
    if (!on) { // a faint light drifting through the plate: lines glow, none lean
      px = W * (0.5 + 0.4 * Math.sin(clock * 0.16)); py = H * (0.34 + 0.22 * Math.sin(clock * 0.23 + 1)); wander = true;
    }
    const fall = dt / REFREEZE, ease = 1 - Math.exp(-dt * 7);
    for (let i = 0; i < rows; i++) {
      const o = i * cols;
      const by = gap * (i + 0.5);
      const near = Math.abs(by - py) < R + 40;
      for (let j = 0; j < cols; j++) {
        const k = o + j;
        let target = 0;
        if (near) {
          const dx = j * stepX - px, dy = (ys[k] || by) - py;
          const d = Math.hypot(dx, dy);
          if (d < R) {
            const f = (1 - d / R) ** 2;
            if (heat[k] < f * (wander ? 0.55 : 1)) heat[k] += (f * (wander ? 0.55 : 1) - heat[k]) * 0.35;
            if (!wander) target = (dy >= 0 ? 1 : -1) * f * PUSH;
          }
        }
        off[k] += (target - off[k]) * ease;
        if (heat[k] > 0) heat[k] = Math.max(0, heat[k] - fall);
      }
    }
    paint();
    return true;
  });

  const readTheme = () => { colors = readColors(host, ["paper-ink", "live", "paper"]); paint(); };
  readTheme();
  const unwatch = watchEnv(host, readTheme, layout);
  layout();

  const move = (e) => {
    if (e.pointerType === "touch") return;
    const r = host.getBoundingClientRect();
    P.x = e.clientX - r.left; P.y = e.clientY - r.top; P.on = true;
  };
  const leave = () => { P.on = false; };
  if (!reduced) {
    if (!touch) { host.addEventListener("pointermove", move); host.addEventListener("pointerleave", leave); }
    loop.wake();
  }

  return () => {
    host.removeEventListener("pointermove", move);
    host.removeEventListener("pointerleave", leave);
    loop.destroy(); unwatch(); canvas.remove(); ctx = null;
  };
}
