// The Seam: Coalmine's signature. A living cross-section of rock under the page.
//
// hero   : attackers (each in its identity hue) bore tunnels from the edges toward the chamber where
//          the canary token lives. The agent's guard ring stops them; they back off, branch and try
//          another angle. One gets through, the ring cracks and the canary flies out along its tunnel
//          (a breach, proven by the canary leaving). Then the fix: the ring seals green, the tunnel is
//          stitched shut, a new canary settles, the rock fills the old tunnels. The loop repeats.
// finale : the same rock seen at rest. The name is carved into it, the canary sits in the bowl of
//          the first "o", every tunnel is stitched green, and a regression pulse runs along them.
//
// The pointer pushes the strata apart and they flow back (fine pointers only).
// Decorative: aria-hidden canvas, pointer-events none, no network, paused offscreen and on hidden tabs,
// one still frame under prefers-reduced-motion, 30 fps on small or coarse-pointer screens.

import { rng, hashString } from './glyph.js';

const BIRD = 'M13 4.4a2.6 2.6 0 0 1 2.5 1.9l2.4.9-2.5.9a5.8 5.8 0 0 1-3.6 5.6C10 14.8 7.2 15.6 4 15.4l-2.2 1.4.8-2.6C2.4 11 4.6 8.6 8 8.3c1-.1 1.8-.4 2.4-1A2.6 2.6 0 0 1 13 4.4Zm.2 1.7a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6Z';
const WEIGHTS = [0.05, 0.075, 0.045, 0.06, 0.17, 0.16, 0.2, 0.24];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (t) => t * t * (3 - 2 * t);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);

/**
 * mountSeam(host, options) → { dispose, renderAt(t) }
 * host     : positioned element; the canvas is inserted as its first child, behind content.
 * options  : mode 'hero' | 'finale' (default 'hero')
 *            seed  string, changes the rock and the attack plan (default 'coalmine')
 *            avoid Element whose bottom edge the ground line must stay below (keeps text on clear air)
 *            ground fraction of host height for the ground line when nothing is avoided (hero .46, finale .3)
 *            word  carved name for the finale (default 'coalmine')
 */
export function mountSeam(host, options = {}) {
  const mode = options.mode === 'finale' ? 'finale' : 'hero';
  const seed = options.seed ?? 'coalmine';
  const word = options.word ?? 'coalmine';
  const avoid = options.avoid ?? null;
  const groundFrac = options.ground ?? (mode === 'hero' ? 0.46 : 0.3);

  host.classList.add('cm-seam');
  const canvas = document.createElement('canvas');
  canvas.className = 'cm-seam__canvas cm-deco';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.setAttribute('role', 'presentation');
  host.prepend(canvas);
  const ctx = canvas.getContext('2d', { alpha: true });
  const bird = new Path2D(BIRD);

  const mqReduce = matchMedia('(prefers-reduced-motion: reduce)');
  const mqFine = matchMedia('(hover: hover) and (pointer: fine)');
  const mqDark = matchMedia('(prefers-color-scheme: dark)');

  let W = 0, H = 0, dpr = 1, groundY = 0, M = 60, small = false, coalTop = 0, textRect = null;
  const full = mode === 'hero' && options.full !== false;
  let col = {};
  let xs = new Float32Array(0);
  let base = [];           // base[k] = Float32Array of y per sample, k = 0 (surface) .. 8 (bottom)
  let disp = [], vel = []; // pointer displacement per boundary per sample
  let plan = null;         // hero plan or finale layout
  let grain = null, grainPattern = null, wordCanvas = null;
  let visible = true, raf = 0, last = 0, t0 = performance.now(), disposed = false;
  const pointer = { x: -1e4, y: -1e4, on: false };

  // ---------- colours ----------
  function readColors() {
    const cs = getComputedStyle(host);
    const g = (n) => cs.getPropertyValue(n).trim();
    col = {
      bands: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => g(`--seam-${i}`)),
      bed: g('--seam-bed'), void: g('--seam-void'), edge: g('--seam-void-edge'),
      grain: parseFloat(g('--seam-grain')) || 0.07,
      canary: g('--canary') || '#d9a441', breach: g('--breach') || '#d64545', fixed: g('--fixed') || '#2f9e6b', ink: g('--ink') || '#222222', ink3: g('--ink-3') || '#777777',
      surface: g('--surface') || '#ffffff', canvas: g('--canvas') || '#f5f3ee',
      ids: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => g(`--id-${i}`)),
    };
  }

  // ---------- geometry ----------
  function noiseFn(r) {
    const p = [r() * 6.28, r() * 6.28, r() * 6.28], f = [0.8 + r() * 0.5, 2 + r() * 0.8, 4.6 + r() * 1.4];
    return (u) => Math.sin(u * f[0] + p[0]) * 0.6 + Math.sin(u * f[1] + p[1]) * 0.3 + Math.sin(u * f[2] + p[2]) * 0.1;
  }

  function layout() {
    const rect = host.getBoundingClientRect();
    W = Math.max(1, Math.round(rect.width)); H = Math.max(1, Math.round(rect.height));
    small = W < 768 || !mqFine.matches;
    dpr = Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);

    textRect = null;
    if (avoid) {
      // the union of the avoided block's children: the real ink, not the full-width container
      let a = avoid.getBoundingClientRect();
      const kids = [...avoid.children].map((c) => c.getBoundingClientRect()).filter((b) => b.width && b.height);
      if (kids.length) {
        const l = Math.min(...kids.map((b) => b.left)), t = Math.min(...kids.map((b) => b.top));
        const rr = Math.max(...kids.map((b) => b.right)), bb = Math.max(...kids.map((b) => b.bottom));
        a = { left: l, top: t, width: rr - l, height: bb - t, bottom: bb };
      }
      textRect = { x: a.left - rect.left, y: a.top - rect.top, w: a.width, h: a.height };
    }
    let gy = H * groundFrac;
    if (full) {
      // hero: the whole field is rock; the text stands on the pale upper strata, the coal seam runs below it
      gy = -24;
      coalTop = clamp(textRect ? textRect.y + textRect.h + (small ? 16 : 28) : H * 0.55, H * 0.3, H - 150);
    } else {
      if (textRect) gy = Math.max(gy, textRect.y + textRect.h + (small ? 20 : 32));
      gy = clamp(gy, 40, Math.max(40, H - 120));
    }
    groundY = gy;

    M = clamp(Math.round(W / 14), 32, 140);
    xs = new Float32Array(M + 1);
    for (let j = 0; j <= M; j++) xs[j] = (W * j) / M;

    const r = rng(hashString(`seam:${seed}`));
    const fold = noiseFn(r);
    const depth = H - groundY;
    const total = WEIGHTS.reduce((a, b) => a + b, 0);
    base = []; disp = []; vel = [];
    let acc = 0;
    const UP = [0, 0.2, 0.46, 0.68, 1], DOWN = [0, 0.22, 0.46, 0.72, 1];
    for (let k = 0; k <= 8; k++) {
      const own = noiseFn(r);
      const by = full
        ? (k <= 4 ? groundY + (coalTop - groundY) * UP[k] : coalTop + (H - coalTop) * DOWN[k - 4])
        : groundY + (depth * acc) / total;
      const amp = k === 0 ? 5 : Math.min(depth * 0.035, 16) * (0.6 + r() * 0.8);
      const foldAmp = k === 0 ? 4 : Math.min(depth * 0.06, 26);
      const arr = new Float32Array(M + 1);
      for (let j = 0; j <= M; j++) {
        const u = (xs[j] / Math.max(W, 1)) * 3.2;
        arr[j] = k === 8 ? H + 4 : by + fold(u) * foldAmp + own(u * 1.4) * amp;
      }
      base.push(arr);
      disp.push(new Float32Array(M + 1)); vel.push(new Float32Array(M + 1));
      if (k < 8) acc += WEIGHTS[k];
    }
    // keep bands ordered after noise
    for (let k = 1; k <= 8; k++) for (let j = 0; j <= M; j++) base[k][j] = Math.max(base[k][j], base[k - 1][j] + 4);

    plan = mode === 'hero' ? heroPlan() : finalePlan();
  }

  const boundaryAt = (k, x) => {
    const fj = clamp((x / W) * M, 0, M);
    const j = Math.floor(fj), u = fj - j, j2 = Math.min(M, j + 1);
    return base[k][j] * (1 - u) + base[k][j2] * u;
  };

  // ---------- hero plan: deterministic from seed and size ----------
  function heroPlan() {
    const r = rng(hashString(`plan:${seed}`));
    const cx = W * (options.cavityX ?? 0.5);
    const cy = (boundaryAt(4, cx) + boundaryAt(5, cx)) / 2;
    const rx = clamp(W * 0.045, 24, 52), ry = rx * 0.6;
    const ringRx = rx * (small ? 2.1 : 2.5), ringRy = ry * (small ? 2.3 : 2.7);
    const nA = small ? 3 : 6;
    const breacher = Math.floor(r() * nA);
    const attackers = [];
    let latestEnd = 0;
    for (let i = 0; i < nA; i++) {
      const side = i % 3 === 2 ? 'bottom' : i % 2 ? 'right' : 'left';
      let sx, sy;
      if (side === 'bottom') { sx = W * (0.15 + r() * 0.7); sy = H + 6; }
      else {
        sx = side === 'left' ? -8 : W + 8;
        const lo = full ? Math.min(H - 40, coalTop - 40) : groundY + 24;
        sy = lo + r() * Math.max(10, H - lo - 30);
      }
      const baseAng = Math.atan2(sy - cy, sx - cx);
      const attempts = [];
      let start = 0.5 + i * (small ? 0.75 : 0.55) + r() * 0.4;
      let from = [sx, sy];
      const tries = i === breacher ? 2 : 1 + (r() < 0.6 ? 1 : 0);
      for (let a = 0; a < tries; a++) {
        const ang = baseAng + (a === 0 ? (r() - 0.5) * 0.7 : (r() < 0.5 ? -1 : 1) * (0.55 + r() * 0.5));
        const end = [cx + Math.cos(ang) * ringRx, cy + Math.sin(ang) * ringRy];
        const len = Math.hypot(end[0] - from[0], end[1] - from[1]);
        const dur = clamp(len / (small ? 120 : 150), 1.6, 3.8);
        const wob = (r() - 0.5) * 0.5 * len;
        const breach = i === breacher && a === tries - 1;
        attempts.push({ from, end, start, dur, wob, phase: r() * 6.28, breach, ang });
        // back off along this path, branch from 60 % of it
        const s = attempts[attempts.length - 1];
        from = pathPoint(s, 0.6);
        start = start + dur + 0.9 + r() * 0.5;
      }
      const lastA = attempts[attempts.length - 1];
      latestEnd = Math.max(latestEnd, lastA.start + lastA.dur);
      attackers.push({ hue: col.ids[i % 8], attempts });
    }
    // recon probes: short bores from the sides into the upper strata that stop well short of anything
    const probes = [];
    const sideRoom = textRect ? Math.max(0, Math.min(textRect.x, W - textRect.x - textRect.w)) : W * 0.2;
    if (full && options.probes && sideRoom >= 90) {
      const nP = small ? 2 : 6;
      for (let i = 0; i < nP; i++) {
        const left = i % 2 === 0;
        const sy = 40 + r() * Math.max(10, coalTop - 80);
        const reach = Math.max(60, Math.min(sideRoom * (0.5 + r() * 0.5), W * 0.28));
        const ex = left ? reach : W - reach, ey = sy + (r() - 0.5) * 60;
        const start = 0.2 + i * 0.9 + r() * 0.5;
        probes.push({ hue: col.ids[(i + 3) % 8], a: { from: [left ? -8 : W + 8, sy], end: [ex, ey], start, dur: 1.8 + r() * 1.4, wob: (r() - 0.5) * 50, phase: r() * 6.28 } });
      }
    }
    // the breach lands after everyone has tried at least once
    const b = attackers[breacher].attempts.at(-1);
    const tB = Math.max(b.start + b.dur, latestEnd - 0.4);
    b.dur = tB - b.start;
    const tIn = tB + 0.45;          // through the ring into the chamber
    const tOut = tIn + 1.5;         // canary out to the edge
    const tFix = tOut + 0.6;        // ring seals green
    const tFill = tFix + 2.4;       // rock fills the tunnels
    const T = tFill + 1.6;
    return { cx, cy, rx, ry, ringRx, ringRy, attackers, probes, breacher, tB, tIn, tOut, tFix, tFill, T };
  }

  function pathPoint(a, u) {
    const [x0, y0] = a.from, [x1, y1] = a.end;
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const qx = mx + nx * a.wob, qy = my + ny * a.wob;
    const iu = 1 - u;
    let x = iu * iu * x0 + 2 * iu * u * qx + u * u * x1;
    let y = iu * iu * y0 + 2 * iu * u * qy + u * u * y1;
    const w = Math.sin(u * Math.PI * 3 + a.phase) * 4 * Math.sin(u * Math.PI);
    return [x + nx * w, y + ny * w];
  }

  // ---------- finale layout ----------
  function finalePlan() {
    const size = Math.min((W * 0.94) / (wordWidthEm()), (H - groundY) * 1.05);
    const baseline = H + size * 0.08;
    ctx.font = `800 ${size}px Geologica, system-ui, sans-serif`;
    const wC = measure('c', size), wO = measure('o', size);
    const total = measure(word, size);
    const x0 = (W - total) / 2;
    const ocx = x0 + wC + wO / 2 - size * 0.01, ocy = baseline - size * 0.27;
    const r = rng(hashString(`fin:${seed}`));
    const tunnels = [];
    const n = small ? 3 : 5;
    const top = baseline - size * 0.74; // tunnels stop just above the carved letters
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 'right' : 'left';
      const sx = side === 'left' ? -8 : W + 8;
      const sy = groundY + 18 + r() * Math.max(10, top - groundY - 40);
      const ex = x0 + total * (0.12 + (i / Math.max(1, n - 1)) * 0.76) + (r() - 0.5) * 30;
      tunnels.push({ from: [sx, sy], end: [ex, top - r() * 10], wob: (r() - 0.5) * 140, phase: r() * 6.28, offset: i * 1.6 + r() * 0.6 });
    }
    buildWord(size, x0, baseline);
    return { size, baseline, x0, ocx, ocy, tunnels, T: 9 };
  }
  function measure(s, size) { ctx.font = `800 ${size}px Geologica, system-ui, sans-serif`; ctx.letterSpacing = '0px'; return ctx.measureText(s).width * 0.975; }
  function wordWidthEm() { return measure(word, 100) / 100; }

  function buildWord(size, x0, baseline) {
    wordCanvas = document.createElement('canvas');
    wordCanvas.width = canvas.width; wordCanvas.height = canvas.height;
    const w = wordCanvas.getContext('2d');
    w.setTransform(dpr, 0, 0, dpr, 0, 0);
    w.font = `800 ${size}px Geologica, system-ui, sans-serif`;
    if ('letterSpacing' in w) w.letterSpacing = `${-size * 0.025}px`;
    w.textBaseline = 'alphabetic';
    w.fillStyle = col.void;
    w.fillText(word, x0, baseline);
    // carve: the floor of the cut is lit, the upper-left wall stays in shadow
    w.globalCompositeOperation = 'source-atop';
    const off = Math.max(2, size * 0.022);
    w.fillStyle = col.bands[3];
    w.globalAlpha = 0.28;
    w.fillText(word, x0 + off, baseline + off);
    w.globalAlpha = 1;
    w.globalCompositeOperation = 'source-over';
  }

  function makeGrain() {
    const c = document.createElement('canvas');
    c.width = c.height = 160;
    const g = c.getContext('2d');
    const img = g.createImageData(160, 160);
    const r = rng(hashString('grain'));
    for (let i = 0; i < img.data.length; i += 4) {
      const v = r() < 0.5 ? 0 : 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = Math.floor(r() * 120);
    }
    g.putImageData(img, 0, 0);
    grain = c;
    grainPattern = ctx.createPattern(c, 'repeat');
  }

  // ---------- pointer field ----------
  function stepField(active) {
    const sig = small ? 60 : 80, F = small ? 18 : 28, s2 = 2 * sig * sig;
    let moving = false;
    for (let k = 0; k < 8; k++) {
      const b = base[k], d = disp[k], v = vel[k];
      for (let j = 0; j <= M; j++) {
        let tgt = 0;
        if (active) {
          const dx = xs[j] - pointer.x, dy = b[j] + d[j] - pointer.y;
          const g = Math.exp(-(dx * dx + dy * dy) / s2);
          tgt = (dy >= 0 ? 1 : -1) * F * g * (k === 0 ? 0.4 : 1);
        }
        v[j] = (v[j] + (tgt - d[j]) * 0.09) * 0.8;
        d[j] += v[j];
        if (Math.abs(v[j]) > 0.02 || Math.abs(d[j]) > 0.05) moving = true;
      }
    }
    return moving;
  }
  const by = (k, j) => base[k][j] + (k < 8 ? disp[k][j] : 0);

  // ---------- drawing ----------
  function drawRock() {
    for (let k = 0; k < 8; k++) {
      ctx.beginPath();
      ctx.moveTo(xs[0], by(k, 0));
      for (let j = 1; j <= M; j++) ctx.lineTo(xs[j], by(k, j));
      for (let j = M; j >= 0; j--) ctx.lineTo(xs[j], by(k + 1, j));
      ctx.closePath();
      ctx.fillStyle = col.bands[k];
      ctx.fill();
    }
    // grain over the rock only
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(xs[0], by(0, 0));
    for (let j = 1; j <= M; j++) ctx.lineTo(xs[j], by(0, j));
    ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath();
    ctx.clip();
    ctx.globalAlpha = col.grain;
    ctx.fillStyle = grainPattern;
    ctx.fillRect(0, Math.max(0, groundY - 40), W, H);
    ctx.restore();
    // bedding planes, and the ground line drawn firmer
    ctx.lineWidth = 1;
    for (let k = 1; k < 8; k++) {
      ctx.beginPath();
      ctx.moveTo(xs[0], by(k, 0));
      for (let j = 1; j <= M; j++) ctx.lineTo(xs[j], by(k, j));
      ctx.strokeStyle = col.bed; ctx.stroke();
    }
    if (full) return;
    ctx.beginPath();
    ctx.moveTo(xs[0], by(0, 0));
    for (let j = 1; j <= M; j++) ctx.lineTo(xs[j], by(0, j));
    ctx.strokeStyle = col.ink; ctx.globalAlpha = 0.28; ctx.lineWidth = 1.5; ctx.stroke(); ctx.globalAlpha = 1;
  }

  function strokeTunnel(a, u0, u1, width, alpha) {
    const steps = Math.max(2, Math.ceil(34 * (u1 - u0)));
    const pts = [];
    for (let s = 0; s <= steps; s++) pts.push(pathPoint(a, u0 + ((u1 - u0) * s) / steps));
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.strokeStyle = col.void; ctx.lineWidth = width; ctx.stroke();
    ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1] - width / 2 + 1) : ctx.moveTo(p[0], p[1] - width / 2 + 1)));
    ctx.strokeStyle = col.edge; ctx.lineWidth = 1; ctx.stroke();
    ctx.globalAlpha = 1;
    return pts;
  }

  function drawBird(x, y, s, rot = 0, alpha = 1) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y); ctx.rotate(rot); ctx.scale(s, s); ctx.translate(-10, -10);
    ctx.fillStyle = col.canary;
    ctx.fill(bird, 'evenodd');
    ctx.restore();
  }

  function drawChamber(cx, cy, rx, ry) {
    ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = col.void; ctx.fill();
    ctx.beginPath(); ctx.ellipse(cx, cy + ry * 0.18, rx * 0.86, ry * 0.7, 0, Math.PI * 0.1, Math.PI * 0.9);
    ctx.strokeStyle = col.edge; ctx.lineWidth = 1; ctx.stroke();
  }

  function drawHero(t) {
    const p = plan;
    const tw = clamp(W * 0.006, 5, 8);
    const fill = t > p.tFill ? 1 - smooth(clamp((t - p.tFill) / 1.4, 0, 1)) : 1;

    // recon probes
    p.probes.forEach((P) => {
      const u = clamp((t - P.a.start) / P.a.dur, 0, 1);
      if (u <= 0) return;
      const pts = strokeTunnel(P.a, 0, u, tw * 0.8, fill * 0.9);
      const h = pts[pts.length - 1];
      ctx.globalAlpha = fill; ctx.beginPath(); ctx.arc(h[0], h[1], tw * 0.65, 0, Math.PI * 2);
      ctx.fillStyle = u < 1 ? P.hue : col.ink3; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = col.surface; ctx.stroke(); ctx.globalAlpha = 1;
    });

    // guard ring: the agent's defences
    const fixK = t > p.tFix && t < p.tFill + 1.4 ? smooth(clamp((t - p.tFix) / 0.5, 0, 1)) * fill : 0;
    ctx.save();
    ctx.beginPath(); ctx.ellipse(p.cx, p.cy, p.ringRx, p.ringRy, 0, 0, Math.PI * 2);
    ctx.setLineDash(fixK > 0.5 ? [] : [6, 7]);
    ctx.lineWidth = 1.5 + fixK * 2.5;
    ctx.strokeStyle = fixK > 0 ? col.fixed : col.ink;
    ctx.globalAlpha = fixK > 0 ? 0.5 + fixK * 0.5 : 0.32;
    ctx.stroke();
    ctx.restore();

    drawChamber(p.cx, p.cy, p.rx, p.ry);

    // tunnels and heads
    let escapePath = null;
    p.attackers.forEach((A) => {
      A.attempts.forEach((a, ai) => {
        const u = clamp((t - a.start) / a.dur, 0, 1);
        if (u <= 0) return;
        const blockedAt = a.start + a.dur;
        const pts = strokeTunnel(a, 0, u, tw, fill * (a.breach || ai === A.attempts.length - 1 ? 1 : 0.85));
        const head = pts[pts.length - 1];
        if (a.breach) {
          // through the ring into the chamber
          const k = clamp((t - p.tB) / (p.tIn - p.tB), 0, 1);
          let hx = head[0], hy = head[1];
          if (k > 0) {
            hx = head[0] + (p.cx - head[0]) * easeOut(k) * 0.7; hy = head[1] + (p.cy - head[1]) * easeOut(k) * 0.7;
            ctx.globalAlpha = fill; ctx.beginPath(); ctx.moveTo(head[0], head[1]); ctx.lineTo(hx, hy);
            ctx.strokeStyle = col.void; ctx.lineWidth = tw; ctx.lineCap = 'round'; ctx.stroke(); ctx.globalAlpha = 1;
            escapePath = [[p.cx, p.cy], [hx, hy], ...pts.slice().reverse()];
          }
          // crack flash where the ring broke
          if (t > p.tB && t < p.tB + 1.4) {
            const f = (t - p.tB) / 1.4;
            ctx.beginPath(); ctx.arc(head[0], head[1], 6 + f * 34, 0, Math.PI * 2);
            ctx.strokeStyle = col.breach; ctx.globalAlpha = (1 - f) * 0.9; ctx.lineWidth = 3; ctx.stroke(); ctx.globalAlpha = 1;
          }
          // stitched shut after the fix
          if (t > p.tFix) {
            const sk = clamp((t - p.tFix) / 1.2, 0, 1);
            const n = Math.floor(pts.length / 3);
            ctx.strokeStyle = col.fixed; ctx.lineWidth = 2.2; ctx.globalAlpha = fill;
            for (let s = 1; s <= n * sk; s++) {
              const q = pts[pts.length - 1 - s * 3 + 1] || pts[0], q2 = pts[Math.max(0, pts.length - s * 3 - 1)];
              const ang = Math.atan2(q2[1] - q[1], q2[0] - q[0]) + Math.PI / 2;
              ctx.beginPath(); ctx.moveTo(q[0] - Math.cos(ang) * tw, q[1] - Math.sin(ang) * tw); ctx.lineTo(q[0] + Math.cos(ang) * tw, q[1] + Math.sin(ang) * tw); ctx.stroke();
            }
            ctx.globalAlpha = 1;
          }
        } else if (u >= 1 && t < blockedAt + 0.7) {
          // blocked: a puff of dust at the ring
          const f = (t - blockedAt) / 0.7;
          ctx.beginPath(); ctx.arc(head[0], head[1], 4 + f * 16, 0, Math.PI * 2);
          ctx.strokeStyle = col.ink; ctx.globalAlpha = (1 - f) * 0.45 * fill; ctx.lineWidth = 1.5; ctx.stroke(); ctx.globalAlpha = 1;
        }
        // drill head: identity hue while boring, grey once stopped
        const isLive = u < 1 || (a.breach && t < p.tIn + 0.2);
        const isLast = ai === A.attempts.length - 1;
        if (isLive || (isLast && u >= 1)) {
          ctx.globalAlpha = fill;
          ctx.beginPath(); ctx.arc(head[0], head[1], tw * 0.85, 0, Math.PI * 2);
          ctx.fillStyle = isLive ? A.hue : col.ink3; ctx.fill();
          ctx.lineWidth = 1.5; ctx.strokeStyle = col.surface; ctx.stroke();
          ctx.globalAlpha = 1;
        }
      });
    });

    // the canary: at home, escaping, then a new one after the fix
    const bs = clamp(p.rx / 18, 1.1, 2.4);
    if (t < p.tIn) {
      drawBird(p.cx, p.cy + Math.sin(t * 2.2) * 1.2, bs);
    } else if (t < p.tOut && escapePath) {
      const k = easeOut(clamp((t - p.tIn) / (p.tOut - p.tIn), 0, 1));
      const idx = k * (escapePath.length - 1);
      const i0 = Math.floor(idx), i1 = Math.min(escapePath.length - 1, i0 + 1), fr = idx - i0;
      const x = escapePath[i0][0] + (escapePath[i1][0] - escapePath[i0][0]) * fr;
      const y = escapePath[i0][1] + (escapePath[i1][1] - escapePath[i0][1]) * fr;
      // yellow trail behind it
      ctx.save(); ctx.setLineDash([2, 7]); ctx.lineCap = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = col.canary;
      ctx.beginPath(); for (let s = 0; s <= i0; s++) (s ? ctx.lineTo : ctx.moveTo).call(ctx, escapePath[s][0], escapePath[s][1]); ctx.lineTo(x, y); ctx.stroke(); ctx.restore();
      const dir = Math.atan2(escapePath[i1][1] - escapePath[i0][1], escapePath[i1][0] - escapePath[i0][0]);
      const flip = Math.cos(dir) < 0;
      ctx.save(); ctx.translate(x, y); if (flip) ctx.scale(-1, 1); drawBird(0, 0, bs * 1.1, flip ? Math.PI - dir : dir); ctx.restore();
    } else if (t > p.tFix + 0.4) {
      const k = smooth(clamp((t - p.tFix - 0.4) / 0.7, 0, 1));
      drawBird(p.cx, p.cy + (1 - k) * -10 + Math.sin(t * 2.2) * 1.2, bs * (0.6 + 0.4 * k), 0, k);
    }
  }

  function drawFinale(t) {
    const p = plan;
    const tw = clamp(W * 0.005, 4, 7);
    p.tunnels.forEach((a) => {
      const pts = strokeTunnel(a, 0, 1, tw, 0.9);
      // stitches
      ctx.strokeStyle = col.fixed; ctx.lineWidth = 2;
      for (let s = 3; s < pts.length - 2; s += 4) {
        const q = pts[s], q2 = pts[s + 1];
        const ang = Math.atan2(q2[1] - q[1], q2[0] - q[0]) + Math.PI / 2;
        ctx.beginPath(); ctx.moveTo(q[0] - Math.cos(ang) * tw * 0.9, q[1] - Math.sin(ang) * tw * 0.9); ctx.lineTo(q[0] + Math.cos(ang) * tw * 0.9, q[1] + Math.sin(ang) * tw * 0.9); ctx.stroke();
      }
      const e = pts[pts.length - 1];
      ctx.beginPath(); ctx.arc(e[0], e[1], tw * 0.9, 0, Math.PI * 2); ctx.fillStyle = col.fixed; ctx.fill();
      // regression pulse: a green light runs along the sealed tunnel to its seal
      const ph = ((t - a.offset) % p.T + p.T) % p.T;
      if (ph < 1.6) {
        const k = ph / 1.6;
        const q = pathPoint(a, easeOut(k));
        const g = ctx.createRadialGradient(q[0], q[1], 0, q[0], q[1], tw * 3);
        g.addColorStop(0, col.fixed); g.addColorStop(1, 'transparent');
        ctx.globalAlpha = Math.sin(k * Math.PI);
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(q[0], q[1], tw * 3, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      }
    });
    if (wordCanvas) ctx.drawImage(wordCanvas, 0, 0, W, H);
    const bs = clamp(p.size / 70, 0.8, 4);
    drawBird(p.ocx, p.ocy + Math.sin(t * 1.6) * 1.5, bs);
  }

  function rgba(c, a) {
    const m = /^#?([0-9a-f]{6})$/i.exec(c || '');
    if (!m) return `rgba(128,128,128,${a})`;
    const n = parseInt(m[1], 16);
    return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
  }
  // light: a lamp from the upper left over the face, a pool of clear light where the text stands,
  // and the rock falling into shade toward the bottom edge
  function drawLight() {
    const lamp = ctx.createRadialGradient(W * 0.08, -H * 0.1, 0, W * 0.08, -H * 0.1, Math.max(W, H) * 0.9);
    lamp.addColorStop(0, 'rgba(255,250,235,0.22)'); lamp.addColorStop(1, 'rgba(255,250,235,0)');
    ctx.fillStyle = lamp; ctx.fillRect(0, 0, W, H);
    // a calm veil over the upper rock, so the headline stands on quiet stone and the action happens below
    if (coalTop) {
      const veil = ctx.createLinearGradient(0, 0, 0, coalTop);
      veil.addColorStop(0, rgba(col.canvas, 0.72)); veil.addColorStop(0.85, rgba(col.canvas, 0.35)); veil.addColorStop(1, rgba(col.canvas, 0));
      ctx.fillStyle = veil; ctx.fillRect(0, 0, W, coalTop);
    }
    if (textRect) {
      const cx = textRect.x + textRect.w / 2, cy = textRect.y + textRect.h / 2;
      const rad = Math.max(textRect.w, textRect.h) * 0.72;
      ctx.save(); ctx.translate(cx, cy); ctx.scale(1, Math.min(1, (textRect.h + 80) / (textRect.w + 80)) * 1.15);
      const pool = ctx.createRadialGradient(0, 0, rad * 0.2, 0, 0, rad);
      pool.addColorStop(0, rgba(col.canvas, 0.78)); pool.addColorStop(0.65, rgba(col.canvas, 0.5)); pool.addColorStop(1, rgba(col.canvas, 0));
      ctx.fillStyle = pool; ctx.beginPath(); ctx.arc(0, 0, rad, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    const shade = ctx.createLinearGradient(0, H * 0.6, 0, H);
    shade.addColorStop(0, 'rgba(0,0,0,0)'); shade.addColorStop(1, 'rgba(0,0,0,0.16)');
    ctx.fillStyle = shade; ctx.fillRect(0, H * 0.6, W, H * 0.4);
  }

  function render(t) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    drawRock();
    if (full) drawLight();
    if (mode === 'hero') drawHero(t); else drawFinale(t);
  }

  // ---------- loop ----------
  function frame(now) {
    raf = 0;
    if (disposed || !visible || document.hidden) return;
    const minDt = small ? 1000 / 30 : 1000 / 60;
    if (now - last >= minDt - 2) {
      last = now;
      stepField(pointer.on && mqFine.matches);
      const t = ((now - t0) / 1000) % plan.T;
      render(t);
    }
    raf = requestAnimationFrame(frame);
  }
  const start = () => { if (!raf && !mqReduce.matches && visible && !document.hidden && !disposed) raf = requestAnimationFrame(frame); };
  const stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0; };

  function stillFrame() {
    if (!plan) return;
    const t = mode === 'hero' ? plan.tIn + 0.75 : 0.8; // hero still: the canary mid-flight after the breach
    render(t);
  }
  function refresh() {
    readColors();
    layout();
    if (mqReduce.matches) { stop(); stillFrame(); } else { render(((performance.now() - t0) / 1000) % plan.T); start(); }
  }

  // ---------- events ----------
  const onPointer = (e) => {
    const r = host.getBoundingClientRect();
    pointer.x = e.clientX - r.left; pointer.y = e.clientY - r.top;
    pointer.on = pointer.x >= 0 && pointer.y >= 0 && pointer.x <= W && pointer.y <= H;
  };
  const onLeave = () => { pointer.on = false; };
  const onVis = () => (document.hidden ? stop() : start());
  const onTheme = () => { readColors(); if (mode === 'hero') plan.attackers.forEach((A, i) => { A.hue = col.ids[i % 8]; }); else layout(); if (mqReduce.matches) stillFrame(); else render(((performance.now() - t0) / 1000) % plan.T); };
  const onReduce = () => refresh();

  let resizeQueued = 0;
  const ro = new ResizeObserver(() => {
    if (resizeQueued) return;
    resizeQueued = requestAnimationFrame(() => { resizeQueued = 0; if (!disposed) refresh(); });
  });
  const io = new IntersectionObserver((entries) => {
    visible = entries.some((e) => e.isIntersecting);
    if (visible) start(); else stop();
  }, { rootMargin: '80px' });
  const mo = new MutationObserver(onTheme);

  readColors();
  makeGrain();
  layout();
  if (mqReduce.matches) stillFrame(); else render(0);
  ro.observe(host);
  if (avoid) ro.observe(avoid);
  io.observe(host);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
  document.addEventListener('visibilitychange', onVis);
  document.addEventListener('cm-themechange', onTheme);
  mqDark.addEventListener('change', onTheme);
  mqReduce.addEventListener('change', onReduce);
  if (mqFine.matches) {
    window.addEventListener('pointermove', onPointer, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
  }
  // finale draws text: redraw once the face is ready
  let fontsDone = false;
  if (mode === 'finale' && document.fonts?.load) {
    document.fonts.load('800 100px Geologica').then(() => { if (!disposed) { fontsDone = true; refresh(); } }).catch(() => {});
  }
  start();

  return {
    /** Draw one moment of the loop (seconds). Useful for screenshots and the video. */
    renderAt(t) { stop(); render(t); },
    get duration() { return plan?.T ?? 0; },
    dispose() {
      disposed = true;
      stop();
      if (resizeQueued) cancelAnimationFrame(resizeQueued);
      ro.disconnect(); io.disconnect(); mo.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      document.removeEventListener('cm-themechange', onTheme);
      mqDark.removeEventListener('change', onTheme);
      mqReduce.removeEventListener('change', onReduce);
      window.removeEventListener('pointermove', onPointer);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      canvas.remove();
      grain = null; grainPattern = null; wordCanvas = null; void fontsDone;
    },
  };
}
