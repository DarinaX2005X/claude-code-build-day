// Flow field: the phase portrait of a damped pendulum drawn as faint printed ink
// streamlines that slowly flow toward their rest points. The pointer "thaws" lines near it
// into live ink; on touch screens a slow invisible probe wanders instead.
// initFlowField(host) -> destroy(). host: positioned element; the canvas is added behind
// its content. Listens on host (the canvas has pointer-events:none).
import { makeLoop, watchEnv, readColors, sizeCanvas, prefersReduced, coarse } from "./life.js";

const TRAIL = 48;          // points per streamline
const DAMP = 0.2;          // pendulum friction: lines spiral into the rest points
const THAW_R = 150;        // px

export function initFlowField(host, { density = 1 } = {}) {
  const canvas = document.createElement("canvas");
  canvas.className = "deco flow-field";
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, { position: "absolute", inset: "0", width: "100%", height: "100%", zIndex: "0" });
  host.prepend(canvas);

  const reduced = prefersReduced();
  const touch = coarse();
  let ctx = null, W = 0, H = 0, colors = {};
  let parts = [];
  const P = { x: -1e4, y: -1e4, on: false };
  let clock = 0;

  // phase plane: x = angle (-2pi..2pi spans the width), y = angular velocity
  const toPx = (a, w) => [W / 2 + (a / (4 * Math.PI)) * W * 1.02, H / 2 - (w / 3.2) * (H / 2)];
  const fromPx = (x, y) => [((x - W / 2) / (W * 1.02)) * 4 * Math.PI, ((H / 2 - y) / (H / 2)) * 3.2];

  function spawn(p, anywhere) {
    const [a, w] = fromPx(Math.random() * W, Math.random() * H);
    p.a = a; p.w = w; p.age = anywhere ? Math.floor(Math.random() * 400) : 0;
    p.life = 260 + Math.random() * 360;
    p.heat = 0;
    p.xs = new Float32Array(TRAIL); p.ys = new Float32Array(TRAIL);
    const [x, y] = toPx(a, w);
    p.xs.fill(x); p.ys.fill(y);
  }

  function layout() {
    const r = host.getBoundingClientRect();
    W = r.width; H = r.height;
    if (!W || !H) return;
    ctx = sizeCanvas(canvas, W, H);
    const n = Math.round(Math.min(260, Math.max(60, (W * H) / 7000)) * density * (touch ? 0.7 : 1));
    parts = Array.from({ length: n }, () => { const p = {}; spawn(p, true); return p; });
    if (reduced) { for (let i = 0; i < 160; i++) advance(0.05); }
    paint();
  }

  function advance(dt) {
    const h = dt * 0.9;
    for (const p of parts) {
      const wa = p.w;
      p.a += wa * h;
      p.w += (-Math.sin(p.a) - DAMP * wa) * h;
      p.age++;
      // the head moves every frame; the trail takes a new sample every third one
      if (p.age % 3 === 0) { p.xs.copyWithin(1, 0); p.ys.copyWithin(1, 0); }
      const [x, y] = toPx(p.a, p.w);
      p.xs[0] = x; p.ys[0] = y;
      const speed = Math.abs(wa) + Math.abs(Math.sin(p.a));
      if (p.age > p.life || speed < 0.03) spawn(p, false);
    }
  }

  const paint = () => {
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    // cold ink in three chunks of rising alpha (tail faint, head clearer)
    const cuts = [[TRAIL - 1, 36, 0.06], [36, 24, 0.11], [24, 12, 0.18], [12, 0, 0.28]];
    ctx.strokeStyle = colors["paper-ink"] || "#222";
    ctx.lineWidth = 1.1;
    for (const [from, to, alpha] of cuts) {
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      for (const p of parts) {
        if (p.heat > 0.05) continue;
        ctx.moveTo(p.xs[from], p.ys[from]);
        for (let i = from - 1; i >= to; i--) ctx.lineTo(p.xs[i], p.ys[i]);
      }
      ctx.stroke();
    }
    // thawed lines: live ink
    ctx.strokeStyle = colors.live || "#0b6e80";
    ctx.lineWidth = 1.8;
    for (const p of parts) {
      if (p.heat <= 0.05) continue;
      for (const [from, to, alpha] of cuts) {
        ctx.globalAlpha = Math.min(0.85, alpha * 3.2 * p.heat + 0.05);
        ctx.beginPath();
        ctx.moveTo(p.xs[from], p.ys[from]);
        for (let i = from - 1; i >= to; i--) ctx.lineTo(p.xs[i], p.ys[i]);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  };

  const loop = makeLoop(host, (dt) => {
    clock += dt;
    // probe: pointer, or a slow wanderer when nobody is pointing
    let px = P.x, py = P.y, on = P.on;
    if (!on) { px = W * (0.5 + 0.38 * Math.sin(clock * 0.21)); py = H * (0.45 + 0.3 * Math.sin(clock * 0.33 + 1)); on = true; }
    const r2 = THAW_R * THAW_R;
    for (const p of parts) {
      const dx = p.xs[0] - px, dy = p.ys[0] - py;
      const near = on && dx * dx + dy * dy < r2 ? (P.on ? 1 : 0.55) : 0;
      p.heat += (near - p.heat) * (near > p.heat ? 0.25 : 0.012); // thaw fast, refreeze slowly
    }
    advance(Math.min(dt, 0.05) * 1.1);
    paint();
    return true;
  });

  const readTheme = () => { colors = readColors(host, ["paper-ink", "live"]); paint(); };
  readTheme();
  const unwatch = watchEnv(host, readTheme, () => { layout(); });
  layout();

  const move = (e) => {
    if (e.pointerType === "touch") return;
    const r = host.getBoundingClientRect();
    P.x = e.clientX - r.left; P.y = e.clientY - r.top; P.on = true;
  };
  const leave = () => { P.on = false; };
  if (!reduced) {
    host.addEventListener("pointermove", move);
    host.addEventListener("pointerleave", leave);
    loop.wake();
  }

  return () => {
    host.removeEventListener("pointermove", move);
    host.removeEventListener("pointerleave", leave);
    loop.destroy(); unwatch(); canvas.remove(); parts = []; ctx = null;
  };
}
