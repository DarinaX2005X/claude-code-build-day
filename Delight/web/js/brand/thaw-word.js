// Footer finale: the name engraved in horizontal print lines. The pointer thaws the
// lines it touches (live ink, they bend), then they refreeze back into the letters.
// initThawWord(host, { text }) -> destroy(). host needs a height (CSS aspect-ratio).
import { makeLoop, watchEnv, readColors, sizeCanvas, prefersReduced, coarse } from "./life.js";

export function initThawWord(host, { text = "Thaw", weight = 760 } = {}) {
  const canvas = document.createElement("canvas");
  canvas.className = "deco";
  canvas.setAttribute("aria-hidden", "true");
  Object.assign(canvas.style, { position: "absolute", inset: "0", width: "100%", height: "100%" });
  host.appendChild(canvas);
  const reduced = prefersReduced();

  let ctx, W = 0, H = 0, colors = {}, rows = [], pitch = 8;
  const P = { x: -1e4, y: -1e4, vy: 0, t: 0, inside: false };

  function build() {
    const r = host.getBoundingClientRect();
    W = r.width; H = r.height;
    if (!W || !H) return;
    ctx = sizeCanvas(canvas, W, H);
    pitch = W < 640 ? 6 : W < 1100 ? 7 : 8;
    const lw = pitch * 0.46;
    // mask of the word
    const m = document.createElement("canvas");
    m.width = Math.round(W); m.height = Math.round(H);
    const mc = m.getContext("2d", { willReadFrequently: true });
    const fam = getComputedStyle(document.body).getPropertyValue("--font-sans");
    let fs = 100;
    mc.font = `${weight} ${fs}px ${fam}`;
    const meas = mc.measureText(text);
    const capH = (meas.actualBoundingBoxAscent || fs * 0.72) / fs;
    fs = Math.min((W * 0.98) / (meas.width / 100), (H * 0.96) / capH);
    mc.font = `${weight} ${fs}px ${fam}`;
    const m2 = mc.measureText(text);
    mc.fillStyle = "#000";
    mc.textBaseline = "alphabetic";
    const asc = m2.actualBoundingBoxAscent || fs * 0.72;
    const left = (W - m2.width) / 2 - (m2.actualBoundingBoxLeft || 0) * 0;
    mc.fillText(text, left, (H + asc) / 2);
    const img = mc.getImageData(0, 0, m.width, m.height).data;
    const step = 4;
    const n = Math.ceil(W / step) + 1;
    rows = [];
    for (let y = pitch / 2; y < H; y += pitch) {
      const yi = Math.min(m.height - 1, Math.round(y));
      const runs = [];
      let start = -1;
      for (let k = 0; k < n; k++) {
        const x = Math.min(m.width - 1, k * step);
        const on = img[(yi * m.width + x) * 4 + 3] > 120;
        if (on && start < 0) start = k;
        if (!on && start >= 0) { runs.push([start, k - 1]); start = -1; }
      }
      if (start >= 0) runs.push([start, n - 1]);
      if (runs.length) rows.push({ y, runs, off: new Float32Array(n), vel: new Float32Array(n), heat: new Float32Array(n) });
    }
    rows.lw = lw; rows.step = step; rows.n = n;
    if (reduced) rows.forEach((r, i) => { if (i % 3 === 1) r.heat.fill(1); });
    draw();
  }

  function draw() {
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.lineWidth = rows.lw;
    const step = rows.step;
    for (const r of rows) {
      for (const [a, b] of r.runs) {
        // printed line
        ctx.strokeStyle = colors["paper-ink"]; ctx.globalAlpha = 1;
        ctx.beginPath();
        for (let k = a; k <= b; k++) { const y = r.y + r.off[k]; k === a ? ctx.moveTo(k * step, y) : ctx.lineTo(k * step, y); }
        if (a === b) ctx.lineTo(a * step + 0.1, r.y + r.off[a]);
        ctx.stroke();
        // live ink where warm
        let hmax = 0;
        for (let k = a; k <= b; k++) if (r.heat[k] > hmax) hmax = r.heat[k];
        if (hmax < 0.04) continue;
        ctx.strokeStyle = colors["live"];
        let k = a;
        while (k < b) {
          const h = Math.round(r.heat[k] * 8) / 8;
          if (h < 0.05) { k++; continue; }
          ctx.globalAlpha = Math.min(1, h * 1.2);
          ctx.beginPath(); ctx.moveTo(k * step, r.y + r.off[k]);
          let j = k + 1;
          while (j <= b) { ctx.lineTo(j * step, r.y + r.off[j]); if (Math.round(r.heat[j] * 8) / 8 !== h) break; j++; }
          ctx.stroke();
          k = j;
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  const K = 70, C = 6, T = 900, R = coarse() ? 70 : 96;
  function step(dtAll) {
    const subs = Math.max(1, Math.ceil(dtAll / 0.008));
    let moving = false;
    for (let s = 0; s < subs; s++) moving = sub(dtAll / subs) || moving;
    draw();
    return moving || (P.inside && performance.now() - P.t < 120);
  }
  function sub(dt) {
    let moving = false;
    const now = performance.now();
    const fresh = P.inside && now - P.t < 120;
    const s = rows.step, n = rows.n;
    for (const r of rows) {
      const near = fresh && Math.abs(r.y - P.y) < R + 30;
      for (let k = 0; k < n; k++) {
        if (near) {
          const dx = k * s - P.x, dy = r.y + r.off[k] - P.y;
          const d = Math.hypot(dx, dy);
          if (d < R) {
            const f = (1 - d / R) ** 2;
            r.heat[k] = Math.max(r.heat[k], Math.min(1, f * 2.4));
            r.vel[k] += ((dy === 0 ? 1 : Math.sign(dy)) * 420 * f + P.vy * 0.4 * f) * dt;
          }
        }
        const lap = (k > 0 ? r.off[k - 1] : 0) + (k < n - 1 ? r.off[k + 1] : 0) - 2 * r.off[k];
        r.vel[k] += (-K * r.off[k] - C * r.vel[k] + T * lap) * dt;
        r.off[k] = Math.max(-40, Math.min(40, r.off[k] + r.vel[k] * dt));
        if (r.heat[k] > 0) r.heat[k] = Math.max(0, r.heat[k] - dt / 1.4);
        if (!moving && (Math.abs(r.off[k]) > 0.15 || Math.abs(r.vel[k]) > 0.5 || r.heat[k] > 0.004)) moving = true;
      }
    }
    return moving;
  }

  const loop = makeLoop(host, step);
  const onMove = (e) => {
    if (reduced) return;
    const r = host.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top, now = performance.now();
    const dtm = Math.max(8, now - P.t);
    if (P.inside) P.vy = Math.max(-900, Math.min(900, ((y - P.y) / dtm) * 1000));
    P.x = x; P.y = y; P.t = now; P.inside = true;
    loop.wake();
  };
  const onLeave = () => { P.inside = false; };
  host.addEventListener("pointermove", onMove, { passive: true });
  host.addEventListener("pointerdown", onMove, { passive: true });
  host.addEventListener("pointerleave", onLeave);
  host.addEventListener("pointercancel", onLeave);

  const loadColors = () => { colors = readColors(document.documentElement, ["paper-ink", "live"]); draw(); };
  colors = readColors(document.documentElement, ["paper-ink", "live"]);
  const unwatch = watchEnv(host, loadColors, build);
  const fontReady = document.fonts ? document.fonts.load(`${weight} 100px "Schibsted Grotesk"`).catch(() => {}) : Promise.resolve();
  build();
  fontReady.then(build);

  return () => {
    loop.destroy(); unwatch();
    host.removeEventListener("pointermove", onMove);
    host.removeEventListener("pointerdown", onMove);
    host.removeEventListener("pointerleave", onLeave);
    host.removeEventListener("pointercancel", onLeave);
    canvas.remove();
  };
}
