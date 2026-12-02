// Tieout proof field: every input case of the proof is one cell.
// Cells start as empty sheet cells, flip over as the recalculation wave reaches them and settle into
// "matched" (green) or "differs" (red ink, glowing, with a leader to the sheet cell that differs).
//
//   import { mountProofField, casesFromProof } from '/kit/proof-field.js';
//   const pf = mountProofField(el, { cases, state: 'done' });   // el: a <canvas> or any positioned element
//   pf.update({ state: 'running' }); pf.update({ state: 'done', cases }); pf.destroy();
//
// Decorative layer: aria-hidden, pointer-events none (hover is read from window, never captured),
// paused offscreen and on hidden tabs, a still frame under prefers-reduced-motion, 30 fps on phones.
// The real numbers always live in the DOM next to it (status line, proof mark); the field never carries them alone.

const DEFAULTS = {
  cases: 10000,        // number (illustrative idle field) or array of { ok: true|false|null, cell?, label? }
  state: 'idle',       // 'idle' (landing loop) | 'running' (proof in progress) | 'done' (settle to the real result)
  layout: 'field',     // 'field' (a block of cells) | 'ribbon' (a few rows across the width, for the footer)
  progress: null,      // 0..1 when the real progress is known while running; null = a calm repeating pass
  cell: null,          // px pitch: fill the whole area with cells of this pitch (cover). null = fit all cases
  maxCell: 18,         // largest pitch in fit mode
  rows: 5,             // ribbon rows
  quiet: null,         // { x, y, w, h } as fractions of the area: cells there are dimmed so text reads on top
  frame: false,        // draw the sheet around the cells: column letters, row numbers, sheet-cell lines; the cursor selects sheet cells and shows their address
  groupCols: 7,        // proof cells per sheet column (frame mode)
  groupRows: 2,        // proof cells per sheet row (frame mode)
  quietFloor: 0.12,    // how faint cells get in the middle of the reading pool
  intensity: 1,        // 0..1 strength of the sheet and matched cells (differing cells stay strong); ~0.5 behind a headline
  callouts: 3,         // how many differing cells get a leader with their cell address
  idleMissRate: 0.0012,// share of differing cells in the illustrative idle loop
  idleLabels: [],      // addresses for idle callouts, e.g. ['Quote!F14']; empty = glow without labels
  cursor: true,        // spreadsheet cell cursor that snaps to the cell under the pointer (fine pointers only)
  ripple: null,        // cells near the pointer flip again; default on for ribbon
  onCellHover: null,   // (info | null) => void; info = { index, case, ok, x, y, size } in px relative to the element
  onSettled: null,     // () => void when a 'done' settle finishes
  seed: 7,
};

const FLIP = 300;           // ms for one cell to flip over
const PASS = { field: 2600, ribbon: 2200, done: 1500, reset: 1500 };
const HOLD = 4400;          // idle: how long the settled field rests before the next version is re-proved

export function mountProofField(target, options = {}) {
  let o = { ...DEFAULTS, ...options };
  if (o.ripple == null) o.ripple = o.layout === 'ribbon';

  // ---------- canvas ----------
  let canvas, host;
  if (target instanceof HTMLCanvasElement) { canvas = target; host = target.parentElement || target; }
  else {
    host = target;
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    canvas = document.createElement('canvas');
    canvas.className = 'proof-field__canvas';
    Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block' });
    host.appendChild(canvas);
  }
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.pointerEvents = 'none';
  const ctx = canvas.getContext('2d', { alpha: true });

  const mqReduce = matchMedia('(prefers-reduced-motion: reduce)');
  const mqFine = matchMedia('(hover: hover) and (pointer: fine)');
  const mqPhone = matchMedia('(max-width: 767px), (pointer: coarse)');

  // ---------- state ----------
  let W = 0, H = 0, dpr = 1;
  let cols = 0, rows = 0, pitch = 0, size = 0, ox = 0, oy = 0, count = 0, hdrW = 0, hdrH = 0, gapPx = 1;
  const sel = { on: false, x: 0, y: 0, w: 0, h: 0, tx: 0, ty: 0, tw: 0, th: 0, gc: -1, gr: -1, label: '' };
  let ok, delay, tone, dim, kick, order;   // typed arrays per cell
  let colors = {};
  let clock = 0, last = 0, raf = 0, visible = true, inView = true, destroyed = false;
  let phase = 'idle-settle', phaseStart = 0; // idle-settle | idle-hold | idle-reset | idle-gap | running | settle | rest
  let fromState = 0;                         // what cells show before the current pass: 0 pending, 1 computed, 2 final
  let hover = -1, pointer = null;
  let callouts = [];
  let idleRound = 0;

  // ---------- helpers ----------
  const rng = (seed) => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const caseCount = () => Array.isArray(o.cases) ? o.cases.length : (o.cases | 0);

  function readColors() {
    const cs = getComputedStyle(host);
    const v = (n, f) => (cs.getPropertyValue(n) || '').trim() || f;
    colors = {
      pending: v('--pf-pending', '#DCE3D6'), check: v('--pf-check', '#8FD9B3'),
      ok: v('--pf-ok', '#2F8F66'), ok2: v('--pf-ok-2', '#3A9C71'), miss: v('--pf-miss', '#D9412B'),
      cursor: v('--pf-cursor', '#0E6B4E'), surface: v('--surface', '#FBFCF8'), missInk: v('--miss-ink', '#B3321C'),
      paper: v('--paper', '#F1F3EC'), font: v('--font-sans', 'sans-serif'),
      sunk: v('--surface-sunk', '#E4EADF'), rule: v('--rule', '#D3DBCE'), ink2: v('--ink-2', '#4A5A50'),
      brand: v('--brand', '#0E6B4E'), onBrand: v('--on-brand', '#F7FAF5'), brandTint: v('--brand-tint', '#D3EBDD'), brandInk: v('--brand-ink', '#0B5A42'),
    };
  }

  function layout() {
    const r = host.getBoundingClientRect();
    W = Math.max(1, Math.round(target === canvas ? canvas.clientWidth || r.width : r.width));
    H = Math.max(1, Math.round(target === canvas ? canvas.clientHeight || r.height : r.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);

    const n = Math.max(1, caseCount());
    if (o.layout === 'ribbon') {
      pitch = Math.max(4, H / o.rows); rows = Math.max(1, o.rows); cols = Math.max(1, Math.ceil(W / pitch));
    } else if (o.cell) {
      hdrW = o.frame ? (W < 768 ? 28 : 40) : 0; hdrH = o.frame ? (W < 768 ? 20 : 26) : 0;
      pitch = o.cell; cols = Math.max(1, Math.ceil((W - hdrW) / pitch)); rows = Math.max(1, Math.ceil((H - hdrH) / pitch));
    } else {
      pitch = Math.min(o.maxCell, Math.sqrt((W * H) / n));
      for (let i = 0; i < 40; i++) {
        cols = Math.max(1, Math.floor(W / pitch)); rows = Math.ceil(n / cols);
        if (rows * pitch <= H) break; pitch *= 0.98;
      }
    }
    count = (o.layout === 'ribbon' || o.cell) ? cols * rows : n;
    const gap = pitch >= 6 ? Math.max(1, Math.round(pitch * 0.2)) : pitch >= 3 ? 1 : 0.5;
    size = Math.max(0.6, pitch - gap);
    ox = Math.round((W - cols * pitch) / 2 + gap / 2); oy = Math.round((H - rows * pitch) / 2 + gap / 2);
    gapPx = gap;
    if (o.layout === 'ribbon' || o.cell) { ox = hdrW + gap / 2; oy = o.layout === 'ribbon' ? Math.round(H - rows * pitch + gap / 2) : hdrH + gap / 2; }
    buildCells();
  }

  function buildCells() {
    const R = rng(o.seed);
    ok = new Uint8Array(count); delay = new Float32Array(count); tone = new Uint8Array(count);
    dim = new Float32Array(count); kick = new Float32Array(count).fill(-1e9);
    const isArr = Array.isArray(o.cases);
    for (let i = 0; i < count; i++) {
      const c = i % cols, r = (i / cols) | 0;
      const jitter = R();
      delay[i] = o.layout === 'ribbon'
        ? (c / cols) * 0.9 + (r / rows) * 0.06 + jitter * 0.04
        : (c / Math.max(1, cols)) * 0.58 + (r / Math.max(1, rows)) * 0.34 + jitter * 0.08;
      tone[i] = R() < 0.32 ? 1 : 0;
      if (isArr) { const cs = o.cases[i]; ok[i] = !cs ? 3 : cs.ok === true ? 1 : cs.ok === false ? 0 : 2; }
      else ok[i] = 1;
      // reading pool
      let d = 1;
      if (o.quiet) {
        const q = o.quiet, cx = (q.x + q.w / 2) * W, cy = (q.y + q.h / 2) * H;
        const px = ox + c * pitch, py = oy + r * pitch;
        const e = Math.hypot((px - cx) / (q.w * W / 2), (py - cy) / (q.h * H / 2));
        const t = e < 0.7 ? 0 : e < 1.25 ? (e - 0.7) / 0.55 : 1;
        d = o.quietFloor + (t * t * (3 - 2 * t)) * (1 - o.quietFloor);
      }
      dim[i] = d;
    }
    if (!isArr) seedIdleMisses(idleRound);
    pickCallouts();
  }

  function seedIdleMisses(round) {
    const R = rng(o.seed * 31 + round * 7919);
    for (let i = 0; i < count; i++) if (ok[i] === 0) ok[i] = 1;
    const k = Math.max(1, Math.round(count * o.idleMissRate));
    for (let j = 0; j < k; j++) {
      // keep differing cells out of the reading pool and away from the edges so their leaders read
      for (let t = 0; t < 20; t++) {
        const i = (R() * count) | 0; const c = i % cols, r = (i / cols) | 0;
        if (dim[i] < 1 || c < 2 || r < 1 || c > cols - 3 || r > rows - 2) continue;
        ok[i] = 0; break;
      }
    }
    pickCallouts();
  }

  function quietE(px, py) {
    const q = o.quiet; if (!q) return 9;
    return Math.hypot((px - (q.x + q.w / 2) * W) / (q.w * W / 2), (py - (q.y + q.h / 2) * H) / (q.h * H / 2));
  }

  function pickCallouts() {
    callouts = [];
    if (o.layout === 'ribbon' || !o.callouts) return;
    const isArr = Array.isArray(o.cases);
    const labels = [];
    for (let i = 0; i < count; i++) {
      if (ok[i] !== 0) continue;
      const lab = isArr ? (o.cases[i] && (o.cases[i].cell || o.cases[i].label)) : o.idleLabels[labels.length];
      if (!lab) continue;
      labels.push({ i, lab });
    }
    // spread them: greedy farthest-first
    const pos = (i) => [ox + (i % cols) * pitch, oy + ((i / cols) | 0) * pitch];
    while (callouts.length < o.callouts && labels.length) {
      let best = 0, bestD = -1;
      bestD = 150; best = -1; // labels keep apart and stay out of the reading pool
      labels.forEach((L, k) => {
        if (dim[L.i] < 1) return;
        const [x, y] = pos(L.i);
        const lx = x + 22 + 50 < W - 8 ? x + 60 : x - 60, ly = y - 22 > 8 ? y - 22 : y + 22;
        if (o.quiet && quietE(lx, ly) < 1.2) return;
        const dmin = callouts.length ? Math.min(...callouts.map(c => Math.hypot(c.x - x, c.y - y))) : 1e9;
        if (dmin > bestD) { bestD = dmin; best = k; }
      });
      if (best < 0) break;
      const L = labels.splice(best, 1)[0]; const [x, y] = pos(L.i);
      callouts.push({ i: L.i, x, y, label: String(L.lab) });
    }
  }

  // ---------- drawing ----------
  // palette index per cell -> grouped draw calls (few fillStyle changes for 10,000 cells)
  const DIMS = [1, 0.8, 0.62, 0.46, 0.32, 0.2, 0.12];
  const dimLevel = (d) => { let b = 0, e = 9; DIMS.forEach((v, k) => { const x = Math.abs(v - d); if (x < e) { e = x; b = k; } }); return b; };
  const KINDS = ['pending', 'check', 'ok', 'ok2', 'miss', 'computed'];
  let buckets = null, bucketLen = null, bucketH = null;

  function ensureBuckets() {
    const nb = KINDS.length * DIMS.length;
    if (!buckets || buckets[0].length < count) {
      buckets = Array.from({ length: nb }, () => new Int32Array(count));
      bucketH = Array.from({ length: nb }, () => new Float32Array(count));
      bucketLen = new Int32Array(nb);
    }
    bucketLen.fill(0);
  }

  function finalKind(i) {
    const s = ok[i];
    return s === 1 ? (tone[i] ? 3 : 2) : s === 0 ? 4 : 0; // unsupported (2) and empty (3) stay as sheet cells
  }

  // what a cell shows at time `now` within the current pass
  function cellAt(i, now) {
    let fromK = fromState === 0 ? 0 : fromState === 1 ? 5 : finalKind(i);
    let toK;
    let dur = PASS.field, t0 = phaseStart;
    switch (phase) {
      case 'idle-settle': toK = finalKind(i); dur = o.layout === 'ribbon' ? PASS.ribbon : PASS.field; break;
      case 'idle-reset':  toK = 0; dur = PASS.reset; break;
      case 'running': {
        toK = 5;
        if (o.progress != null) { return o.progress >= delay[i] ? [5, 1] : [fromK, 1]; }
        dur = PASS.field;
        break;
      }
      case 'settle': toK = finalKind(i); dur = PASS.done; break;
      default: return [fromState === 0 ? 0 : fromState === 1 ? 5 : finalKind(i), 1];
    }
    const local = (now - t0 - delay[i] * dur) / FLIP;
    let k, h;
    if (local <= 0) { k = fromK; h = 1; }
    else if (local >= 1) { k = toK; h = 1; }
    else {
      h = Math.abs(Math.cos(Math.PI * local));
      k = local < 0.5 ? fromK : (local < 0.78 && toK !== 0 ? 1 : toK);
    }
    // hover ripple (footer, or any field with ripple on)
    if (o.ripple) {
      const rl = (now - kick[i]) / FLIP;
      if (rl > 0 && rl < 1) { h = Math.abs(Math.cos(Math.PI * rl)); if (rl > 0.5 && rl < 0.8) k = 1; }
    }
    return [k, h];
  }

  function draw(now) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (o.frame) drawSheetLines();
    ensureBuckets();
    const nk = KINDS.length;
    for (let i = 0; i < count; i++) {
      const [k, h] = cellAt(i, now);
      const b = dimLevel(dim[i]) * nk + k;
      const n = bucketLen[b]++;
      buckets[b][n] = i; bucketH[b][n] = h;
    }
    // glow under differing cells that have settled
    const glowR = Math.max(5, size * 1.8);
    for (let L = 0; L < DIMS.length; L++) {
      const b = L * nk + 4; const len = bucketLen[b]; if (!len) continue;
      ctx.globalAlpha = 0.22 * Math.max(DIMS[L], 0.5);
      ctx.fillStyle = colors.miss;
      for (let n = 0; n < len; n++) {
        if (bucketH[b][n] < 0.999) continue;
        const i = buckets[b][n]; const x = ox + (i % cols) * pitch, y = oy + ((i / cols) | 0) * pitch;
        ctx.fillRect(x - glowR + size / 2, y - glowR + size / 2, glowR * 2, glowR * 2);
      }
    }
    const rad = size >= 7 ? Math.min(3, size * 0.18) : 0;
    for (let L = 0; L < DIMS.length; L++) {
      for (let k = 0; k < nk; k++) {
        const b = L * nk + k; const len = bucketLen[b]; if (!len) continue;
        const kind = KINDS[k];
        ctx.globalAlpha = kind === 'miss' ? Math.max(0.85, DIMS[L]) : DIMS[L] * o.intensity * (kind === 'computed' ? 0.55 : 1);
        ctx.fillStyle = kind === 'computed' ? colors.check : colors[kind];
        if (rad) ctx.beginPath();
        for (let n = 0; n < len; n++) {
          const i = buckets[b][n], h = bucketH[b][n];
          const x = ox + (i % cols) * pitch, y = oy + ((i / cols) | 0) * pitch;
          const hh = size * h;
          if (kind === 'miss' && size < 6 && h > 0.98) ctx.fillRect(x - 1, y - 1, size + 2, size + 2);
          else if (rad && h > 0.98) ctx.roundRect(x, y, size, size, rad);
          else ctx.fillRect(x, y + (size - hh) / 2, size, hh);
        }
        if (rad) ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    if (o.frame) { drawSelection(); drawHeaders(); }
    drawCallouts(now);
    if (!o.frame) drawCursor();
  }

  // ---------- the sheet around the cells (frame mode) ----------
  const colName = (n) => { let s = ''; n++; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = ((n - m) / 26) | 0; } return s; };
  function drawSheetLines() {
    ctx.strokeStyle = colors.rule; ctx.lineWidth = 1; ctx.globalAlpha = 0.9;
    ctx.beginPath();
    const gw = o.groupCols * pitch, gh = o.groupRows * pitch;
    for (let x = ox - gapPx / 2; x < W; x += gw) { const X = Math.round(x) + 0.5; ctx.moveTo(X, hdrH); ctx.lineTo(X, H); }
    for (let y = oy - gapPx / 2; y < H; y += gh) { const Y = Math.round(y) + 0.5; ctx.moveTo(hdrW, Y); ctx.lineTo(W, Y); }
    ctx.stroke(); ctx.globalAlpha = 1;
  }
  function drawHeaders() {
    const gw = o.groupCols * pitch, gh = o.groupRows * pitch;
    ctx.fillStyle = colors.sunk; ctx.fillRect(0, 0, W, hdrH); ctx.fillRect(0, 0, hdrW, H);
    ctx.font = `600 ${W < 768 ? 10 : 11}px ${colors.font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.strokeStyle = colors.rule; ctx.lineWidth = 1; ctx.beginPath();
    for (let g = 0, x = ox - gapPx / 2; x < W; g++, x += gw) {
      const on = sel.on && g === sel.gc;
      if (on) { ctx.fillStyle = colors.brandTint; ctx.fillRect(x, 0, gw, hdrH); ctx.fillStyle = colors.brand; ctx.fillRect(x, hdrH - 2, gw, 2); }
      ctx.fillStyle = on ? colors.brandInk : colors.ink2; ctx.fillText(colName(g), x + gw / 2, hdrH / 2 + 0.5);
      const X = Math.round(x) + 0.5; ctx.moveTo(X, 0); ctx.lineTo(X, hdrH);
    }
    for (let g = 0, y = oy - gapPx / 2; y < H; g++, y += gh) {
      const on = sel.on && g === sel.gr;
      if (on) { ctx.fillStyle = colors.brandTint; ctx.fillRect(0, y, hdrW, gh); ctx.fillStyle = colors.brand; ctx.fillRect(hdrW - 2, y, 2, gh); }
      ctx.fillStyle = on ? colors.brandInk : colors.ink2; ctx.fillText(String(g + 1), hdrW / 2, y + gh / 2 + 0.5);
      const Y = Math.round(y) + 0.5; ctx.moveTo(0, Y); ctx.lineTo(hdrW, Y);
    }
    ctx.stroke();
    ctx.fillStyle = colors.sunk; ctx.fillRect(0, 0, hdrW, hdrH);
    ctx.strokeStyle = colors.rule; ctx.strokeRect(0.5, 0.5, hdrW - 1, hdrH - 1);
    ctx.textAlign = 'start';
  }
  function drawSelection() {
    if (!sel.on && sel.w < 1) return;
    const k = mqReduce.matches ? 1 : 0.32;
    sel.x += (sel.tx - sel.x) * k; sel.y += (sel.ty - sel.y) * k; sel.w += (sel.tw - sel.w) * k; sel.h += (sel.th - sel.h) * k;
    const { x, y, w, h } = sel;
    ctx.globalAlpha = 0.55; ctx.fillStyle = colors.brandTint; ctx.fillRect(x, y, w, h); ctx.globalAlpha = 1;
    ctx.strokeStyle = colors.brand; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, h);
    const hs = 7;
    ctx.fillStyle = colors.paper; ctx.fillRect(x + w - hs / 2 - 1.5, y + h - hs / 2 - 1.5, hs + 3, hs + 3);
    ctx.fillStyle = colors.brand; ctx.fillRect(x + w - hs / 2, y + h - hs / 2, hs, hs);
    // the address tag travels with the frame
    ctx.font = `650 11px ${colors.font}`; ctx.textBaseline = 'middle';
    const tw = ctx.measureText(sel.label).width + 12, th = 18;
    const ty = y - th - 3 < hdrH ? y + h + 4 : y - th - 3;
    ctx.fillStyle = colors.brand; ctx.beginPath(); ctx.roundRect(x - 1, ty, tw, th, 4); ctx.fill();
    ctx.fillStyle = colors.onBrand; ctx.fillText(sel.label, x + 5, ty + th / 2 + 0.5);
  }
  const selMoving = () => Math.abs(sel.tx - sel.x) + Math.abs(sel.ty - sel.y) + Math.abs(sel.tw - sel.w) > 0.6;

  function drawCallouts(now) {
    if (!callouts.length || phase === 'idle-reset' || phase === 'running') return;
    const dur = phase === 'idle-settle' ? PASS.field : PASS.done;
    ctx.font = `600 12px ${colors.font}`;
    ctx.textBaseline = 'middle';
    for (const c of callouts) {
      let a = 1;
      if (phase === 'idle-settle' || phase === 'settle') a = Math.min(1, Math.max(0, (now - phaseStart - delay[c.i] * dur - FLIP) / 400));
      if (a <= 0) continue;
      const cx = c.x + size / 2, cy = c.y + size / 2;
      const tw = ctx.measureText(c.label).width + 14, th = 22;
      const right = cx + 26 + tw < W - 8;
      const up = cy - 30 > 8;
      const ex = right ? cx + 22 : cx - 22, ey = up ? cy - 22 : cy + 22;
      ctx.globalAlpha = a;
      ctx.strokeStyle = colors.miss; ctx.lineWidth = 1.25;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(ex, ey); ctx.lineTo(ex + (right ? 6 : -6), ey); ctx.stroke();
      const bx = right ? ex + 6 : ex - 6 - tw, by = ey - th / 2;
      ctx.fillStyle = colors.surface;
      ctx.beginPath(); ctx.roundRect(bx, by, tw, th, 3); ctx.fill();
      ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = colors.missInk; ctx.fillText(c.label, bx + 7, ey + 0.5);
      // ring around the cell itself
      ctx.lineWidth = 1.5; ctx.strokeRect(c.x - 2, c.y - 2, size + 4, size + 4);
    }
    ctx.globalAlpha = 1;
  }

  function drawCursor() {
    if (hover < 0 || !o.cursor) return;
    const x = ox + (hover % cols) * pitch, y = oy + ((hover / cols) | 0) * pitch;
    const pad = Math.max(1.5, size * 0.18);
    ctx.strokeStyle = colors.cursor; ctx.lineWidth = 2;
    ctx.strokeRect(x - pad, y - pad, size + pad * 2, size + pad * 2);
    const hs = Math.max(3, Math.min(6, size * 0.4));
    ctx.fillStyle = colors.paper; ctx.fillRect(x + size + pad - hs / 2 - 1, y + size + pad - hs / 2 - 1, hs + 2, hs + 2);
    ctx.fillStyle = colors.cursor; ctx.fillRect(x + size + pad - hs / 2, y + size + pad - hs / 2, hs, hs);
  }

  // ---------- timeline ----------
  function passLength() {
    const d = phase === 'idle-reset' ? PASS.reset : phase === 'settle' ? PASS.done : o.layout === 'ribbon' ? PASS.ribbon : PASS.field;
    return d + FLIP + 20;
  }

  function advance(now) {
    const t = now - phaseStart;
    switch (phase) {
      case 'idle-settle': if (t > passLength() + 500) { fromState = 2; set('idle-hold', now); } break;
      case 'idle-hold':   if (t > HOLD) { set('idle-reset', now); } break;
      case 'idle-reset':  if (t > passLength()) { fromState = 0; idleRound++; if (!Array.isArray(o.cases)) seedIdleMisses(idleRound); set('idle-gap', now); } break;
      case 'idle-gap':    if (t > 500) set('idle-settle', now); break;
      case 'running':     if (o.progress == null && t > passLength() + 300) { fromState = fromState === 1 ? 0 : 1; set('running', now); } break;
      case 'settle':      if (t > passLength() + 500) { fromState = 2; set('rest', now); o.onSettled && o.onSettled(); } break;
    }
  }
  function set(p, now) { phase = p; phaseStart = now; }
  let lastKick = -1e9, dirty = true;
  const animating = () => (phase !== 'rest' && phase !== 'idle-hold') || (o.ripple && clock - lastKick < FLIP * 2) || (o.frame && selMoving());

  function frame(ts) {
    raf = 0;
    if (destroyed) return;
    const dt = last ? Math.min(100, ts - last) : 16; last = ts;
    const minDt = mqPhone.matches ? 1000 / 30 : 1000 / 60;
    if (dt < minDt - 2 && animating()) { last -= dt; schedule(); return; }
    clock += dt;
    advance(clock);
    if (animating() || dirty) { draw(clock); dirty = false; }
    if (animating() || phase === 'idle-hold') schedule();
  }
  function schedule() { if (!raf && visible && inView && !mqReduce.matches && !destroyed) raf = requestAnimationFrame(frame); }
  function kickNow() { dirty = true; last = 0; schedule(); }

  function staticFrame() {
    // reduced motion: the end state of whatever is happening, no travel
    if (o.state === 'running') { fromState = 1; phase = 'rest'; }
    else { fromState = 2; phase = 'rest'; }
    draw(clock);
  }

  function applyState(prev) {
    const st = o.state;
    if (mqReduce.matches) { staticFrame(); if (st === 'done' && prev !== 'done') o.onSettled && o.onSettled(); return; }
    if (st === 'idle') { fromState = 0; set('idle-settle', clock); }
    else if (st === 'running') { if (prev !== 'running') { fromState = 0; set('running', clock); } }
    else if (st === 'done') { fromState = prev === 'running' ? 1 : prev === 'done' ? 2 : 0; set('settle', clock); }
    kickNow();
  }

  // ---------- pointer (read from window; the canvas never takes the pointer) ----------
  function onMove(e) {
    if (!mqFine.matches) return;
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    let idx = -1;
    if (x >= 0 && y >= 0 && x <= r.width && y <= r.height) {
      const c = Math.floor((x - ox) / pitch), rr = Math.floor((y - oy) / pitch);
      if (c >= 0 && c < cols && rr >= 0 && rr < rows) { const i = rr * cols + c; if (i < count) idx = i; }
      if (o.frame && o.cursor) {
        const gc = Math.floor(c / o.groupCols), gr = Math.floor(rr / o.groupRows);
        if (idx >= 0 && (gc !== sel.gc || gr !== sel.gr || !sel.on)) {
          const gw = o.groupCols * pitch, gh = o.groupRows * pitch;
          sel.tx = ox - gapPx / 2 + gc * gw; sel.ty = oy - gapPx / 2 + gr * gh; sel.tw = gw; sel.th = gh;
          if (!sel.on && sel.w < 1) { sel.x = sel.tx; sel.y = sel.ty; sel.w = sel.tw; sel.h = sel.th; }
          sel.on = true; sel.gc = gc; sel.gr = gr; sel.label = colName(gc) + (gr + 1); kickNow();
        } else if (idx < 0 && sel.on) { sel.on = false; sel.w = 0; sel.tw = 0; sel.gc = sel.gr = -1; kickNow(); }
      }
      if (o.ripple && idx >= 0) {
        const R = 2.2;
        for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
          const cc = c + dc, r2 = rr + dr; if (cc < 0 || r2 < 0 || cc >= cols || r2 >= rows) continue;
          const j = r2 * cols + cc; if (j >= count) continue;
          const d = Math.hypot(dc, dr); if (d > R) continue;
          if (clock - kick[j] > FLIP * 1.5) kick[j] = clock + d * 40;
        }
        lastKick = clock + 100;
      }
    }
    if (o.frame && idx < 0 && sel.on) { sel.on = false; sel.w = sel.tw = 0; sel.gc = sel.gr = -1; kickNow(); }
    if (idx !== hover) {
      hover = o.cursor ? idx : -1;
      if (o.onCellHover) {
        if (idx < 0) o.onCellHover(null);
        else o.onCellHover({ index: idx, case: Array.isArray(o.cases) ? o.cases[idx] : null, ok: ok[idx] === 1 ? true : ok[idx] === 0 ? false : null,
          x: ox + (idx % cols) * pitch + size / 2, y: oy + ((idx / cols) | 0) * pitch, size });
      }
      if (mqReduce.matches) draw(clock); else kickNow();
    } else if (o.ripple && idx >= 0) kickNow();
  }
  function onLeave() { if (sel.on) { sel.on = false; sel.w = sel.tw = 0; sel.gc = sel.gr = -1; kickNow(); } if (hover !== -1) { hover = -1; o.onCellHover && o.onCellHover(null); mqReduce.matches ? draw(clock) : kickNow(); } }

  // ---------- lifecycle ----------
  const ro = new ResizeObserver(() => { layout(); mqReduce.matches ? staticFrame() : (draw(clock), kickNow()); });
  ro.observe(host);
  const io = new IntersectionObserver((es) => { inView = es[es.length - 1].isIntersecting; if (inView) kickNow(); }, { rootMargin: '80px' });
  io.observe(canvas);
  const onVis = () => { visible = !document.hidden; if (visible) kickNow(); };
  document.addEventListener('visibilitychange', onVis);
  const onTheme = () => { readColors(); draw(clock); };
  document.addEventListener('themechange', onTheme);
  const mo = new MutationObserver(onTheme);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const mqDark = matchMedia('(prefers-color-scheme: dark)');
  mqDark.addEventListener('change', onTheme);
  const onReduce = () => (mqReduce.matches ? staticFrame() : applyState(o.state));
  mqReduce.addEventListener('change', onReduce);
  window.addEventListener('pointermove', onMove, { passive: true });
  document.documentElement.addEventListener('mouseleave', onLeave);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (!destroyed) { readColors(); draw(clock); } });

  readColors();
  layout();
  if (mqReduce.matches) staticFrame(); else { applyState(null); }

  return {
    /** Change any option; passing state moves the field to it from where it is now. */
    update(next = {}) {
      const prev = o.state;
      const relayout = 'cases' in next && caseCount() !== (Array.isArray(next.cases) ? next.cases.length : next.cases | 0)
        || 'layout' in next || 'cell' in next || 'quiet' in next || 'rows' in next;
      o = { ...o, ...next };
      if (relayout) layout();
      else if ('cases' in next) buildCells();
      if ('callouts' in next || 'idleLabels' in next) pickCallouts();
      if ('state' in next && (next.state !== prev || next.state === 'done')) applyState(prev);
      else if (mqReduce.matches) staticFrame(); else kickNow();
    },
    /** Current grid geometry, for placing DOM labels next to cells. */
    geometry() { return { cols, rows, pitch, size, ox, oy, count }; },
    destroy() {
      destroyed = true; if (raf) cancelAnimationFrame(raf);
      ro.disconnect(); io.disconnect(); mo.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      document.removeEventListener('themechange', onTheme);
      mqDark.removeEventListener('change', onTheme);
      mqReduce.removeEventListener('change', onReduce);
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('mouseleave', onLeave);
      if (canvas.parentElement === host && target !== canvas) canvas.remove();
    },
  };
}

/**
 * Turn a ProofResult into one case per input for the field.
 * proof = { total, matched, mismatched, unsupported, cases: [{ index?, inputs, expected, actual, cell? }] }
 * Differing cases with an `index` sit at that position; the rest are spread evenly (seeded), so the
 * count of red cells always equals proof.mismatched. `cellOf(c)` returns the sheet address to label.
 */
export function casesFromProof(proof, { cellOf } = {}) {
  const total = Math.max(0, proof?.total | 0);
  const out = new Array(total);
  for (let i = 0; i < total; i++) out[i] = { ok: true };
  const unsupported = Math.min(total, proof?.unsupported | 0);
  for (let i = 0; i < unsupported; i++) out[total - 1 - i] = { ok: null };
  const listed = Array.isArray(proof?.cases) ? proof.cases : [];
  const miss = Math.min(total - unsupported, proof?.mismatched | 0);
  let seed = 1234567;
  const R = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const taken = new Set();
  for (let k = 0; k < miss; k++) {
    const c = listed[k];
    let idx = c && Number.isInteger(c.index) && c.index < total ? c.index : -1;
    for (let t = 0; idx < 0 || taken.has(idx) || out[idx].ok === null; t++) { idx = Math.floor(R() * (total - unsupported)); if (t > 50) break; }
    taken.add(idx);
    out[idx] = { ok: false, cell: c ? (cellOf ? cellOf(c) : c.cell) : undefined, data: c };
  }
  return out;
}
