// The live figure: an SVG chart drawn in the paper's own axes.
// createPlot(container, { axes, series, compact }) ->
//   { setDigitized(map), setLive(result, {asPaper}), setGhost(result|null), highlight(key|null), destroy() }
// - axes: { x: {label,min,max,scale:'linear'|'log'}, y: {...} } (the paper's frame; never rescaled)
// - series: [{ key, label, source: 'model'|'data' }]; model series take --s1..--s5 in order
// - digitized: open circles in --paper-ink for model series, small filled dots for data series
// Redraws only change path `d` attributes, so slider input can redraw every frame.

const NS = "http://www.w3.org/2000/svg";
let uid = 0;

const el = (name, attrs = {}, parent) => {
  const n = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const MINUS = "−";
const SUP = { "-": "⁻", 0: "⁰", 1: "¹", 2: "²", 3: "³", 4: "⁴", 5: "⁵", 6: "⁶", 7: "⁷", 8: "⁸", 9: "⁹" };
const sup = (n) => String(n).split("").map((c) => SUP[c] ?? c).join("");

/** Tick/number formatting shared with the reader: tabular, true minus, ×10ⁿ for tiny values. */
export function formatNumber(v, step) {
  if (!Number.isFinite(v)) return "";
  if (v === 0) return "0";
  const a = Math.abs(v);
  let s;
  if (a >= 1e6 || a < 1e-3) {
    const e = Math.floor(Math.log10(a));
    let m = v / 10 ** e;
    m = Number(m.toPrecision(3));
    s = (m === 1 ? "" : m === -1 ? "-" : `${m}×`) + `10${sup(e)}`;
  } else if (step ? step >= 1000 && a >= 1000 : a >= 1e4) {
    s = `${Number((v / 1000).toPrecision(4))}k`;
  } else {
    const d = step ? Math.min(6, Math.max(0, -Math.floor(Math.log10(step) + 1e-9))) : a >= 100 ? 0 : a >= 1 ? 2 : 3;
    s = v.toFixed(d);
    if (!step && s.includes(".")) s = s.replace(/\.?0+$/, "");
  }
  return s.replace(/^-/, MINUS);
}

function niceStep(span, count) {
  const raw = span / Math.max(1, count);
  const p = 10 ** Math.floor(Math.log10(raw));
  const f = raw / p;
  return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
}

function linearTicks(min, max, count) {
  const step = niceStep(max - min, count);
  const out = [];
  const start = Math.ceil(min / step - 1e-9);
  for (let i = start; i * step <= max + step * 1e-9; i++) out.push(Number((i * step).toPrecision(12)));
  return { ticks: out, step };
}

function logTicks(min, max, count) {
  const lo = Math.floor(Math.log10(min) + 1e-9), hi = Math.ceil(Math.log10(max) - 1e-9);
  const decades = hi - lo;
  let mult = [1];
  if (decades <= 2) mult = [1, 2, 5];
  else if (decades <= 4 && count >= 5) mult = [1, 3];
  let every = Math.max(1, Math.ceil(decades / Math.max(2, count)));
  const out = [];
  for (let e = lo; e <= hi; e += every) for (const m of mult) {
    const v = m * 10 ** e;
    if (v >= min * (1 - 1e-9) && v <= max * (1 + 1e-9)) out.push(v);
  }
  return { ticks: out, step: null };
}

function domain(ax) {
  const log = ax?.scale === "log";
  let min = Number(ax?.min), max = Number(ax?.max);
  if (!Number.isFinite(min)) min = log ? 1 : 0;
  if (!Number.isFinite(max)) max = min + 1;
  if (max < min) [min, max] = [max, min];
  if (log) {
    if (max <= 0) max = 1;
    if (min <= 0) min = max / 1000;
  }
  if (max === min) { min -= 0.5 || 1; max += 0.5; }
  return { log, min, max, t0: log ? Math.log10(min) : min, t1: log ? Math.log10(max) : max };
}

export function createPlot(container, { axes = {}, series = [], compact = false } = {}) {
  const id = `plot${++uid}`;
  const X = domain(axes.x), Y = domain(axes.y);
  const model = series.filter((s) => s.source !== "data");
  const data = series.filter((s) => s.source === "data");
  const colorOf = new Map(model.map((s, i) => [s.key, { color: `var(--s${(i % 5) + 1})`, dash: i >= 5 ? "7 4" : "" }]));

  const root = document.createElement("div");
  root.className = `plot${compact ? " plot--compact" : ""}`;
  const area = document.createElement("div");
  area.className = "plot__area";
  root.appendChild(area);

  const svg = el("svg", { class: "plot__svg", role: "img", "aria-labelledby": `${id}-t ${id}-d`, preserveAspectRatio: "none" }, area);
  const title = el("title", { id: `${id}-t` }, svg);
  title.textContent = `Live figure: ${model.map((s) => s.label).join(", ") || "simulation"}`;
  const desc = el("desc", { id: `${id}-d` }, svg);
  const rangeText = (ax, D) => `${ax?.label || "value"} from ${formatNumber(D.min)} to ${formatNumber(D.max)}${D.log ? " on a log scale" : ""}`;
  desc.textContent = `Horizontal axis: ${rangeText(axes.x, X)}. Vertical axis: ${rangeText(axes.y, Y)}. Open circles are points read off the printed figure${data.length ? "; filled dots are the paper's measured data" : ""}.`;

  const clip = el("clipPath", { id: `${id}-c` }, el("defs", {}, svg));
  const clipRect = el("rect", {}, clip);
  const gGrid = el("g", { class: "plot__grid", "aria-hidden": "true" }, svg);
  const gAxes = el("g", { class: "plot__axes", "aria-hidden": "true" }, svg);
  const gPlot = el("g", { "clip-path": `url(#${id}-c)` }, svg);
  const gGhost = el("g", { class: "plot__ghost" }, gPlot);
  const gLive = el("g", { class: "plot__live" }, gPlot);
  const gDig = el("g", { class: "plot__dig" }, gPlot);
  const gData = el("g", { class: "plot__data" }, gPlot);

  const ghostPath = new Map(), livePath = new Map(), digPath = new Map(), dataPath = new Map();
  for (const s of model) {
    const c = colorOf.get(s.key);
    ghostPath.set(s.key, el("path", { d: "", stroke: c.color, "data-key": s.key }, gGhost));
    livePath.set(s.key, el("path", { d: "", stroke: c.color, "stroke-dasharray": c.dash || "none", "data-key": s.key }, gLive));
    digPath.set(s.key, el("path", { d: "", "data-key": s.key }, gDig));
  }
  for (const s of data) dataPath.set(s.key, el("path", { d: "", "data-key": s.key }, gData));

  // legend (HTML so it wraps and reads like the rest of the page)
  if (!compact || model.length > 1) {
    const legend = document.createElement("ul");
    legend.className = "plot__legend";
    legend.setAttribute("role", "list");
    legend.setAttribute("aria-label", "Legend");
    legend.innerHTML = model.map((s) => {
      const c = colorOf.get(s.key);
      return `<li data-key="${esc(s.key)}"><svg viewBox="0 0 22 10" aria-hidden="true"><path d="M1 5h20" stroke="${c.color}" stroke-width="2.5" stroke-linecap="round"${c.dash ? ` stroke-dasharray="${c.dash}"` : ""}/></svg>${esc(s.label)}</li>`;
    }).join("")
      + `<li class="plot__legend-paper" data-role="dig"><svg viewBox="0 0 22 10" aria-hidden="true"><circle cx="11" cy="5" r="3.5" fill="none" stroke="var(--paper-ink)" stroke-width="1.5"/></svg>Read off the paper</li>`
      + data.map((s) => `<li data-key="${esc(s.key)}"><svg viewBox="0 0 22 10" aria-hidden="true"><circle cx="11" cy="5" r="2.6" fill="var(--paper-ink)"/></svg>${esc(s.label)}</li>`).join("")
      + `<li class="plot__legend-ghost" data-role="ghost" hidden><svg viewBox="0 0 22 10" aria-hidden="true"><path d="M1 5h20" stroke="var(--ink-3)" stroke-width="1.6" stroke-dasharray="3 3"/></svg>At the paper's values</li>`;
    root.appendChild(legend);
  }
  container.appendChild(root);

  let W = 0, H = 0, M = { l: 40, r: 12, t: 10, b: 36 };
  let digitized = {}, live = null, ghost = null;

  const tx = (v) => (X.log ? (v > 0 ? Math.log10(v) : NaN) : v);
  const ty = (v) => (Y.log ? (v > 0 ? Math.log10(v) : NaN) : v);
  const sx = (v) => M.l + ((tx(v) - X.t0) / (X.t1 - X.t0)) * (W - M.l - M.r);
  const sy = (v) => H - M.b - ((ty(v) - Y.t0) / (Y.t1 - Y.t0)) * (H - M.t - M.b);
  const LIM = 1e5;
  const clampPx = (p) => (p > LIM ? LIM : p < -LIM ? -LIM : p);

  function linePath(xs, ys) {
    if (!xs || !ys) return "";
    let d = "", pen = false;
    const n = Math.min(xs.length, ys.length);
    for (let i = 0; i < n; i++) {
      const px = sx(xs[i]), py = sy(ys[i]);
      if (!Number.isFinite(px) || !Number.isFinite(py)) { pen = false; continue; }
      d += `${pen ? "L" : "M"}${clampPx(px).toFixed(1)} ${clampPx(py).toFixed(1)}`;
      pen = true;
    }
    return d;
  }
  function dotsPath(points, r) {
    let d = "";
    for (const pt of points || []) {
      const px = sx(pt?.[0]), py = sy(pt?.[1]);
      if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
      d += `M${(px - r).toFixed(1)} ${py.toFixed(1)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
    }
    return d;
  }

  function drawFrame() {
    const xt = X.log ? logTicks(X.min, X.max, Math.max(2, Math.floor(W / 80))) : linearTicks(X.min, X.max, Math.max(2, Math.floor(W / (compact ? 90 : 80))));
    const yt = Y.log ? logTicks(Y.min, Y.max, Math.max(2, Math.floor(H / 48))) : linearTicks(Y.min, Y.max, Math.max(2, Math.floor(H / (compact ? 56 : 48))));
    const yLabels = yt.ticks.map((v) => formatNumber(v, yt.step));
    const longest = Math.max(1, ...yLabels.map((s) => s.length));
    M = compact
      ? { l: Math.round(longest * 6.6 + 10), r: 8, t: 8, b: 22 }
      : { l: Math.round(longest * 6.8 + 14 + (axes.y?.label ? 18 : 0)), r: 14, t: 12, b: axes.x?.label ? 44 : 26 };
    const pl = M.l, pr = W - M.r, pt = M.t, pb = H - M.b;
    clipRect.setAttribute("x", pl - 6); clipRect.setAttribute("y", pt - 6);
    clipRect.setAttribute("width", Math.max(0, pr - pl + 12)); clipRect.setAttribute("height", Math.max(0, pb - pt + 12));

    let grid = "";
    for (const v of yt.ticks) { const y = sy(v).toFixed(1); grid += `<path d="M${pl} ${y}H${pr}"/>`; }
    for (const v of xt.ticks) { const x = sx(v).toFixed(1); grid += `<path d="M${x} ${pt}V${pb}"/>`; }
    gGrid.innerHTML = grid;

    let ax = `<path class="plot__axis" d="M${pl} ${pt}V${pb}H${pr}"/>`;
    yt.ticks.forEach((v, i) => { ax += `<text class="axis-text" x="${pl - 8}" y="${sy(v).toFixed(1)}" text-anchor="end" dominant-baseline="middle">${esc(yLabels[i])}</text>`; });
    let lastRight = -Infinity;
    for (const v of xt.ticks) {
      const s = formatNumber(v, xt.step), x = sx(v);
      const half = s.length * 3.4;
      if (x - half < lastRight + 6) continue; // never let tick labels collide
      lastRight = x + half;
      ax += `<path class="plot__tick" d="M${x.toFixed(1)} ${pb}v4"/><text class="axis-text" x="${x.toFixed(1)}" y="${pb + 16}" text-anchor="middle">${esc(s)}</text>`;
    }
    if (!compact && axes.x?.label) ax += `<text class="plot__axis-label" x="${((pl + pr) / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle">${esc(axes.x.label)}${X.log ? " (log)" : ""}</text>`;
    if (!compact && axes.y?.label) ax += `<text class="plot__axis-label" transform="translate(13 ${((pt + pb) / 2).toFixed(1)}) rotate(-90)" text-anchor="middle">${esc(axes.y.label)}${Y.log ? " (log)" : ""}</text>`;
    gAxes.innerHTML = ax;
    fitAxisLabels();
  }

  // A long axis label (a model sometimes writes a sentence) must stay inside the chart:
  // drop a trailing parenthetical first, then cut with an ellipsis; the full text stays in a tooltip.
  function fitAxisLabels() {
    for (const el of gAxes.querySelectorAll(".plot__axis-label")) {
      const isY = el.hasAttribute("transform");
      const room = (isY ? H : W) - 12;
      const full = el.textContent;
      try {
        if (el.getComputedTextLength() <= room) continue;
        let s = full.replace(/\s*\([^()]*\)\s*$/, "");
        el.textContent = s;
        while (s.length > 4 && el.getComputedTextLength() > room) { s = s.slice(0, -2).trimEnd(); el.textContent = s + "…"; }
      } catch { continue; } // not rendered yet: nothing to measure
      const t = document.createElementNS("http://www.w3.org/2000/svg", "title"); t.textContent = full; el.appendChild(t);
    }
  }

  function drawDigitized() {
    for (const [k, p] of digPath) p.setAttribute("d", dotsPath(digitized[k], 3.5));
    for (const [k, p] of dataPath) p.setAttribute("d", dotsPath(digitized[k], 2.6));
    const legendDig = root.querySelector('[data-role="dig"]');
    if (legendDig) legendDig.hidden = ![...digPath.keys()].some((k) => digitized[k]?.length);
  }
  function drawSeries(map, result) {
    for (const [k, p] of map) p.setAttribute("d", result ? linePath(result.x, result.series?.[k]) : "");
  }
  function drawAll() {
    if (!W || !H) return;
    drawFrame();
    drawDigitized();
    drawSeries(livePath, live);
    drawSeries(ghostPath, ghost);
  }

  const applySize = (w, h) => {
    w = Math.round(w); h = Math.round(h);
    if (!w || !h || (w === W && h === H)) return;
    W = w; H = h;
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.setAttribute("width", W); svg.setAttribute("height", H);
    drawAll();
  };
  // measure directly too: ResizeObserver only reports on rendered frames, which a
  // background tab may not produce
  const measure = () => { if (!W) { const r = area.getBoundingClientRect(); applySize(r.width, r.height); } };
  const ro = new ResizeObserver((entries) => { const r = entries[0].contentRect; applySize(r.width, r.height); });
  ro.observe(area);

  return {
    setDigitized(map) { digitized = map || {}; measure(); if (W) drawDigitized(); },
    setLive(result, { asPaper = false } = {}) {
      live = result || null;
      measure();
      root.dataset.atPaper = String(!!asPaper);
      if (W) drawSeries(livePath, live);
    },
    setGhost(result) {
      ghost = result || null;
      root.dataset.ghost = String(!!ghost);
      const lg = root.querySelector('[data-role="ghost"]');
      if (lg) lg.hidden = !ghost;
      if (W) drawSeries(ghostPath, ghost);
    },
    highlight(key) {
      if (key) root.dataset.hl = key; else delete root.dataset.hl;
      for (const m of [livePath, ghostPath, digPath, dataPath]) for (const [k, p] of m) p.classList.toggle("is-hl", k === key);
      root.querySelectorAll(".plot__legend li[data-key]").forEach((li) => li.classList.toggle("is-hl", li.dataset.key === key));
    },
    destroy() { ro.disconnect(); root.remove(); },
  };
}
