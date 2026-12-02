// SVG plot for the build view, same API as /js/chart/plot.js:
// createPlot(container, {axes, series, compact}) -> {setDigitized, setLive, setGhost, highlight, destroy}
// Used when the shared chart module is not available. Colours come from CSS tokens, so the
// theme switch needs no redraw. Digitized points land one by one; a new live curve draws in.

const NS = 'http://www.w3.org/2000/svg';
let uid = 0;

function niceTicks(min, max, count) {
  const span = max - min;
  if (!(span > 0)) return [min];
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count) ?? raw;
  const out = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return out;
}
function logTicks(min, max) {
  const out = [];
  for (let e = Math.ceil(Math.log10(min)); e <= Math.floor(Math.log10(max)); e++) out.push(10 ** e);
  return out;
}
function fmt(v) {
  const a = Math.abs(v);
  if (a === 0) return '0';
  if (a >= 1e5 || a < 1e-3) return v.toExponential(0).replace('e+', 'e');
  if (a >= 1000) return Math.round(v).toLocaleString('en-US');
  return String(Number(v.toPrecision(3)));
}
const el = (name, attrs = {}) => {
  const n = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  return n;
};

export function createPlot(container, { axes, series = [], compact = false } = {}) {
  const id = `pp${++uid}`;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const W = 480, H = 360;
  const m = compact ? { l: 40, r: 10, t: 10, b: 28 } : { l: 52, r: 14, t: 14, b: 40 };
  const pw = W - m.l - m.r, ph = H - m.t - m.b;
  const ax = axes?.x ?? { min: 0, max: 1 }, ay = axes?.y ?? { min: 0, max: 1 };
  const lx = ax.scale === 'log' && ax.min > 0, ly = ay.scale === 'log' && ay.min > 0;
  const tx = (v) => (lx ? Math.log10(v) : v), ty = (v) => (ly ? Math.log10(v) : v);
  const X = (v) => m.l + ((tx(v) - tx(ax.min)) / (tx(ax.max) - tx(ax.min) || 1)) * pw;
  const Y = (v) => m.t + ph - ((ty(v) - ty(ay.min)) / (ty(ay.max) - ty(ay.min) || 1)) * ph;
  const ok = (x, y) => Number.isFinite(x) && Number.isFinite(y) && (!lx || x > 0) && (!ly || y > 0);

  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'pp', role: 'img', preserveAspectRatio: 'xMidYMid meet' });
  const title = el('title');
  title.textContent = `Plot of ${axes?.y?.label || 'y'} against ${axes?.x?.label || 'x'}`;
  svg.append(title);
  const clip = el('clipPath', { id: `${id}c` });
  clip.append(el('rect', { x: m.l, y: m.t - 4, width: pw, height: ph + 8 }));
  const defs = el('defs');
  defs.append(clip);
  svg.append(defs);

  // grid + ticks
  const grid = el('g', { class: 'pp-grid' });
  const ticksX = lx ? logTicks(ax.min, ax.max) : niceTicks(ax.min, ax.max, compact ? 4 : 6);
  const ticksY = ly ? logTicks(ay.min, ay.max) : niceTicks(ay.min, ay.max, compact ? 4 : 5);
  for (const v of ticksX) {
    grid.append(el('line', { x1: X(v), x2: X(v), y1: m.t, y2: m.t + ph }));
    const t = el('text', { x: X(v), y: m.t + ph + 16, class: 'axis-text', 'text-anchor': 'middle' });
    t.textContent = fmt(v);
    grid.append(t);
  }
  for (const v of ticksY) {
    grid.append(el('line', { x1: m.l, x2: m.l + pw, y1: Y(v), y2: Y(v) }));
    const t = el('text', { x: m.l - 6, y: Y(v) + 4, class: 'axis-text', 'text-anchor': 'end' });
    t.textContent = fmt(v);
    grid.append(t);
  }
  svg.append(grid);
  svg.append(el('path', { class: 'pp-axis', d: `M${m.l} ${m.t}V${m.t + ph}H${m.l + pw}` }));
  if (!compact) {
    const xl = el('text', { x: m.l + pw, y: H - 6, class: 'axis-text', 'text-anchor': 'end' });
    xl.textContent = axes?.x?.label ?? '';
    svg.append(xl);
  }

  const ghostG = el('g', { class: 'pp-ghost', 'clip-path': `url(#${id}c)` });
  const liveG = el('g', { class: 'pp-live', 'clip-path': `url(#${id}c)` });
  const ptsG = el('g', { class: 'pp-pts' });
  svg.append(ghostG, ptsG, liveG);
  container.append(svg);

  const colorIndex = new Map();
  series.forEach((s, i) => colorIndex.set(s.key, i % 5));
  const colorOf = (k) => {
    if (!colorIndex.has(k)) colorIndex.set(k, colorIndex.size % 5);
    return `var(--s${colorIndex.get(k) + 1})`;
  };

  function pathFor(xs, ys) {
    let d = '', pen = false;
    for (let i = 0; i < xs.length; i++) {
      const x = +xs[i], y = +ys[i];
      if (!ok(x, y)) { pen = false; continue; }
      d += `${pen ? 'L' : 'M'}${X(x).toFixed(1)} ${Y(Math.max(Math.min(y, ay.max * 4 + 1e9), -1e12)).toFixed(1)}`;
      pen = true;
    }
    return d;
  }
  function drawResult(g, result, { animate, ghost }) {
    g.replaceChildren();
    if (!result?.x || !result.series) return;
    for (const [k, ys] of Object.entries(result.series)) {
      const d = pathFor(result.x, ys);
      if (!d) continue;
      const p = el('path', { d, 'data-key': k, style: `stroke:${ghost ? 'var(--ink-3)' : colorOf(k)}` });
      g.append(p);
      if (animate && !reduced) {
        p.setAttribute('pathLength', '1');
        p.style.strokeDasharray = '1';
        p.style.strokeDashoffset = '1';
        p.getBoundingClientRect();
        p.style.transition = 'stroke-dashoffset 900ms cubic-bezier(.65,0,.35,1)';
        requestAnimationFrame(() => { p.style.strokeDashoffset = '0'; });
        p.addEventListener('transitionend', () => { p.removeAttribute('pathLength'); p.style.strokeDasharray = ''; p.style.strokeDashoffset = ''; p.style.transition = ''; }, { once: true });
      }
    }
  }

  return {
    setDigitized(map) {
      ptsG.replaceChildren();
      let i = 0;
      for (const [k, pts] of Object.entries(map || {})) {
        for (const [x, y] of pts || []) {
          if (!ok(x, y)) continue;
          const c = el('circle', { cx: X(x).toFixed(1), cy: Y(y).toFixed(1), r: 3.5, 'data-key': k });
          if (!reduced) c.style.animationDelay = `${Math.min(i * 12, 900)}ms`;
          ptsG.append(c);
          i++;
        }
      }
    },
    setLive(result, { animate = true } = {}) { drawResult(liveG, result, { animate, ghost: false }); },
    setGhost(result) { drawResult(ghostG, result, { animate: false, ghost: true }); },
    highlight(key) {
      svg.classList.toggle('pp--focus', Boolean(key));
      for (const n of svg.querySelectorAll('[data-key]')) n.classList.toggle('is-on', n.dataset.key === key);
    },
    destroy() { svg.remove(); },
  };
}
