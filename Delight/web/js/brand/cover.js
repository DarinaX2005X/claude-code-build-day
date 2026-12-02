// Generated cover for a paper/article card: its own figure, printed, with markers.
// On hover/focus of the card the live ink runs along the curves from left to right.
// initCover(card, host, preview, { status }) -> destroy()
// preview: { x: number[], series: { key: number[] } }
import { readColors, sizeCanvas, watchEnv, prefersReduced } from "./life.js";

export function initCover(card, host, preview, { status = "reproduced" } = {}) {
  const canvas = document.createElement("canvas");
  canvas.className = "deco";
  canvas.setAttribute("aria-hidden", "true");
  host.appendChild(canvas);
  const keys = Object.keys(preview?.series || {});
  const xs = preview?.x || [];
  let ctx, W = 0, H = 0, colors = {}, t = 0, target = 0, raf = 0, last = 0;
  const reduced = prefersReduced();

  const all = keys.flatMap((k) => preview.series[k]).filter(Number.isFinite);
  const yMin = Math.min(0, ...all), yMax = Math.max(...all, 1e-9);
  const xMin = Math.min(...xs), xMax = Math.max(...xs);

  const layout = () => {
    const r = host.getBoundingClientRect();
    W = r.width; H = r.height;
    if (!W || !H) return;
    ctx = sizeCanvas(canvas, W, H);
    draw();
  };
  const px = (x) => 18 + ((x - xMin) / (xMax - xMin || 1)) * (W - 36);
  const py = (y) => H - 18 - ((y - yMin) / (yMax - yMin || 1)) * (H - 40);

  function line(arr, upTo) {
    ctx.beginPath();
    const n = arr.length;
    const lim = upTo * (n - 1);
    for (let i = 0; i < n; i++) {
      if (i > lim + 1) break;
      let x = xs[i], y = arr[i];
      if (i > lim) { const f = lim - (i - 1); x = xs[i - 1] + (xs[i] - xs[i - 1]) * f; y = arr[i - 1] + (arr[i] - arr[i - 1]) * f; }
      i ? ctx.lineTo(px(x), py(y)) : ctx.moveTo(px(x), py(y));
    }
    ctx.stroke();
  }

  function draw() {
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = colors.rule; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(18.5, 14); ctx.lineTo(18.5, H - 17.5); ctx.lineTo(W - 14, H - 17.5); ctx.stroke();
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    const series = ["s1", "s2", "s3", "s4", "s5"];
    keys.forEach((k, si) => {
      const arr = preview.series[k];
      ctx.globalAlpha = 0.9; ctx.strokeStyle = colors["paper-ink"]; ctx.lineWidth = 1.3;
      line(arr, 1);
      const every = Math.max(2, Math.round(arr.length / 9));
      ctx.lineWidth = 1.2; ctx.fillStyle = colors.paper;
      for (let i = Math.floor(every / 2); i < arr.length; i += every) {
        ctx.beginPath(); ctx.arc(px(xs[i]), py(arr[i]), 2.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      if (t > 0.001) {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = status === "failed" ? colors.fail : colors[series[si % 5]];
        ctx.lineWidth = 2.4;
        line(arr, t);
      }
    });
    ctx.globalAlpha = 1;
  }

  const tick = (now) => {
    raf = 0;
    const dt = last ? Math.min(48, now - last) / 1000 : 0.016;
    last = now;
    const dir = Math.sign(target - t);
    t = Math.max(0, Math.min(1, t + dir * dt / (target ? 0.7 : 0.35)));
    draw();
    if (t !== target) raf = requestAnimationFrame(tick); else last = 0;
  };
  const go = (v) => {
    target = v;
    if (reduced) { t = v; draw(); return; }
    if (!raf) raf = requestAnimationFrame(tick);
  };
  const on = () => go(1), off = () => go(0);
  const onOut = (e) => { if (!card.contains(e.relatedTarget)) off(); };
  card.addEventListener("pointerenter", on);
  card.addEventListener("pointerleave", off);
  card.addEventListener("focusin", on);
  card.addEventListener("focusout", onOut);

  const names = ["paper-ink", "rule", "paper", "fail", "s1", "s2", "s3", "s4", "s5"];
  const loadColors = () => { colors = readColors(document.documentElement, names); draw(); };
  colors = readColors(document.documentElement, names);
  const unwatch = watchEnv(host, loadColors, layout);
  layout();

  return () => {
    cancelAnimationFrame(raf); unwatch();
    card.removeEventListener("pointerenter", on);
    card.removeEventListener("pointerleave", off);
    card.removeEventListener("focusin", on);
    card.removeEventListener("focusout", onOut);
    canvas.remove();
  };
}
