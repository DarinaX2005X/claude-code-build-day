// Thaw demo film. Pure renderAt(t) on one 1920x1080 canvas. See ../FILM.md.
'use strict';
const W = 1920, H = 1080, DUR = 92;
const cv = document.getElementById('c');
const ctx = cv.getContext('2d');

// ---------- palette ----------
const C = {
  deep: '#11161d', deep2: '#0b0f14', paper: '#f6f2ea', sheet: '#fdfbf6', ink: '#18202c', ink2: '#454e5c', ink3: '#5f6774',
  pink: '#2a2f38', grid: '#e2dacb', rule: '#d9d1c2', light: '#ece5d6', light2: '#bdb6a8',
  live: '#0b6e80', liveD: '#5ccad8', liveWash: '#d7ebeb', teal: '#08434e',
  s2: '#b4501c', s3: '#5d6a1c', s2d: '#f0915a', s3d: '#b5c463',
  ok: '#2e6b34', okW: '#dceadb', okD: '#7cc488', part: '#8a5600', partD: '#e0a54a', fail: '#a8321f', failD: '#f08a74', failW: '#f4dcd5',
  rust: '#7a2a12', rust2: '#3a1308',
};

// ---------- math ----------
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const seg = (t, a, b) => clamp((t - a) / (b - a));
const lerp = (a, b, p) => a + (b - a) * p;
const expoOut = p => p >= 1 ? 1 : 1 - Math.pow(2, -10 * p);
const expoIn = p => p <= 0 ? 0 : Math.pow(2, 10 * p - 10);
const cubicOut = p => 1 - Math.pow(1 - p, 3);
const cubicIn = p => p * p * p;
const inOut = p => p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
const quintOut = p => 1 - Math.pow(1 - p, 5);
const smooth = p => p * p * (3 - 2 * p);
function spring(t, z = .55, w = 16) { if (t <= 0) return 0; const wd = w * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + z * w / wd * Math.sin(wd * t)); }
function hash(n) { n = (n ^ 61) ^ (n >>> 16); n = n + (n << 3); n = n ^ (n >>> 4); n = Math.imul(n, 0x27d4eb2d); n = n ^ (n >>> 15); return (n >>> 0) / 4294967296; }
const rnd = (a, b) => hash(a * 7919 + b * 104729 + 17);

// ---------- events for sound ----------
const EVENTS = [];
function ev(t, kind, x = 960, extra = {}) { EVENTS.push({ t: +t.toFixed(4), kind, pan: +((x / W) * 2 - 1).toFixed(3), ...extra }); }
window.EVENTS = EVENTS;

// ---------- footage frame cache ----------
const FOOT = window.FOOT || {}; // name -> {n, fps, dir}
const imgCache = new Map(); const missing = new Set();
function img(url) { const im = imgCache.get(url); if (im && im.complete && im.naturalWidth) return im; missing.add(url); return null; }
function loadImg(url) { return new Promise(res => { if (imgCache.has(url) && imgCache.get(url).complete) return res(); const im = new Image(); im.onload = () => res(); im.onerror = () => res(); im.src = url; imgCache.set(url, im); }); }
function footFrame(name, ft) { const f = FOOT[name]; if (!f) return null; const i = clamp(Math.floor(ft * f.fps), 0, f.n - 1); return img(`../footage/${name}/${String(i).padStart(5, '0')}.jpg`); }
const STATIC = ['../../data/runs/sir-epidemic-2026/f2.png', '../../data/runs/kuramoto-3d-2021/f1.png'];

// ---------- drawing helpers ----------
const F = (w, px, fam = 'G') => `${w} ${px}px ${fam}`;
function field(c1, c2, lx = .3, ly = .25, r = 1.1) {
  ctx.fillStyle = c2; ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(W * lx, H * ly, 0, W * lx, H * ly, W * r);
  g.addColorStop(0, c1); g.addColorStop(1, c2);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}
let grainC = null;
function grain(t, a = .06) {
  if (!grainC) { grainC = document.createElement('canvas'); grainC.width = grainC.height = 256; const g = grainC.getContext('2d'); const d = g.createImageData(256, 256); for (let i = 0; i < d.data.length; i += 4) { const v = hash(i * 13 + 5) * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } g.putImageData(d, 0, 0); }
  const fr = Math.floor(t * 12); const ox = Math.floor(hash(fr) * 256), oy = Math.floor(hash(fr + 99) * 256);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = a; ctx.globalCompositeOperation = 'overlay';
  for (let x = -ox; x < W; x += 256) for (let y = -oy; y < H; y += 256) ctx.drawImage(grainC, x, y);
  ctx.restore();
}
function vignette(a = .45) { const g = ctx.createRadialGradient(W / 2, H / 2, H * .35, W / 2, H / 2, H * 1.05); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${a})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }

// text with optional blur / alpha / scale around anchor
function txt(s, x, y, font, color, o = {}) {
  const a = o.a ?? 1; if (a <= 0.001) return 0;
  ctx.save(); ctx.font = font; ctx.textBaseline = o.base || 'alphabetic'; ctx.textAlign = o.align || 'left';
  ctx.globalAlpha *= a; if (o.blur > .3) ctx.filter = `blur(${o.blur.toFixed(1)}px)`;
  ctx.translate(x, y); if (o.rot) ctx.rotate(o.rot); if (o.sc && o.sc !== 1) ctx.scale(o.sc, o.sc);
  if (o.track) ctx.letterSpacing = o.track + 'px';
  ctx.fillStyle = color; ctx.fillText(s, 0, 0);
  const w = ctx.measureText(s).width; ctx.restore(); return w;
}
function tw(s, font, track) { ctx.save(); ctx.font = font; if (track) ctx.letterSpacing = track + 'px'; const w = ctx.measureText(s).width; ctx.restore(); return w; }
// word landing: rises from behind baseline with blur, readable fast
function land(s, x, y, font, color, t, t0, o = {}) {
  const p = seg(t, t0, t0 + (o.dur || .32)); if (p <= 0) return 0;
  const e = expoOut(p); const out = o.out ? seg(t, o.out, o.out + .22) : 0;
  const dy = (1 - e) * (o.rise ?? 60) - cubicIn(out) * (o.exitDy ?? -40);
  return txt(s, x + (o.dx || 0) * (1 - e) + (o.exitDx || 0) * cubicIn(out), y + dy, font, color, { ...o, a: (o.a ?? 1) * clamp(e * 1.6) * (1 - out), blur: (1 - e) * 14 + out * 18, sc: (o.sc || 1) * (1.1 - .1 * e) });
}
// text engraved in horizontal print lines; thick 0..1 (1=solid); smear(i)-> dx per line
const off = document.createElement('canvas'); const oc = off.getContext('2d');
function printText(s, x, y, font, color, o = {}) {
  ctx.save(); ctx.font = font; const m = ctx.measureText(s); ctx.restore();
  const asc = m.actualBoundingBoxAscent, desc = m.actualBoundingBoxDescent; const w = Math.ceil(m.width + 20), h = Math.ceil(asc + desc + 10);
  off.width = w; off.height = h; oc.font = font; oc.fillStyle = color; oc.textBaseline = 'alphabetic'; oc.fillText(s, 10, asc + 5);
  const P = o.period || 14, th = Math.max(1, (o.thick ?? 1) * P);
  ctx.save(); ctx.globalAlpha *= (o.a ?? 1);
  const align = o.align === 'center' ? -w / 2 : o.align === 'right' ? -w : 0;
  for (let ly = 0, i = 0; ly < h; ly += P, i++) {
    const dx = o.smear ? o.smear(i, ly / h) : 0; const dy = o.drop ? o.drop(i, ly / h) : 0;
    const sh = Math.min(th, h - ly); if (sh <= 0) continue;
    ctx.drawImage(off, 0, ly, w, sh, x + align - 10 + dx, y - asc - 5 + ly + dy, w, sh);
  }
  ctx.restore(); return m.width;
}
function rrect(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function plate(x, y, w, h, r, fill, o = {}) { ctx.save(); if (o.shadow) { ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = o.shadow; ctx.shadowOffsetY = o.shadow * .35; } ctx.fillStyle = fill; rrect(x, y, w, h, r); ctx.fill(); ctx.restore(); }
function ring(x, y, r, color, lw, fill) { ctx.beginPath(); ctx.arc(x, y, Math.max(.1, r), 0, Math.PI * 2); if (fill) { ctx.fillStyle = fill; ctx.fill(); } ctx.lineWidth = lw; ctx.strokeStyle = color; ctx.stroke(); }
function path(pts, color, lw, o = {}) {
  if (pts.length < 2) return; ctx.save(); ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.lineWidth = lw; ctx.strokeStyle = color; ctx.globalAlpha *= (o.a ?? 1);
  if (o.dash) ctx.setLineDash(o.dash); if (o.blur) ctx.filter = `blur(${o.blur}px)`; ctx.stroke(); ctx.restore();
}
function cursor(x, y, sc = 1, press = 0) {
  ctx.save(); ctx.translate(x, y); ctx.scale(sc * (1 - press * .12), sc * (1 - press * .12));
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 44); ctx.lineTo(11, 34); ctx.lineTo(19, 52); ctx.lineTo(27, 48); ctx.lineTo(19, 31); ctx.lineTo(33, 31); ctx.closePath();
  ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 4; ctx.fillStyle = '#fff'; ctx.fill(); ctx.shadowColor = 'transparent'; ctx.lineWidth = 3; ctx.strokeStyle = C.ink; ctx.stroke(); ctx.restore();
}
function glyphCheck(x, y, s, color, p = 1) { ctx.save(); ctx.beginPath(); ctx.moveTo(x - s * .5, y); ctx.lineTo(x - s * .12, y + s * .38); ctx.lineTo(x + s * .55, y - s * .4); ctx.lineWidth = s * .2; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = color; ctx.setLineDash([s * 2.2 * p, 999]); ctx.stroke(); ctx.restore(); }
function glyphCross(x, y, s, color, p = 1) { ctx.save(); ctx.lineWidth = s * .2; ctx.lineCap = 'round'; ctx.strokeStyle = color; const a = clamp(p * 2), b = clamp(p * 2 - 1); ctx.beginPath(); ctx.moveTo(x - s * .45, y - s * .45); ctx.lineTo(x - s * .45 + s * .9 * a, y - s * .45 + s * .9 * a); ctx.moveTo(x + s * .45, y - s * .45); ctx.lineTo(x + s * .45 - s * .9 * b, y - s * .45 + s * .9 * b); ctx.stroke(); ctx.restore(); }
// the brand mark: dots that become a solid stroke
function mark(x, y, s, color, p = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s / 100, s / 100);
  const pts = []; for (let i = 0; i <= 40; i++) { const u = i / 40; pts.push([u * 100 - 50, 30 - Math.sin(u * Math.PI * .95) * 70 + u * 10]); }
  const cut = Math.floor(lerp(14, 41, p));
  for (let i = 0; i < 14; i += 4) ring(pts[i][0], pts[i][1], 4.2, color, 3);
  path(pts.slice(13, cut), color, 9);
  ctx.restore();
}


// floating printed points: the film's material drifting in depth (parallax, blur by depth)
function motes(t, color, n = 26, seed = 1, spd = 1, a = .5) {
  ctx.save();
  for (let i = 0; i < n; i++) {
    const z = .25 + rnd(i, seed) * .9; const vx = (40 + 160 * z) * spd; const x = ((rnd(i, seed + 1) * (W + 400) + t * vx) % (W + 400)) - 200;
    const y = rnd(i, seed + 2) * H + Math.sin(t * .7 + i) * 30 * z; const r = 5 + z * 26;
    ctx.globalAlpha = a * (.25 + .5 * (1 - Math.abs(z - .6))); if (z > .85 || z < .4) ctx.filter = `blur(${(Math.abs(z - .6) * 14).toFixed(1)}px)`; else ctx.filter = 'none';
    ring(x, y, r, color, 2 + z * 5);
  }
  ctx.restore();
}
// slow push of a whole layer around a point (reason given at each call)
function push(t, a, b, z0, z1, ox = 960, oy = 540, dx = 0) { const p = seg(t, a, b); const z = lerp(z0, z1, p); ctx.translate(ox + dx * p, oy); ctx.scale(z, z); ctx.translate(-ox, -oy); }


// a phrase of differently styled words on one line, each landing on its own time
function chain(x, y, parts, t, o = {}) { let cx = x; const gap = o.gap ?? 26;
  if (o.align === 'center') { const tot = parts.reduce((a, p) => a + tw(p[0], p[1]) + gap, -gap); cx = x - tot / 2; }
  for (const [s, font, color, t0, out] of parts) { land(s, cx, y, font, color, t, t0, { out: out ?? o.out, rise: o.rise }); cx += tw(s, font) + gap; } }


// camera keys over a captured page: [[time, crop], ...] eased between keys, with a slow drift inside each hold
function cropKeys(t, keys) { let i = 0; while (i < keys.length - 1 && t > keys[i + 1][0]) i++;
  if (i >= keys.length - 1) return keys[keys.length - 1][1];
  const [ta, ca] = keys[i], [tb, cb] = keys[i + 1]; const p = seg(t, ta, tb);
  const move = inOut(seg(p, .55, 1)); const drift = p * .04; // hold with a creeping push, then travel
  const c = lerp4(ca, cb, move); return [c[0] + c[2] * drift / 2, c[1] + c[3] * drift / 2, c[2] * (1 - drift), c[3] * (1 - drift)]; }


// travelling along one strip: content leaves left at speed as the next arrives from the right, already moving
function whip(t, a, b, inA = true, outB = true) { const x = (inA ? 1300 * (1 - expoOut(seg(t, a, a + .5))) : 0) - (outB ? 1900 * expoIn(seg(t, b - .3, b)) : 0); if (x) ctx.translate(x, 0); }

// ---------- camera ----------
// screen = C + T + s*(P - C), with rotation r around C
function cam(cx, cy, s = 1, r = 0) { // look at world (cx,cy) at scale s
  ctx.translate(W / 2, H / 2); ctx.rotate(r); ctx.scale(s, s); ctx.translate(-cx, -cy);
}

// ---------- the SIR figure (world coords) ----------
const SIR = window.D.sir; const sirSim = window.D.sirSim;
const simCache = new Map();
function sim(beta) { const k = beta.toFixed(3); if (!simCache.has(k)) simCache.set(k, sirSim({ beta, gamma: .12, S0: 4999, I0: 1, R0: 0, T: 50 })); return simCache.get(k); }
function plotMap(P) { return { x: d => P.x + (d + 2.5) / 55 * P.w, y: v => P.y + P.h - (v + .05) / 1.1 * P.h }; }
function drawAxes(P, o = {}) {
  const m = plotMap(P); ctx.save(); ctx.globalAlpha *= (o.a ?? 1);
  ctx.lineWidth = 2; ctx.strokeStyle = o.grid || C.grid;
  for (const v of [0, .2, .4, .6, .8, 1]) { const y = m.y(v); const g = o.gridP ?? 1; ctx.beginPath(); ctx.moveTo(P.x, y); ctx.lineTo(P.x + P.w * g, y); ctx.stroke(); }
  for (const d of [0, 10, 20, 30, 40, 50]) { const x = m.x(d); ctx.beginPath(); ctx.moveTo(x, P.y + P.h * (1 - (o.vgridP ?? 1))); ctx.lineTo(x, P.y + P.h); ctx.stroke(); }
  ctx.strokeStyle = o.axis || C.pink; ctx.lineWidth = 2.5; ctx.strokeRect(P.x, P.y, P.w, P.h);
  ctx.fillStyle = o.label || C.ink3; ctx.font = F(500, o.fs || 26); ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
  for (const v of [0, .2, .4, .6, .8, 1]) ctx.fillText(v.toFixed(1), P.x - 14, m.y(v));
  ctx.textAlign = 'center'; ctx.textBaseline = 'top'; for (const d of [0, 10, 20, 30, 40, 50]) ctx.fillText(d, m.x(d), P.y + P.h + 12);
  ctx.restore();
}
function seriesPts(P, arr, xs, disp) { const m = plotMap(P); return arr.map((v, i) => [m.x(xs[i]), m.y(v + (disp ? disp(xs[i]) : 0))]); }
function digPts(P, key) { const m = plotMap(P); return SIR.digitized[key].map(([d, v]) => [m.x(d), m.y(v), d, v]); }
function partial(pts, frac) { const n = Math.max(2, Math.floor(pts.length * frac)); return pts.slice(0, n); }

// ====================================================================
// SCENES
// ====================================================================
const scenes = [];
function scene(a, b, fn) { scenes.push({ a, b, fn }); }

// ---------- A. HOOK 0 - 10.2 ----------
const A_P = { x: 330, y: 150, w: 1380, h: 600 }; // plot rect on the sheet, world coords
scene(0, 10.4, (t) => {
  field('#1d2733', C.deep, .28, .18, 1.0);
  // camera: start close on the word, pull back; later push to peak, back for slider, dive into dot
  let cx = 960, cy = 540, s = 1, r = 0;
  const pull = expoOut(seg(t, 0, 1.5)); s = lerp(1.35, 1, pull) * (1 + .07 * smooth(seg(t, 1.9, 4.0))) * (1 + .05 * seg(t, 6.9, 9.2));
  const mI = plotMap(A_P); const pk0 = [mI.x(11), mI.y(.835)]; const ra = -.018; const peak = [960 + Math.cos(ra) * (pk0[0] - 960) - Math.sin(ra) * (pk0[1] - 560), 560 + Math.sin(ra) * (pk0[0] - 960) + Math.cos(ra) * (pk0[1] - 560)];
  // push toward the I peak while it thaws (reason: the curve is acting)
  const push = inOut(seg(t, 3.9, 4.9)) - inOut(seg(t, 5.7, 6.6));
  cx = lerp(cx, lerp(960, peak[0], .45), push); cy = lerp(cy, lerp(540, peak[1], .45), push); s *= 1 + .28 * push;
  // make room for the slider
  const room = inOut(seg(t, 6.0, 6.9)); cy += 150 * room; s *= 1 - .02 * room;
  r = -.035 * (1 - pull) + .012 * Math.sin(t * .35);
  // dive into the printed dot at the old peak
  const dive = expoIn(seg(t, 9.2, 10.2));
  if (dive > 0) { cx = lerp(cx, peak[0], Math.min(1, dive * 3)); cy = lerp(cy, peak[1], Math.min(1, dive * 3)); s *= Math.pow(60, dive); }
  ctx.save(); cam(cx, cy, s, r);

  // --- the sheet rises under the word's print lines (one transform for everything on the sheet)
  const sheetP = expoOut(seg(t, 1.0, 1.9));
  const sheetT = () => { ctx.translate(960, 560 + lerp(1240, 0, sheetP)); ctx.rotate(lerp(.12, -.018, sheetP)); ctx.translate(-960, -560); };
  const m = plotMap(A_P);
  ctx.save(); sheetT();
  if (sheetP > 0) {
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 80; ctx.shadowOffsetY = 30; plate(170, 50, 1640, 1040, 18, C.paper); ctx.restore();
    const capA = seg(t, 1.6, 2.0) * (1 - seg(t, 6.1, 6.35));
    txt('Figure 2.  Basic discrete SIR model: share of the population over 50 days', 330, 860, F(400, 32, 'SI'), C.ink2, { a: capA });
    txt('arXiv 2609.21904 · p. 20', 1710, 110, F(600, 24), C.ink3, { align: 'right', a: seg(t, 1.6, 2.0) });
    drawAxes(A_P, { gridP: expoOut(seg(t, 1.2, 1.9)), vgridP: expoOut(seg(t, 1.5, 2.1)), a: seg(t, 1.2, 1.5) });
  }
  const drawP = cubicOut(seg(t, 1.7, 2.7));
  const beta = lerp(1.5, .55, inOut(seg(t, 7.5, 8.7)));
  const S = sim(beta); const xs = S.x;
  const thawFront = lerp(-3, 53, inOut(seg(t, 4.05, 4.85)));
  const wob = seg(t, 4.2, 4.6) * (1 - spring(t - 5.25, .45, 11)) * (t < 5.25 ? 1 : 1);
  const amp = .085 * wob;
  const disp = d => (d < thawFront ? 1 : 0) * amp * Math.sin(d * .32 - t * 7.5) * clamp((thawFront - d) / 8);
  const keys = [['S', C.s2], ['I', C.live], ['R', C.s3]];
  const live = seg(t, 4.05, 4.3);
  for (const [k, col] of keys) {
    const printed = seriesPts(A_P, sim(1.5).series[k], xs);
    if (t < 9.9 && drawP > 0) {
      // printed ink: thin, paper ink
      path(partial(printed, drawP), C.pink, 3.2, { a: k === 'I' ? 1 - live * .85 : 1 - seg(t, 4.3, 4.9) * .85 });
    }
    if (live > 0) {
      const d2 = k === 'I' ? disp : (d => (d < thawFront - 4 ? 1 : 0) * amp * .5 * Math.sin(d * .25 - t * 6 + (k === 'S' ? 1 : 2)) * clamp((thawFront - 4 - d) / 8));
      const lp = seriesPts(A_P, S.series[k], xs, d2); const cutI = lp.findIndex((p, i) => xs[i] > thawFront - (k === 'I' ? 0 : 4));
      const vis = cutI < 0 ? lp : lp.slice(0, Math.max(2, cutI));
      path(vis, col, k === 'I' ? 7 : 5.5);
      if (k === 'I' && cutI > 0) { const hp = vis[vis.length - 1]; ctx.save(); ctx.fillStyle = col; ctx.globalAlpha = .9; ctx.beginPath(); ctx.arc(hp[0], hp[1], 9, 0, 7); ctx.fill(); ctx.restore(); }
    }
  }
  // digitized points: open circles, stamped while the print draws
  for (const k of ['S', 'I', 'R']) {
    const pts = digPts(A_P, k);
    pts.forEach(([x, y, d], i) => {
      const st = 1.75 + d / 50 * .95 + (k === 'R' ? .05 : 0); const p = seg(t, st, st + .18); if (p <= 0) return;
      const pop = 1 + .7 * (1 - expoOut(p));
      // refreeze contact: dot pops teal as live curve settles through it
      const rf = 5.35 + d / 50 * .55; const q = seg(t, rf, rf + .35); const hit = q > 0 && q < 1 ? Math.sin(q * Math.PI) : 0;
      const away = k === 'I' ? seg(t, 7.6, 8.4) : 0;
      ring(x, y, 7.5 * pop * (1 + hit * .6), hit > .05 ? C.live : C.pink, 3 + hit * 1.5, C.paper);
      if (k === 'I' && d === 11 && t > 8.6) { // the lonely peak dot: the camera dives through it into the rust world
        const g = seg(t, 8.6, 9.2); const fillA = seg(t, 9.45, 9.95);
        ring(x, y, 7.5 + 4 * g, C.pink, 3, C.paper);
        if (fillA > 0) { ctx.save(); ctx.globalAlpha = fillA; ctx.fillStyle = '#a8461f'; ctx.beginPath(); ctx.arc(x, y, 7.5 + 4 * g - 1.5, 0, 7); ctx.fill(); ctx.restore(); }
      }
    });
  }
  // match chip pinned to the peak
  const chipP = expoOut(seg(t, 5.9, 6.25)), chipOut = seg(t, 6.6, 6.8);
  if (chipP > 0 && chipOut < 1) {
    const [px, py] = [m.x(16.5), m.y(.66)];
    ctx.save(); ctx.translate(px, py); ctx.scale(chipP * (1 - chipOut), chipP * (1 - chipOut));
    const label = 'Matches Figure 2 within 0.2%'; const w = tw(label, F(650, 34)) + 90;
    plate(0, -32, w, 64, 32, C.okW, { shadow: 14 }); glyphCheck(34, 0, 26, C.ok, seg(t, 6.05, 6.3)); txt(label, 62, 12, F(650, 34), C.ok);
    ctx.restore();
  }
  // slider grows from the x axis
  const slP = expoOut(seg(t, 6.3, 6.9));
  if (slP > 0) {
    const y0 = A_P.y + A_P.h + 150, x0 = A_P.x, x1 = A_P.x + A_P.w; const sx = b => lerp(x0, x1, (b - .1) / 2.9);
    ctx.save(); ctx.lineCap = 'round';
    ctx.lineWidth = 10; ctx.strokeStyle = C.rule; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(lerp(x0, x1, slP), y0); ctx.stroke();
    ctx.strokeStyle = C.live; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(Math.min(sx(beta), lerp(x0, x1, slP)), y0); ctx.stroke();
    // paper tick
    ctx.lineWidth = 4; ctx.strokeStyle = beta > 1.45 ? C.live : C.pink; ctx.beginPath(); ctx.moveTo(sx(1.5), y0 + 14); ctx.lineTo(sx(1.5), y0 + 34); ctx.stroke();
    txt('paper 1.50', sx(1.5), y0 + 68, F(600, 24), beta > 1.45 ? C.live : C.ink3, { align: 'center', a: seg(t, 6.6, 6.9) });
    txt('Infection rate β', x0, y0 - 34, F(650, 30), C.ink2, { a: seg(t, 6.5, 6.8) });
    txt(beta.toFixed(2), x1, y0 - 34, F(700, 34), C.ink, { align: 'right', a: seg(t, 6.5, 6.8) });
    const th = expoOut(seg(t, 6.7, 7.0)); const grab = seg(t, 7.35, 7.45) - seg(t, 8.75, 8.85);
    ring(sx(beta), y0, 22 * th * (1 + grab * .15), C.live, 6, C.sheet);
    ctx.restore();
    // cursor arrives, grabs, drags
    const ca = expoOut(seg(t, 6.85, 7.35)); if (ca > 0 && t < 9.4) {
      const tx = sx(beta), ty = y0;
      const cx2 = lerp(1900, tx, ca) + (1 - ca) * 0, cy2 = lerp(1150, ty, ca) - Math.sin(ca * Math.PI) * 80;
      cursor(cx2, cy2, 1.3, grab);
    }
  }
  ctx.restore(); // sheet transform
  ctx.restore(); // camera

  // ---------- type in screen space, layered over the picture ----------
  // DELIGHT: huge, engraved, its print lines smear into the grid
  if (t < 1.8) {
    const th = lerp(.18, 1, expoOut(seg(t, 0, .45))) * (1 - seg(t, .95, 1.35) * .8);
    const smearP = cubicIn(seg(t, .95, 1.55));
    const sc = lerp(1.25, 1, expoOut(seg(t, 0, 1.2)));
    ctx.save(); ctx.translate(960, 560); ctx.scale(sc, sc);
    printText('DELIGHT', 0, 170, F(900, 470), C.light, { align: 'center', period: 16, thick: th, a: 1 - seg(t, 1.45, 1.7), smear: (i) => (i % 2 ? 1 : -1) * smearP * (900 + rnd(i, 3) * 900) });
    ctx.restore();
  }
  // track tag: lands as DELIGHT smears, stays through hook
  const tagIn = expoOut(seg(t, 1.0, 1.4)); const tagOut = seg(t, 9.0, 9.3);
  if (tagIn > 0 && tagOut < 1) {
    ctx.save(); ctx.globalAlpha = 1 - tagOut; ctx.translate(lerp(-520, 0, tagIn), 0);
    const w1 = tw('Claude Code Build Day Astana  ·', F(500, 26)), w2 = tw('DELIGHT TRACK', F(800, 26), 2);
    plate(54, 46, w1 + w2 + 70, 58, 29, 'rgba(17,22,29,.88)');
    txt('Claude Code Build Day Astana  ·', 82, 85, F(500, 26), C.light2);
    txt('DELIGHT TRACK', 82 + w1 + 12, 85, F(800, 26), C.liveD, { track: 2 });
    ctx.restore();
  }
  // line 1: "A paper's figure is frozen in print."
  const L1out = 4.0;
  land("A paper's figure", 360, 340, F(800, 120), C.ink, t, 1.95, { out: L1out, exitDy: 60 });
  land('is', 360, 520, F(400, 150, 'SI'), C.ink, t, 2.35, { out: L1out });
  if (t > 2.6 && t < 4.6) { // FROZEN in print lines, thaws into teal and slides off along the curve
    const p = expoOut(seg(t, 2.6, 2.9)); const th = lerp(.35, .55, p);
    const go = cubicIn(seg(t, 3.85, 4.5));
    printText('frozen', 490, 520, F(800, 190), go > 0 ? C.live : C.pink, { period: 12, thick: th + .2, a: clamp(p * 1.5), smear: (i) => go * (300 + i * 140) + (1 - p) * 120, drop: (i) => go * (i * 4) });
  }
  land('in print.', 1180, 520, F(400, 150, 'SI'), C.ink3, t, 3.05, { out: L1out });
  land('Bringing one to life by hand is slow, rare work.', 290, 990, F(700, 58), C.s2, t, 3.25, { out: L1out, rise: 30 });
  // line 2: "Thaw brings it to life"
  land('Thaw', 150, 250, F(900, 170), C.live, t, 4.1, { out: 7.2, dx: -60 });
  land('brings it to life,', 150 + tw('Thaw', F(900, 170)) + 34, 250, F(400, 110, 'SI'), C.ink, t, 4.35, { out: 7.2 });
  land('and checks it against the print.', 150, 340, F(650, 62), C.ink2, t, 5.55, { out: 7.2 });
  // line 3: "Now move it where the paper never went."
  land('Now move it', 150, 210, F(850, 120), C.ink, t, 7.2, { out: 9.25 });
  land('where the paper', 150, 330, F(400, 104, 'SI'), C.ink, t, 7.95, { out: 9.25 });
  land('never went.', 820, 330, F(850, 104), C.live, t, 8.45, { out: 9.25 });
  grain(t, .05);
});
ev(0, 'hit_big', 960); ev(.95, 'smear', 960); ev(1.0, 'paper_slam', 960); ev(1.75, 'print_run', 600); ev(1.95, 'word', 300); ev(2.35, 'word', 300); ev(2.6, 'stamp', 600); ev(3.05, 'word', 1200); ev(3.25, 'tick_soft', 600);
ev(3.85, 'thaw_swell', 800); ev(4.1, 'hit', 300); ev(4.35, 'word', 900); ev(5.35, 'refreeze_ticks', 900, { n: 12, dur: .55 }); ev(5.55, 'word', 400); ev(5.95, 'chime_ok', 1300);
ev(6.3, 'slide_grow', 960); ev(7.2, 'word', 300); ev(7.38, 'grab', 1000); ev(7.5, 'drag', 800, { dur: 1.2 }); ev(7.95, 'word', 400); ev(8.45, 'word', 900); ev(8.8, 'release', 700); ev(9.2, 'dive', 960, { dur: 1.0 });

// ---------- B. PROBLEM 10 - 22.2 (inside the dot: rust world) ----------
scene(10.2, 22.0, (t) => {
  const lt = t - 10.2;
  field('#a8461f', C.rust2, .35 + .1 * Math.sin(t * .4), .3, .95);
  motes(t, '#f3c9a8', 22, 3, 1.2, .35);
  push(t, 10.2, 22.0, 1, 1.12, 700, 540, -120);
  // the dot's ring still expanding past the frame at entry
  // we are inside the printed dot: its paper surround and ink ring open past the frame
  const rIn = expoIn(seg(t, 10.2, 10.6)) ; if (rIn < 1) { const R = lerp(355, 1400, rIn);
    ctx.save(); ctx.fillStyle = C.paper; ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.arc(960, 540, R + 40, 0, Math.PI * 2, true); ctx.fill('evenodd'); ring(960, 540, R + 20, C.pink, 44 * (1 + rIn)); ctx.restore(); }
  // camera drifts right along the quote line later
  const ride = inOut(seg(t, 12.3, 15.6));
  // --- Distill paused: a journal sheet with a stamp
  const shIn = expoOut(seg(t, 10.35, 10.85)); const shOut = expoIn(seg(t, 12.0, 12.45));
  if (shIn > 0 && shOut < 1) {
    ctx.save(); ctx.translate(lerp(1500, 1180, shIn) - shOut * 1400, 560 + shOut * 200); ctx.rotate(lerp(.3, .06, shIn) - shOut * .4);
    plate(-330, -430, 660, 860, 14, C.paper, { shadow: 60 });
    // a print-like interactive figure on the journal page: little slider and curve
    ctx.save(); ctx.globalAlpha = .9;
    for (let i = 0; i < 7; i++) { ctx.fillStyle = C.rule; ctx.fillRect(-270, -330 + i * 34, i === 0 ? 300 : 540 - (i % 3) * 60, 12); }
    ctx.restore();
    const pts = []; for (let i = 0; i <= 40; i++) { const u = i / 40; pts.push([-270 + u * 540, 160 - Math.sin(u * 3.1) * 140 * (1 - u * .3)]); }
    path(pts, C.pink, 5); for (let i = 0; i <= 40; i += 5) ring(pts[i][0], pts[i][1], 8, C.pink, 3, C.paper);
    ctx.lineWidth = 8; ctx.strokeStyle = C.rule; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(-270, 300); ctx.lineTo(270, 300); ctx.stroke(); ring(-40, 300, 18, C.pink, 5, C.sheet);
    // stamp
    const sp = seg(t, 11.25, 11.4); if (sp > 0) {
      ctx.save(); ctx.translate(0, 40); ctx.rotate(-.2); const sc = lerp(2.2, 1, expoOut(sp)); ctx.scale(sc, sc); ctx.globalAlpha = clamp(sp * 2);
      ctx.lineWidth = 9; ctx.strokeStyle = C.fail; rrect(-250, -80, 500, 160, 18); ctx.stroke();
      txt('PAUSED', 0, 18, F(900, 96), C.fail, { align: 'center', track: 6 }); txt('JULY 2021', 0, 62, F(700, 34), C.fail, { align: 'center', track: 8 });
      ctx.restore();
    }
    ctx.restore();
  }
  land('Distill,', 140, 430, F(400, 230, 'SI'), C.paper, t, 10.45, { out: 12.0, exitDx: -300 });
  land('the interactive journal', 150, 540, F(750, 64), '#f3c9a8', t, 10.8, { out: 12.0, exitDx: -300 });
  land('paused in 2021.', 150, 640, F(750, 64), C.paper, t, 11.25, { out: 12.0, exitDx: -300 });
  // --- the editors' quote, riding one long line
  const qx = 160 - ride * 1700;
  const words = ['“the', 'primary', 'bottleneck', 'is', 'the', 'amount', 'of', 'effort', 'it', 'takes', 'to', 'produce', 'these', 'articles”'];
  let x = qx; const fQ = F(420, 150, 'SI');
  const times = [12.35, 12.55, 12.8, 13.15, 13.3, 13.5, 13.75, 13.9, 14.35, 14.5, 14.7, 14.85, 15.1, 15.3];
  words.forEach((w, i) => {
    const isE = w === 'effort';
    const ww = tw(w, isE ? F(900, 150) : fQ);
    if (isE) { const pp = expoOut(seg(t, 14.0, 14.3)) * (1 - seg(t, 15.75, 15.95)); if (pp > 0) plate(x - 16, 440 + 80 * cubicIn(seg(t, 15.75, 15.95)), (ww + 32) * pp, 190, 18, C.paper); }
    land(w, x, 590, isE ? F(900, 150) : fQ, isE ? C.rust : C.paper, t, times[i], { out: 15.75, exitDy: 80 });
    x += ww + 38;
  });
  txt('— Distill editors, “Distill Hiatus”, July 2021', 160, 760, F(500, 34), '#f3c9a8', { a: seg(t, 13.0, 13.4) * (1 - seg(t, 15.6, 15.8)) });
  // --- new tools generate pages; a chart with no printed points to check it
  const cIn = expoOut(seg(t, 15.6, 16.1)); const cOut = expoIn(seg(t, 18.6, 19.0));
  if (cIn > 0 && cOut < 1) {
    ctx.save(); ctx.translate(lerp(2300, 1400, cIn), 780 - cOut * 1100); ctx.rotate(lerp(.2, -.05, cIn) + cOut * .3);
    plate(-480, -330, 960, 660, 20, C.sheet, { shadow: 50 });
    ctx.strokeStyle = C.rule; ctx.lineWidth = 3; ctx.strokeRect(-400, -250, 800, 440);
    const dp = cubicOut(seg(t, 16.0, 16.9)); const pts = [];
    for (let i = 0; i <= 60; i++) { const u = i / 60; pts.push([-400 + u * 800, 120 - Math.sin(u * 5.3 + 1 + Math.sin(t * 1.7) * .6) * 120 - u * 140 + Math.sin(u * 23 + t * 5) * 22]); } // it never settles: nothing pins it
    path(partial(pts, dp), C.fail, 7);
    txt('generated chart', -400, -275, F(650, 30), C.ink3);
    const qp = expoOut(seg(t, 17.0, 17.25)); if (qp > 0) {
      ctx.save(); ctx.translate(180, -20); ctx.rotate(.12); ctx.scale(qp, qp);
      plate(-230, -70, 460, 140, 70, C.fail); txt('hallucinated?', 0, 22, F(800, 62), C.paper, { align: 'center' }); ctx.restore();
    }
    ctx.restore();
  }
  land('New tools turn papers into pages.', 140, 230, F(800, 84), C.paper, t, 15.85, { out: 18.6 });
  land('Readers found charts', 140, 380, F(420, 96, 'SI'), C.paper, t, 16.6, { out: 18.6 });
  land('that were never in the paper.', 140, 490, F(420, 96, 'SI'), '#f3c9a8', t, 17.2, { out: 18.6 });
  txt('Hacker News thread, February 2026', 140, 570, F(500, 32), '#f3c9a8', { a: seg(t, 17.4, 17.8) * (1 - seg(t, 18.5, 18.7)) });
  // --- the pay-if-it-passes quote; "test" becomes a teal plate that fills the frame
  const q2 = [['“if it passes', 19.0], ['that', 19.35], ['test', 19.6], ['it’s a product', 20.0], ['I’d totally pay for.”', 20.4]];
  const f2 = F(420, 112, 'SI');
  let y2 = 360, x2 = 140; const pos = [[140, 360], [140, 520], [420, 520], [140, 680], [140, 840]];
  const fill = expoIn(seg(t, 21.1, 22.0));
  q2.forEach(([w, t0], i) => {
    const [px, py] = pos[i]; const isT = w === 'test';
    if (isT) {
      const ww = tw(w, F(900, 130)); const pp = expoOut(seg(t, 19.8, 20.1));
      if (pp > 0) { const cxp = px + ww / 2 + 20, cyp = py - 45; const ew = (ww + 60) * pp, eh = 160 * pp; const k = 1 + fill * 30;
        plate(cxp - ew * k / 2, cyp - eh * k / 2, ew * k, eh * k, 20 * (1 + fill * 8), C.live); }
      land(w, px + 20, py, F(900, 130), pp > 0 ? C.paper : C.paper, t, t0, { a: 1 - fill });
    } else land(w, px, py, f2, C.paper, t, t0, { out: 21.15 });
  });
  txt('— a Hacker News reader, on such pages', 140, 950, F(500, 32), '#f3c9a8', { a: seg(t, 20.6, 20.9) * (1 - seg(t, 21.1, 21.3)) });
  vignette(.35); grain(t, .06);
});
ev(10.2, 'whoosh_in', 960, { dur: .5 }); ev(10.45, 'word_low', 300); ev(10.8, 'word', 400); ev(11.25, 'stamp_big', 1180); ev(12.0, 'whoosh', 200, { dur: .4 });
[12.35, 12.55, 12.8, 13.15, 13.3, 13.5, 13.75, 13.9, 14.35, 14.5, 14.7, 14.85, 15.1, 15.3].forEach((x, i) => ev(x, i === 7 ? 'plate' : 'tick_soft', 400 + i * 60));
ev(15.6, 'paper_slide', 1600); ev(15.85, 'word', 400); ev(16.0, 'scribble', 1240, { dur: .9 }); ev(16.6, 'word', 300); ev(17.0, 'glitch', 1400); ev(17.2, 'word', 300); ev(18.6, 'whoosh', 1200, { dur: .4 });
ev(19.0, 'word', 300); ev(19.35, 'word', 300); ev(19.6, 'word', 500); ev(19.8, 'plate', 500); ev(20.0, 'word', 300); ev(20.4, 'word', 400); ev(21.0, 'riser', 960, { dur: 1.0 });

// ---------- C1. THESIS 22.2 - 25.6 (teal field from the plate) ----------
scene(22.0, 25.8, (t) => {
  field('#0f7f92', '#063540', .5 + .1 * Math.sin(t * .5), .45, .9);
  motes(t, '#9fe3ea', 20, 5, 1.4, .35);
  push(t, 22.0, 25.6, 1.0, 1.1, 300, 500);
  land('So Thaw checks', 140, 300, F(850, 150), C.paper, t, 22.3, { out: 25.0 });
  land('every live figure', 140, 470, F(420, 150, 'SI'), C.paper, t, 22.8, { out: 25.0 });
  land('against the printed one.', 140, 640, F(850, 128), '#9fe3ea', t, 23.35, { out: 25.0 });
  // printed points in a row; a live line threads through them and runs off right
  const n = 9; const thr = inOut(seg(t, 23.9, 24.7));
  const pts = []; for (let i = 0; i <= 80; i++) { const u = i / 80; pts.push([140 + u * 1700, 850 - Math.sin(u * Math.PI * 1.1) * 90]); }
  for (let i = 0; i < n; i++) { const idx = Math.round(i * 80 / (n - 1)); const [x, y] = pts[idx]; const p = expoOut(seg(t, 23.5 + i * .05, 23.7 + i * .05)); const hit = seg(t, 23.9 + i / n * .8, 24.0 + i / n * .8);
    if (p > 0) ring(x, y, 14 * p * (1 + Math.sin(hit * Math.PI) * .5), hit > 0 ? C.paper : '#9fe3ea', 5, null); }
  const run = expoIn(seg(t, 24.9, 25.6));
  if (thr > 0) path(pts.slice(Math.floor(run * 80), Math.max(2, Math.floor(thr * 80))), C.paper, 10);
  grain(t, .05);
});
ev(22.0, 'drop', 960); ev(22.3, 'word', 400); ev(22.8, 'word', 400); ev(23.35, 'word', 600); ev(23.5, 'pops', 900, { n: 9, dur: .45 }); ev(23.9, 'refreeze_ticks', 960, { n: 9, dur: .8 }); ev(24.9, 'whoosh', 1700, { dur: .6 });

// ---------- footage helper: a real screen as a lit sheet ----------
function footSheet(name, ft, o) {
  // o: {x,y,w,h (screen rect), rot, crop:[sx,sy,sw,sh] in 1920x1080 frame, a}
  const im = footFrame(name, ft);
  ctx.save(); ctx.globalAlpha *= (o.a ?? 1); ctx.translate(o.x + o.w / 2, o.y + o.h / 2); ctx.rotate(o.rot || 0); if (o.sc) ctx.scale(o.sc, o.sc);
  ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 70; ctx.shadowOffsetY = 30;
  plate(-o.w / 2, -o.h / 2, o.w, o.h, 22, C.paper); ctx.shadowColor = 'transparent';
  ctx.save(); rrect(-o.w / 2, -o.h / 2, o.w, o.h, 22); ctx.clip();
  if (im) { const [sx, sy, sw, sh] = o.crop || [0, 0, im.naturalWidth, im.naturalHeight]; ctx.drawImage(im, sx, sy, sw, sh, -o.w / 2, -o.h / 2, o.w, o.h); }
  else { ctx.fillStyle = C.paper; ctx.fillRect(-o.w / 2, -o.h / 2, o.w, o.h); txt(`[${name} ${ft.toFixed(1)}s]`, 0, 0, F(600, 40), C.ink3, { align: 'center' }); }
  ctx.restore(); ctx.restore();
}
function chip(x, y, label, bg, fg, p = 1, font = F(700, 34)) { if (p <= 0) return; const w = tw(label, font) + 56; ctx.save(); ctx.translate(x, y); ctx.scale(expoOut(p), expoOut(p)); plate(0, -32, w, 64, 32, bg); txt(label, 28, 12, font, fg); ctx.restore(); return w; }
function replayTag(t, a, label = 'Replay of a saved run · waits shortened') { if (a <= 0) return; ctx.save(); ctx.globalAlpha = a; plate(1920 - 54 - 640, 46, 640, 56, 28, 'rgba(17,22,29,.85)'); ctx.fillStyle = C.failD; ctx.beginPath(); ctx.arc(1920 - 54 - 610, 74, 8, 0, 7); ctx.fill(); txt(label, 1920 - 54 - 590, 83, F(600, 26), C.light); ctx.restore(); }

// ---------- C2. LANDING: paste a link 25.6 - 30.2 (real landing page, typed for real) ----------
scene(25.6, 30.2, (t) => {
  field('#1d2733', C.deep, .7, .2, 1.0);
  motes(t, '#9fe3ea', 12, 21, 1.0, .2);
  const L = FOOT.landing; const fi = clamp(Math.floor((t - 26.0) * 30), 0, (L ? L.n : 1) - 1);
  const arrive = expoOut(seg(t, 25.6, 26.3));
  const zin = inOut(seg(t, 26.3, 27.6));
  const crop = lerp4(lerp4([0, 0, 1920, 1080], [430, 230, 1060, 596], zin), [560, 330, 760, 427], inOut(seg(t, 27.6, 29.2)));
  const rect = [lerp(1400, 170, arrive), lerp(-300, 40, arrive), 1580, 889];
  ctx.save(); ctx.translate(rect[0] + rect[2] / 2, rect[1] + rect[3] / 2); ctx.rotate(lerp(.12, -.01, arrive)); ctx.translate(-rect[0] - rect[2] / 2, -rect[1] - rect[3] / 2);
  const map = footCrop('landing', fi / 30, crop, rect);
  // the button gets pressed: it pops, and its teal fills the frame (the next world)
  const btn = map(1201, 425); const bs = rect[2] / crop[2];
  const press = seg(t, 29.25, 29.4); const fill = expoIn(seg(t, 29.45, 30.2));
  if (press > 0) { const k = 1 - .08 * Math.sin(Math.PI * press) + fill * 40; plate(btn[0] - 70 * bs * k, btn[1] - 24 * bs * k, 140 * bs * k, 48 * bs * k, 10 * bs * (1 + fill * 10), '#0b6e80'); }
  if (L && L.mouse && t > 26.0 && fill < .3) { const mp = L.mouse[fi]; if (mp) { const p = t > 28.8 ? map(1201, 425) : map(mp[0], mp[1]); const tr = expoOut(seg(t, 28.5, 29.1)); const m0 = map(mp[0], mp[1]); cursor(lerp(m0[0], p[0], tr) + 4, lerp(m0[1], p[1], tr) + 8, 1.3, press > 0 ? 1 : 0); } }
  ctx.restore();
  chain(120, 1040, [['Paste an arXiv link', F(850, 76), C.light, 26.4], ['(real landing page)', F(420, 40, 'SI'), C.light2, 26.8]], t, { out: 29.3 });
  grain(t, .05);
});
ev(25.6, 'paper_slide', 1500); ev(26.3, 'whoosh', 900, { dur: 1.2 }); ev(26.4, 'word', 300); ev(27.0, 'type_run', 900, { n: 30, dur: 2.2 }); ev(29.25, 'grab', 1200); ev(29.45, 'riser', 1000, { dur: .7 });

// ---------- C3. BUILD replay 30 - 41.2 ----------
const STAGES = [
  { t: 30.3, word: 'READ', who: 'Claude Sonnet 5.5', line: 'reads the whole PDF, figures included, and picks the figure that shows the mechanism.' },
  { t: 33.8, word: 'DIGITIZE', who: 'Claude Sonnet 5.5', line: 'reads the numbers off that figure from a high-resolution crop.' },
  { t: 37.3, word: 'BUILD', who: 'Claude Sonnet 5.5', line: 'writes the model as a JavaScript simulation.' },
];
const BUILD_CROP = [380, 0, 1200, 675];
scene(30.0, 41.2, (t) => {
  field('#0f6f80', '#06303a', .75, .25, 1.1);
  motes(t, '#9fe3ea', 14, 23, 1.0, .22);
  whip(t, 30.0, 41.0, false, true);
  const ft = (t - 30.0) * 1.36;
  const arrive = expoOut(seg(t, 30.0, 30.6));
  const rect = [lerp(1920, 620, arrive), lerp(180, 110, arrive), 1280, 720];
  ctx.save();
  const bc = cropKeys(t, [[30.0, BUILD_CROP], [31.6, [340, 30, 820, 461]], [34.2, [340, 30, 820, 461]], [35.4, [860, 0, 760, 428]], [37.6, [860, 0, 760, 428]], [38.8, [1160, 40, 520, 292]], [40.4, [1160, 40, 520, 292]], [41.2, BUILD_CROP]]);
  footCrop('build', ft, bc, rect);
  ctx.restore();
  replayTag(t, seg(t, 30.1, 30.4) * (1 - seg(t, 40.9, 41.2)), 'Replay of a saved 2-minute run · sped up');
  for (let i = 0; i < STAGES.length; i++) {
    const s = STAGES[i]; const end = i < STAGES.length - 1 ? STAGES[i + 1].t - .15 : 40.9;
    if (t < s.t - .1 || t > end + .3) continue;
    land(s.word, 80, 300, F(900, 100), C.paper, t, s.t, { out: end, exitDy: -80 });
    chip(86, 380, s.who, '#08434e', '#9fe3ea', seg(t, s.t + .15, s.t + .4) * (1 - seg(t, end, end + .15)));
    const words = s.line.split(' '); let lx = 86, ly = 500; const f = F(420, 54, 'SI');
    words.forEach((w, k) => { const ww = tw(w + ' ', f); if (lx + ww > 590) { lx = 86; ly += 64; } land(w, lx, ly, f, C.paper, t, s.t + .35 + k * .06, { out: end, rise: 30 }); lx += ww; });
  }
  grain(t, .05);
});
STAGES.forEach(s => { ev(s.t, 'stage', 300); ev(s.t + .15, 'chip', 200); ev(s.t + .35, 'type_run', 300, { n: 10, dur: .8 }); });
ev(30.0, 'drop', 960);

// ---------- C4. CHECK + REPAIR 41 - 51.5 (motion: the checker, plain code) ----------
const KU = window.D.ku; let kuOut = null; function kuSim() { if (!kuOut) kuOut = window.D.kuSim({ w0: 1 }); return kuOut; }
scene(41.0, 51.6, (t) => {
  field('#1b2530', C.deep, .65 + .1 * Math.sin(t * .4), .35, 1.0);
  motes(t, '#5ccad8', 12, 13, .6, .18);
  whip(t, 41.0, 51.4, true, true);
  // camera: leans in on the comparison, then follows the report back to Claude and returns
  const fol = Math.sin(Math.PI * inOut(seg(t, 44.5, 47.4)));
  const dol = inOut(seg(t, 41.4, 43.3)) * (1 - inOut(seg(t, 43.6, 44.6))) + inOut(seg(t, 47.3, 49.4)) * (1 - inOut(seg(t, 49.8, 50.6)));
  ctx.save(); push(t, 41.0, 51.6, 1.0, 1.07, 1300, 520); ctx.translate(760, 470); ctx.scale(1 + .22 * dol, 1 + .22 * dol); ctx.translate(-760, -470); ctx.translate(260 * fol, 0);
  const P = { x: 860, y: 170, w: 920, h: 560 };
  const mx = k => P.x + k / 5 * P.w, my = v => P.y + P.h - v * P.h;
  const sheetIn = expoOut(seg(t, 41.0, 41.5));
  ctx.save(); ctx.translate(0, (1 - sheetIn) * 700); ctx.rotate((1 - sheetIn) * .1);
  plate(P.x - 110, P.y - 90, P.w + 180, P.h + 190, 20, C.paper, { shadow: 60 });
  ctx.strokeStyle = C.grid; ctx.lineWidth = 2; for (let v = 0; v <= 1.001; v += .25) { ctx.beginPath(); ctx.moveTo(P.x, my(v)); ctx.lineTo(P.x + P.w, my(v)); ctx.stroke(); }
  ctx.strokeStyle = C.pink; ctx.lineWidth = 2.5; ctx.strokeRect(P.x, P.y, P.w, P.h);
  txt('coupling K', P.x + P.w / 2, P.y + P.h + 60, F(500, 26), C.ink3, { align: 'center' }); txt('Kuramoto 3D · Figure 4(a)', P.x, P.y - 34, F(650, 28), C.ink2);
  // digitized points
  const dig = KU.digitized.ansatz;
  dig.forEach(([k, v], i) => { const p = seg(t, 41.4 + i * .02, 41.55 + i * .02); if (p > 0) ring(mx(k), my(v), 8 * (1 + (1 - expoOut(p))), C.pink, 3, C.paper); });
  // attempt 1: the run returns NaN: a curve that shatters
  const a1 = seg(t, 42.6, 43.2);
  if (a1 > 0 && t < 44.6) {
    const o = kuSim(); const pts = o.x.map((k, i) => [mx(k), my(o.series.ansatz[i])]).filter(p => p[0] < P.x + P.w);
    const brk = seg(t, 43.25, 43.9);
    if (brk <= 0) path(partial(pts, a1 * .42), C.live, 6, { a: .9 });
    else pts.slice(0, Math.floor(pts.length * .42)).forEach((p, i) => { if (i % 2) return; const dx = (rnd(i, 1) - .5) * 300 * brk, dy = (rnd(i, 2)) * 500 * expoIn(brk); ctx.save(); ctx.globalAlpha = 1 - brk; ctx.fillStyle = C.fail; ctx.fillRect(p[0] + dx, p[1] + dy, 9, 9); ctx.restore(); });
  }
  // attempt 2: the repaired code: the curve passes through the points
  const a2 = cubicOut(seg(t, 47.4, 48.3));
  if (a2 > 0) { const o = kuSim(); const pts = o.x.map((k, i) => [mx(k), my(o.series.ansatz[i])]); path(partial(pts, a2), C.live, 7);
    dig.forEach(([k, v], i) => { const hit = seg(t, 47.4 + k / 5 * .9, 47.6 + k / 5 * .9); if (hit > 0 && hit < 1) ring(mx(k), my(v), 8 * (1 + Math.sin(hit * Math.PI) * .7), C.live, 4, C.paper); }); }
  // point-by-point gap ticks during the comparison
  if (t > 48.3 && t < 51.6) { dig.forEach(([k, v], i) => { const p = seg(t, 48.3 + i * .03, 48.45 + i * .03); if (p <= 0) return; ctx.strokeStyle = C.live; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(mx(k), my(v) - 18 * p); ctx.lineTo(mx(k), my(v) + 18 * p); ctx.stroke(); }); }
  ctx.restore();

  // the checker's verdict meter under the sheet: error as % of the y-axis span
  const meterIn = expoOut(seg(t, 42.2, 42.6));
  if (meterIn > 0) {
    const mx0 = 820, mx1 = 1780, myy = 905; const xs = e => mx0 + Math.min(e, 30) / 30 * (mx1 - mx0);
    ctx.save(); ctx.globalAlpha = meterIn;
    ctx.fillStyle = C.ok; ctx.fillRect(mx0, myy, xs(6) - mx0, 18); ctx.fillStyle = C.partD; ctx.fillRect(xs(6), myy, xs(15) - xs(6), 18); ctx.fillStyle = C.failD; ctx.fillRect(xs(15), myy, mx1 - xs(15), 18);
    txt('< 6% reproduced', mx0, myy + 58, F(600, 24), C.okD); txt('< 15% partial', xs(6) + 10, myy + 58, F(600, 24), C.partD); txt('failed', xs(15) + 10, myy + 58, F(600, 24), C.failD);
    txt('error, % of the y-axis span', mx0, myy - 18, F(500, 24), C.light2);
    // needle
    let e = 30; if (t > 48.3) e = lerp(30, 1.0, expoOut(seg(t, 48.3, 49.1)));
    const nx = xs(e); ctx.fillStyle = C.light; ctx.beginPath(); ctx.moveTo(nx, myy - 4); ctx.lineTo(nx - 14, myy - 30); ctx.lineTo(nx + 14, myy - 30); ctx.fill();
    ctx.restore();
  }
  // verdict stamps
  const v1 = seg(t, 43.6, 43.75); if (v1 > 0 && t < 45.0) { ctx.save(); ctx.translate(1300, 470); ctx.rotate(-.1); const sc = lerp(2, 1, expoOut(v1)); ctx.scale(sc, sc); plate(-330, -70, 660, 140, 70, C.fail); txt('Attempt 1 · failed', 0, 18, F(800, 54), C.paper, { align: 'center' }); ctx.restore();
    txt('series.quad contains NaN or Infinity.', 1300, 590, F(500, 32, 'G'), C.fail, { align: 'center', a: seg(t, 43.8, 44.0) * (1 - seg(t, 44.8, 45.0)) }); }
  const v2 = seg(t, 49.1, 49.25); if (v2 > 0) { ctx.save(); ctx.translate(1520, 300); ctx.rotate(-.06); const sc = lerp(2, 1, expoOut(v2)); ctx.scale(sc, sc); plate(-300, -60, 600, 120, 60, C.okW); glyphCheck(-240, 0, 40, C.ok, seg(t, 49.2, 49.5)); txt('Reproduced · 1.0%', 30, 18, F(800, 48), C.ok, { align: 'center' }); ctx.restore(); }
  // the report travels back to Claude: a paper slip flies left along an arc to the chip
  const back = seg(t, 44.6, 45.6);
  if (back > 0 && back < 1) { const u = inOut(back); const x = lerp(1300, 330, u), y = lerp(590, 470, u) - Math.sin(u * Math.PI) * 220; ctx.save(); ctx.translate(x, y); ctx.rotate(-u * .5); plate(-150, -40, 300, 80, 10, C.failW, { shadow: 20 }); txt('checker report', 0, 10, F(650, 28), C.fail, { align: 'center' }); ctx.restore(); }
  ctx.restore();
  // left column: who does what
  land('CHECK', 90, 300, F(900, 150), C.light, t, 41.3, { out: 44.4, exitDy: -80 });
  chip(100, 390, 'plain code · no model', C.light, C.deep, seg(t, 41.45, 41.7) * (1 - seg(t, 44.4, 44.55)));
  const lf = F(420, 54, 'SI');
  land('runs it at the paper’s own', 100, 510, lf, C.light, t, 41.7, { out: 44.4, rise: 30 });
  land('parameters and compares it', 100, 576, lf, C.light, t, 41.85, { out: 44.4, rise: 30 });
  land('point by point.', 100, 642, lf, C.light, t, 42.0, { out: 44.4, rise: 30 });
  land('REPAIR', 90, 300, F(900, 150), C.failD, t, 44.55, { out: 47.3, exitDy: -80 });
  chip(100, 470, 'Claude Sonnet 5.5', C.live, C.paper, seg(t, 45.3, 45.55) * (1 - seg(t, 47.3, 47.45)));
  land('The report goes back.', 100, 590, lf, C.light, t, 45.6, { out: 47.3, rise: 30 });
  land('Claude fixes the code,', 100, 656, lf, C.light, t, 45.85, { out: 47.3, rise: 30 });
  land('up to two times.', 100, 722, lf, C.light2, t, 46.1, { out: 47.3, rise: 30 });
  land('CHECK', 90, 300, F(900, 150), C.liveD, t, 47.35, { out: 51.2, exitDy: -80 });
  chip(100, 390, 'attempt 2', C.light, C.deep, seg(t, 47.5, 47.7) * (1 - seg(t, 51.2, 51.35)));
  land('The paper’s points', 100, 510, lf, C.light, t, 49.3, { out: 51.2, rise: 30 });
  land('sit on the live curve.', 100, 576, lf, C.liveD, t, 49.5, { out: 51.2, rise: 30 });
  // the same moment in the real product: its attempts panel rises over the drawing
  const ins = expoOut(seg(t, 50.0, 50.6)); if (ins > 0) { ctx.save(); ctx.translate(0, (1 - ins) * 1100); ctx.rotate((1 - ins) * .1); footCrop('build', 21.0, [880, 0, 685, 800], [1080, 70, 702, 820]); ctx.restore(); }
  replayTag(t, seg(t, 41, 41.3) * (1 - seg(t, 51.2, 51.5)), ins > 0 ? 'The same check in the product (saved run)' : 'From the saved Kuramoto run, 2 Dec 2026');
  grain(t, .05);
});
ev(41.0, 'paper_slam', 1300); ev(41.3, 'stage', 300); ev(41.45, 'chip', 200); ev(41.4, 'pops', 1300, { n: 23, dur: .6 }); ev(42.6, 'draw', 1200, { dur: .6 }); ev(43.25, 'shatter', 1300); ev(43.6, 'stamp_fail', 1300);
ev(44.55, 'stage_low', 300); ev(44.6, 'whoosh', 800, { dur: 1.0 }); ev(45.3, 'chip', 300); ev(45.6, 'type_run', 300, { n: 12, dur: 1.0 }); ev(47.35, 'stage', 300); ev(47.4, 'draw', 1200, { dur: .9 }); ev(47.4, 'refreeze_ticks', 1300, { n: 14, dur: .9 }); ev(48.3, 'needle', 1300, { dur: .8 }); ev(49.1, 'chime_ok', 1500); ev(49.3, 'word', 300); ev(50.0, 'paper_slide', 1400);

// ---------- C5. WRITE (Haiku) 51.4 - 55.6 ----------
scene(51.4, 55.6, (t) => {
  field('#0f6f80', '#06303a', .75, .25, 1.1);
  motes(t, '#9fe3ea', 14, 25, 1.0, .22);
  whip(t, 51.4, 55.4, true, true);
  const p = expoOut(seg(t, 51.4, 52.0));
  ctx.save();
  // footage 31.2-35.4 s: the log's real "Write the article / Haiku 5.5" step (was the Sonnet "Write the simulation" step)
  footCrop('build', 31.2 + (t - 51.4) * 1.0, cropKeys(t, [[51.4, BUILD_CROP], [52.8, [340, 520, 820, 461]], [55.6, [400, 700, 600, 338]]]), [lerp(1920, 620, p), 110, 1280, 720]);
  ctx.restore();
  replayTag(t, seg(t, 51.5, 51.8) * (1 - seg(t, 55.3, 55.6)), 'Replay of a saved 2-minute run · sped up');
  land('WRITE', 80, 300, F(900, 100), C.paper, t, 51.6, { out: 55.2, exitDy: -80 });
  chip(86, 380, 'Claude Haiku 5.5', '#08434e', '#9fe3ea', seg(t, 51.75, 52.0) * (1 - seg(t, 55.2, 55.35)));
  land('writes a short article', 86, 500, F(420, 54, 'SI'), C.paper, t, 52.0, { out: 55.2, rise: 30 });
  land('in plain language.', 86, 564, F(420, 54, 'SI'), C.paper, t, 52.2, { out: 55.2, rise: 30 });
  grain(t, .05);
});
ev(51.4, 'paper_slide', 1300); ev(51.6, 'stage', 300); ev(51.75, 'chip', 200); ev(52.0, 'type_run', 300, { n: 8, dur: .6 });

// ---------- D1. READER 55.4 - 68.2: the real article, the real slider ----------
// crop-camera on a captured frame: crop [x,y,w,h] in page px drawn into screen rect
function footCrop(name, ft, crop, rect, o = {}) {
  const im = footFrame(name, ft); const [x, y, w, h] = rect;
  ctx.save(); ctx.globalAlpha *= (o.a ?? 1);
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 70; ctx.shadowOffsetY = 26; plate(x, y, w, h, 24, '#f2ede3'); ctx.restore();
  ctx.save(); rrect(x, y, w, h, 24); ctx.clip(); if (im) ctx.drawImage(im, crop[0], crop[1], crop[2], crop[3], x, y, w, h); ctx.restore();
  ctx.restore();
  return (px, py) => [x + (px - crop[0]) / crop[2] * w, y + (py - crop[1]) / crop[3] * h];
}
const lerp4 = (a, b, p) => a.map((v, i) => lerp(v, b[i], p));
scene(55.4, 68.2, (t) => {
  field('#0d5563', C.teal, .5 + .15 * Math.sin(t * .3), .3, 1.0);
  motes(t, '#9fe3ea', 14, 9, .8, .25);
  whip(t, 55.4, 68.0, true, true);
  const A = FOOT.article; const fps = 30;
  const play = t - 58.4; const fi = clamp(Math.floor(play * fps), 0, (A ? A.n : 1) - 1); const ft = fi / fps;
  // camera on the page: whole pair -> the live pane and its slider -> back out
  const cropPair = [330, 25, 1260, 709], cropLive = [420, 80, 1140, 641];
  const inP = inOut(seg(t, 58.0, 59.4)) * (1 - inOut(seg(t, 65.4, 67.6)));
  const look = inOut(seg(t, 55.8, 58.2)) * (1 - inOut(seg(t, 58.0, 59.0)));
  const crop = lerp4(lerp4(cropPair, [700, 90, 840, 473], look), cropLive, inP);
  const arrive = expoOut(seg(t, 55.4, 56.2));
  const rect = [lerp(700, 150, arrive), lerp(1200, 34, arrive), 1620, 912];
  const map = footCrop('article', Math.max(0, ft), crop, rect);
  // the cursor that drags the slider (recorded with the footage)
  if (A && A.mouse && play > 0) { const mp = A.mouse[fi]; if (mp) { const [sx, sy] = map(mp[0], mp[1]); cursor(sx, sy, 1.25, A.down[fi] ? .6 : 0); } }
  // words: they share the frame with the live pane, never a caption bar
  chain(150, 1030, [['The paper’s points', F(850, 76), C.paper, 56.1], ['sit on the live curve.', F(420, 80, 'SI'), '#9fe3ea', 56.5]], t, { out: 58.3 });
  chain(150, 1030, [['Drag a slider:', F(850, 76), C.paper, 59.6, 65.4], ['the curve leaves the paper,', F(420, 80, 'SI'), '#9fe3ea', 60.4, 63.2]], t);
  chain(150 + tw('Drag a slider:', F(850, 76)) + 26, 1030, [['into what it never showed.', F(420, 80, 'SI'), C.paper, 63.4, 65.4]], t);
  land('Real reader page · arXiv 2609.21904, Figure 2', 1770, 1068, F(500, 22), '#9fe3ea', t, 56.3, { align: 'right', out: 67.6, rise: 10 });
  grain(t, .04);
});
ev(55.4, 'paper_slam', 960); ev(56.1, 'word', 400); ev(56.5, 'word_low', 1100); ev(58.0, 'whoosh', 1300, { dur: 1.2 }); ev(59.6, 'word', 300);
ev(59.45, 'grab', 900); ev(59.6, 'drag', 800, { dur: 2.3 }); ev(60.4, 'word_low', 900); ev(63.4, 'word_low', 900); ev(62.6, 'drag', 1000, { dur: 2.0 }); ev(65.0, 'release', 1100);

// ---------- D2. FAILURES STATED PLAINLY 68 - 75 ----------
scene(68.0, 75.2, (t) => {
  field('#5a2216', C.rust2, .6, .3, 1.0);
  motes(t, '#f6c1b2', 14, 11, .7, .25);
  whip(t, 68.0, 75.0, true, true);
  const p = expoOut(seg(t, 68, 68.6)); const z = seg(t, 68.6, 75);
  const crop = lerp4([420, 30, 1100, 619], [430, 30, 900, 506], inOut(z));
  footCrop('fail', 0, crop, [lerp(1900, 500, p), lerp(240, 40, p), 1380, 776], {});
  chain(90, 960, [['When it misses,', F(850, 104), C.paper, 68.4], ['it says so.', F(420, 120, 'SI'), '#f6c1b2', 68.9]], t, { out: 74.8 });
  const n = window.D.op.notes[0];
  land('“' + n.split('.')[0] + '.”', 90, 1040, F(500, 34), '#f6c1b2', t, 69.8, { out: 74.8, rise: 20 });
  grain(t, .05);
});
ev(68.0, 'whoosh_in', 1500, { dur: .5 }); ev(68.4, 'word', 300); ev(68.9, 'word_low', 900); ev(69.8, 'stamp_fail', 900);

// ---------- D3. COST AND TIME 75 - 84 ----------
scene(75.0, 84.2, (t) => {
  field('#1d2733', C.deep, .4, .3, 1.0);
  const run = window.D.sir.run;
  motes(t, '#5ccad8', 12, 19, .6, .18);
  whip(t, 75.0, 99, true, false);
  ctx.translate(0, -1000 * cubicIn(seg(t, 82.0, 82.5))); push(t, 75, 82, 1, 1.16, 300, 560);
  land('This paper:', 120, 300, F(420, 110, 'SI'), C.light, t, 75.3, { out: 83.6 });
  // rolling numbers
  const r1 = expoOut(seg(t, 75.8, 77.0)); const secs = Math.round(lerp(0, +run.totalSeconds, r1)); const usd = lerp(0, run.totalUsd, r1);
  if (t > 75.8) { txt(`${secs} s`, 120, 520, F(900, 220), C.liveD, { a: seg(t, 75.8, 76.0) }); txt(`$${usd.toFixed(2)}`, 820, 520, F(900, 220), C.paper, { a: seg(t, 75.9, 76.1) }); }
  // stage strip: models per stage
  const st = run.stages; let x = 120; const cw = 280;
  st.forEach((s, i) => { const p = seg(t, 77.2 + i * .15, 77.45 + i * .15); const w = cw; if (p <= 0) return; const who = s.model.includes('haiku') ? 'Haiku 5.5' : 'Sonnet 5.5';
    ctx.save(); ctx.translate(x + w / 2, 660); ctx.scale(expoOut(p), expoOut(p)); plate(-w / 2 + 6, -70, w - 12, 140, 18, s.model.includes('haiku') ? '#2e3a48' : C.live);
    txt(s.stage, 0, -4, F(800, 44), C.paper, { align: 'center' }); txt(who + ' · ' + (+s.seconds).toFixed(0) + ' s', 0, 44, F(500, 28), C.light, { align: 'center' }); ctx.restore(); x += w; });
  land('A typical paper: 1–4 minutes, about $0.25–0.45.', 120, 860, F(650, 62), C.light, t, 79.0, { out: 83.8 });
  grain(t, .05);
});
ev(75.0, 'whoosh_in', 960, { dur: .4 }); ev(82.0, 'whoosh', 960, { dur: .5 }); ev(75.3, 'word', 300); ev(75.8, 'counter', 800, { dur: 1.2 }); ev(77.2, 'pops', 900, { n: 6, dur: .9 }); ev(79.0, 'word', 400);

// ---------- E. END 84 - 100: the curve that ran through the film folds into the mark ----------
function curvePts(u) { return [lerp(80, 1840, u), 960 - Math.sin(u * Math.PI * .95) * 330 + u * 40]; }
function markPts(u, cx, cy, S) { return [cx + (u * 100 - 50) * S / 100, cy + (30 - Math.sin(u * Math.PI * .95) * 70 + u * 10) * S / 100]; }
scene(82.4, 84.0, (t) => { // overlay on the cost scene: a live curve threads its printed points
  const d = inOut(seg(t, 82.5, 83.5)); const pts = []; for (let i = 0; i <= 60; i++) pts.push(curvePts(i / 60));
  for (let i = 0; i <= 60; i += 6) { const p = expoOut(seg(t, 82.4 + i / 600, 82.6 + i / 600)); if (p > 0) ring(pts[i][0], pts[i][1], 12 * p, C.light, 4, null); }
  if (d > 0) path(pts.slice(0, Math.max(2, Math.floor(d * 61))), C.liveD, 9);
});
scene(84.0, 92.01, (t) => {
  field('#1d2733', C.deep, .5, .4 + .05 * Math.sin(t * .5), .9);
  motes(t, '#5ccad8', 10, 17, .4, .15);
  const fold = inOut(seg(t, 84.0, 85.3)); const S = lerp(1, 280, 1) ; const cx = 960, cy = 430;
  const pts = []; for (let i = 0; i <= 60; i++) { const u = i / 60; const a = curvePts(u), b = markPts(u, cx, cy, 280); pts.push([lerp(a[0], b[0], fold), lerp(a[1], b[1], fold)]); }
  // dots at the start of the stroke stay printed; the rest turns solid live ink
  const solidFrom = Math.round(lerp(0, 20, seg(t, 84.6, 85.6)));
  for (let i = 0; i < solidFrom; i += 6) ring(pts[i][0], pts[i][1], lerp(12, 12, fold), C.liveD, lerp(4, 8, fold), null);
  path(pts.slice(Math.max(0, solidFrom - 1)), C.liveD, lerp(9, 24, fold));
  const hit = seg(t, 86.0, 86.15); const punch = 1 + .04 * Math.sin(Math.PI * seg(t, 86.0, 86.3));
  const wp = seg(t, 85.9, 86.6);
  ctx.save(); ctx.translate(960, 800); ctx.scale(punch, punch); ctx.translate(-960, -800);
  if (wp > 0) printText('Thaw', 960, 830, F(800, 250), C.light, { align: 'center', period: 14, thick: lerp(.15, 1, expoOut(wp)), smear: i => (1 - expoOut(wp)) * (i % 2 ? 1 : -1) * 700 });
  ctx.restore();
  land('Papers whose figures you can move.', 960, 935, F(420, 60, 'SI'), C.light2, t, 87.0, { align: 'center' });
  txt('Claude Code Build Day Astana · Delight track', 960, 1025, F(600, 28), C.liveD, { align: 'center', a: seg(t, 87.8, 88.4), track: 1 });
  grain(t, .05);
});
ev(82.4, 'pops', 900, { n: 11, dur: .5 }); ev(82.5, 'draw', 900, { dur: 1.0 }); ev(84.0, 'riser', 960, { dur: 2.0 }); ev(86.0, 'logo_hit', 960); ev(87.0, 'word_low', 960); ev(87.8, 'tick_soft', 960);

[40.7, 51.1, 55.1, 67.7, 74.7].forEach(x => ev(x, 'whoosh', 1300, { dur: .75 }));
// ====================================================================
window.DUR = DUR;
window.renderAt = function (t) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.filter = 'none'; ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = C.deep; ctx.fillRect(0, 0, W, H);
  // later scenes draw over earlier ones where ranges overlap
  for (const s of scenes) if (t >= s.a && t < s.b) { ctx.save(); s.fn(t); ctx.restore(); }
};
window.prepare = async function (t) {
  missing.clear(); renderAt(t); if (missing.size) { await Promise.all([...missing].map(loadImg)); }
};
window.ready = (async () => { await Promise.all([document.fonts.load(F(900, 100)), document.fonts.load(F(400, 100, 'S')), document.fonts.load(F(400, 100, 'SI'))]); await document.fonts.ready; return true; })();
// preview scrubber
if (location.search.includes('ui')) { const ui = document.getElementById('ui'); ui.style.display = 'block'; const sc = document.getElementById('scrub'); sc.oninput = async () => { await window.prepare(+sc.value); renderAt(+sc.value); document.getElementById('tl').textContent = (+sc.value).toFixed(2); }; window.ready.then(() => renderAt(0)); }
