// The thaw field: a printed figure (SIR epidemic curves for several R0, with open-circle
// markers as read off a paper) that thaws where the pointer touches it. Curves near the
// pointer turn to live ink and bend away, then refreeze and settle back through the marks.
// initThawField(host) -> destroy(). host: positioned element; a canvas is added inside.
import { makeLoop, watchEnv, readColors, sizeCanvas, prefersReduced, coarse } from "./life.js";

function sirFamily(r0s, days = 180, gamma = 0.1) {
  return r0s.map((r0) => {
    const beta = r0 * gamma;
    let S = 0.999, I = 0.001;
    const out = [];
    const h = 0.25;
    for (let t = 0, k = 0; t <= days + 1e-9; t += h, k++) {
      if (k % 4 === 0) out.push(I);
      const dS = -beta * S * I, dI = beta * S * I - gamma * I;
      S += h * dS; I += h * dI;
    }
    return out; // daily values, length days+1
  });
}

export function initThawField(host, { r0s = [1.5, 1.9, 2.4, 3.0, 3.8], days = 180, xLabel = "days", yLabel = "infected, share of population" } = {}) {
  const canvas = document.createElement("canvas");
  canvas.className = "deco thaw-field__canvas";
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, { position: "absolute", inset: "0", width: "100%", height: "100%" });
  host.appendChild(canvas);

  const data = sirFamily(r0s, days);
  const yMax = Math.max(...data.flat()) * 1.08;
  const reduced = prefersReduced();
  let ctx, W = 0, H = 0, colors = {};
  let curves = []; // {x[], base[], off[], vel[], heat[]}
  let box = { l: 0, r: 0, t: 0, b: 0 };
  const P = { x: -1e4, y: -1e4, vx: 0, vy: 0, t: 0, inside: false };

  const layout = () => {
    const r = host.getBoundingClientRect();
    W = r.width; H = r.height;
    if (!W || !H) return;
    ctx = sizeCanvas(canvas, W, H);
    const narrow = W < 640;
    box = { l: narrow ? 40 : 64, r: W - (narrow ? 16 : 40), t: 18, b: H - (narrow ? 34 : 40) };
    const n = Math.max(40, Math.min(160, Math.round((box.r - box.l) / 8)));
    curves = data.map((series) => {
      const x = [], base = [];
      for (let i = 0; i < n; i++) {
        const f = i / (n - 1);
        const di = f * days, i0 = Math.floor(di), i1 = Math.min(days, i0 + 1), w = di - i0;
        const v = series[i0] * (1 - w) + series[i1] * w;
        x.push(box.l + f * (box.r - box.l));
        base.push(box.b - (v / yMax) * (box.b - box.t));
      }
      return { x, base, off: new Float32Array(n), vel: new Float32Array(n), heat: new Float32Array(n) };
    });
    if (reduced) { const c = curves[2]; c.heat.fill(1); }
    draw();
  };

  const loadColors = () => { colors = readColors(document.documentElement, ["paper-ink", "live", "ink-3", "rule", "live-wash", "sheet"]); draw(); };

  function draw() {
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    // axes
    ctx.lineWidth = 1;
    ctx.strokeStyle = colors["rule"];
    ctx.beginPath();
    ctx.moveTo(box.l + 0.5, box.t); ctx.lineTo(box.l + 0.5, box.b + 0.5); ctx.lineTo(box.r, box.b + 0.5);
    ctx.stroke();
    ctx.fillStyle = colors["ink-3"];
    ctx.font = `400 12px ${getComputedStyle(document.body).getPropertyValue("--font-sans")}`;
    ctx.textBaseline = "top"; ctx.textAlign = "center";
    const stepDays = W < 640 ? 60 : 30;
    ctx.beginPath();
    for (let d = 0; d <= days; d += stepDays) {
      const x = box.l + (d / days) * (box.r - box.l);
      ctx.moveTo(x + 0.5, box.b); ctx.lineTo(x + 0.5, box.b + 5);
      ctx.fillText(String(d), x, box.b + 9);
    }
    ctx.stroke();
    ctx.textAlign = "right";
    ctx.fillText(xLabel, box.r, box.b - 18);
    ctx.textBaseline = "middle";
    const ticks = [0, 0.1, 0.2, 0.3, 0.4].filter((v) => v <= yMax);
    ctx.beginPath();
    for (const v of ticks) {
      const y = box.b - (v / yMax) * (box.b - box.t);
      ctx.moveTo(box.l - 5, y + 0.5); ctx.lineTo(box.l, y + 0.5);
      ctx.fillText(v === 0 ? "0" : v.toFixed(1), box.l - 9, y);
    }
    ctx.stroke();
    ctx.textAlign = "left"; ctx.textBaseline = "top";
    ctx.fillText(yLabel, box.l + 10, box.t);

    for (const c of curves) {
      const n = c.x.length;
      // printed line
      ctx.lineJoin = "round"; ctx.lineCap = "round";
      ctx.strokeStyle = colors["paper-ink"];
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let i = 0; i < n; i++) { const y = c.base[i] + c.off[i]; i ? ctx.lineTo(c.x[i], y) : ctx.moveTo(c.x[i], y); }
      ctx.stroke();
      // live ink, grouped by heat
      ctx.strokeStyle = colors["live"];
      ctx.lineWidth = 2.6;
      let i = 0;
      while (i < n - 1) {
        const h = Math.round(Math.max(c.heat[i], c.heat[i + 1]) * 10) / 10;
        if (h < 0.05) { i++; continue; }
        ctx.globalAlpha = Math.min(1, h * 1.15);
        ctx.beginPath(); ctx.moveTo(c.x[i], c.base[i] + c.off[i]);
        let j = i + 1;
        while (j < n) {
          ctx.lineTo(c.x[j], c.base[j] + c.off[j]);
          const hj = j < n - 1 ? Math.round(Math.max(c.heat[j], c.heat[j + 1]) * 10) / 10 : -1;
          if (hj !== h) break;
          j++;
        }
        ctx.stroke();
        i = j;
      }
      ctx.globalAlpha = 1;
      // printed markers stay where the paper put them
      const every = Math.max(6, Math.round(n / 11));
      for (let k = Math.round(every / 2); k < n; k += every) {
        const settled = c.heat[k] > 0.2 && Math.abs(c.off[k]) < 1.2;
        ctx.beginPath(); ctx.arc(c.x[k], c.base[k], 3.6, 0, Math.PI * 2);
        ctx.fillStyle = settled ? colors["live"] : colors["sheet"];
        ctx.fill();
        ctx.lineWidth = 1.4; ctx.strokeStyle = settled ? colors["live"] : colors["paper-ink"];
        ctx.stroke();
      }
    }
  }

  const K = 60, C = 5.2, T = 1400, R = coarse() ? 90 : 120, REFREEZE = 1.4;
  function step(dtAll) {
    const subs = Math.max(1, Math.ceil(dtAll / 0.008));
    let moving = false;
    for (let s = 0; s < subs; s++) moving = sub(dtAll / subs, s === 0) || moving;
    draw();
    return moving || (P.inside && performance.now() - P.t < 120);
  }
  function sub(dt, first) {
    let moving = false;
    const now = performance.now();
    const fresh = P.inside && now - P.t < 120;
    for (const c of curves) {
      const n = c.x.length;
      for (let i = 0; i < n; i++) {
        if (fresh) {
          const y = c.base[i] + c.off[i];
          const dx = c.x[i] - P.x, dy = y - P.y;
          const d = Math.hypot(dx, dy);
          if (d < R) {
            const f = (1 - d / R) ** 2;
            c.heat[i] = Math.max(c.heat[i], Math.min(1, f * 2.2));
            const away = dy === 0 ? 1 : Math.sign(dy);
            c.vel[i] += (away * 520 * f + P.vy * 0.5 * f) * dt;
          }
        }
        const lap = (i > 0 ? c.off[i - 1] : 0) + (i < n - 1 ? c.off[i + 1] : 0) - 2 * c.off[i];
        const acc = -K * c.off[i] - C * c.vel[i] + T * lap;
        c.vel[i] += acc * dt;
        c.off[i] = Math.max(-90, Math.min(90, c.off[i] + c.vel[i] * dt));
        if (c.heat[i] > 0) c.heat[i] = Math.max(0, c.heat[i] - dt / REFREEZE);
        if (!moving && (Math.abs(c.off[i]) > 0.15 || Math.abs(c.vel[i]) > 0.5 || c.heat[i] > 0.004)) moving = true;
      }
    }
    return moving;
  }

  const loop = makeLoop(host, step);
  const onMove = (e) => {
    if (reduced) return;
    const r = host.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const now = performance.now();
    const dtm = Math.max(8, now - P.t);
    if (P.inside) { P.vx = (x - P.x) / dtm * 1000; P.vy = Math.max(-1200, Math.min(1200, (y - P.y) / dtm * 1000)); }
    P.x = x; P.y = y; P.t = now; P.inside = true;
    loop.wake();
  };
  const onLeave = () => { P.inside = false; };
  host.addEventListener("pointermove", onMove, { passive: true });
  host.addEventListener("pointerdown", onMove, { passive: true });
  host.addEventListener("pointerleave", onLeave);
  host.addEventListener("pointercancel", onLeave);

  const unwatch = watchEnv(host, loadColors, layout);
  colors = readColors(document.documentElement, ["paper-ink", "live", "ink-3", "rule", "live-wash", "sheet"]);
  layout();
  if (document.fonts) document.fonts.ready.then(() => draw());

  return () => {
    loop.destroy(); unwatch();
    host.removeEventListener("pointermove", onMove);
    host.removeEventListener("pointerdown", onMove);
    host.removeEventListener("pointerleave", onLeave);
    host.removeEventListener("pointercancel", onLeave);
    canvas.remove();
  };
}
