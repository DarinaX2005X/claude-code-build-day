// Tieout demo film. One canvas, one pure renderAt(t). Idea: every frame is a cell.
// Passages: hook (sheet world) -> live (real product footage, staged) -> recap (the mark) -> breadth -> end.
(function () {
  const { seg, clamp, lerp, expoOut, expoIn, inOut, cubicOut, hash, spring } = E;
  const C = E.C;
  const AMBER = C.amber, GREEN = C.green, RED = C.miss;
  const W = 1920, H = 1080;
  const stage = document.getElementById('stage');
  const cv = E.el('canvas', 'full', stage); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  const EV = (id, t, kind, x = 0.5, extra) => E.ev(id, t, kind, x, extra);
  // Pacing: the picture is authored on film time tau; the output plays it through this remap.
  // The hook's dense middle is slowed so a newcomer can read it, long still holds are shortened,
  // and the recorded form typing stays at real speed (slope 1).
  const WARP_SEG = [[0, 3.0, 0.9], [3.0, 6.0, 1.15], [6.0, 9.6, 1.4], [9.6, 13.5, 1], [13.5, 52.4, 0.92], [52.4, 56.0, 1],
    [56.0, 66.0, 0.92], [66.0, 72.6, 1], [72.6, 76.0, 0.65], [76.0, 79.4, 1], [79.4, 82.1, 0.75], [82.1, 84.2, 1], [84.2, 86.9, 0.75], [86.9, 96, 1]];
  const KNOTS = []; { let T = 0; for (const [a, b, k] of WARP_SEG) { KNOTS.push([a, T, k]); T += (b - a) * k; } KNOTS.push([96, T, 1]); }
  E.toT = tau => { for (let i = KNOTS.length - 2; i >= 0; i--) if (tau >= KNOTS[i][0]) return KNOTS[i][1] + (Math.min(tau, KNOTS[i + 1][0]) - KNOTS[i][0]) * KNOTS[i][2]; return 0; };
  E.toTau = T => { for (let i = KNOTS.length - 2; i >= 0; i--) if (T >= KNOTS[i][1]) return Math.min(KNOTS[i + 1][0], KNOTS[i][0] + (T - KNOTS[i][1]) / KNOTS[i][2]); return 0; };
  E.DURATION = Math.round(KNOTS[KNOTS.length - 1][1] * 60) / 60;

  // ---------------- type helpers (all measured with the real font) ----------------
  const STRETCH = { 75: 'condensed', 87: 'semi-condensed', 100: 'normal' };
  function font(o) {
    ctx.font = `${o.wght || 600} ${o.size || 60}px ${o.mono ? 'JBM' : 'IS'}`;
    ctx.fontStretch = o.mono ? 'normal' : STRETCH[o.wdth || 100] || 'normal';
  }
  function meas(s, o) { font(o); const m = ctx.measureText(s); return { w: m.width, l: m.actualBoundingBoxLeft, r: m.actualBoundingBoxRight, a: m.actualBoundingBoxAscent, d: m.actualBoundingBoxDescent }; }
  function txt(s, x, y, o = {}) {
    ctx.save(); font(o);
    ctx.fillStyle = o.color || C.paper; ctx.globalAlpha *= o.a == null ? 1 : o.a;
    ctx.textAlign = o.align || 'left'; ctx.textBaseline = 'alphabetic';
    if (o.blur > 0.3) ctx.filter = `blur(${o.blur.toFixed(1)}px)`;
    ctx.fillText(s, x, y); ctx.restore();
  }
  // tabular digits: every digit in a slot as wide as '0'
  function num(s, x, y, o = {}) {
    const dw = meas('0', o).w; let cx = x;
    if (o.align === 'right') { let w = 0; for (const ch of s) w += /\d/.test(ch) ? dw : meas(ch, o).w; cx = x - w; }
    for (const ch of s) { const w = /\d/.test(ch) ? dw : meas(ch, o).w; txt(ch, cx + w / 2, y, { ...o, align: 'center' }); cx += w; }
    return cx - x;
  }
  function rrect(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
  // plate sized from the measured ink of its text, equal padding on all sides
  function plateSize(s, o) {
    const m = meas(s, o), cap = meas('H', o).a, p = o.pad != null ? o.pad : Math.round(o.size * 0.34);
    const a = Math.max(cap, m.a), d = Math.max(0, m.d);
    return { w: m.l + m.r + 2 * p, h: a + d + 2 * p, p, a, l: m.l };
  }
  function plate(s, x, y, o) {
    const z = plateSize(s, o);
    ctx.save(); ctx.globalAlpha *= o.a == null ? 1 : o.a;
    ctx.fillStyle = o.bg; rrect(x, y, z.w, z.h, o.r || 6); ctx.fill();
    ctx.restore();
    txt(s, x + z.p + z.l, y + z.p + z.a, { ...o, color: o.ink });
    return z;
  }
  function wrap(s, maxW, o) {
    const words = s.split(' '), lines = []; let cur = '';
    for (const w of words) { const t = cur ? cur + ' ' + w : w; if (meas(t, o).w > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
    if (cur) lines.push(cur); return lines;
  }
  // a line that rises from behind its baseline and leaves upward; t0 in, t1 out
  function line(s, x, y, o, t, t0, t1 = 1e9, draw) {
    if (t < t0 || t > t1 + 0.3) return 0;
    const pin = seg(t, t0, t0 + 0.42), e = expoOut(pin);
    const pout = expoIn(seg(t, t1, t1 + 0.26));
    const size = o.size;
    ctx.save();
    ctx.beginPath(); ctx.rect(x - 40 - (o.align === 'center' ? 1200 : 0), y - size * 1.12, (o.align === 'center' ? 2400 : 3000), size * 1.42); ctx.clip();
    const dy = (1 - e) * size * 0.95 - pout * size * 1.2;
    const blur = (1 - e) * 6 + pout * 8;
    if (draw) draw(x, y + dy, blur); else txt(s, x, y + dy, { ...o, blur });
    ctx.restore();
    return pin;
  }
  // a plate that rises inside its own box and leaves upward
  function plateIn(s, x, y, o, t, t0, t1) {
    if (t < t0 || t > t1 + 0.3) return;
    const z = plateSize(s, o), e = expoOut(seg(t, t0, t0 + 0.4)), out = expoIn(seg(t, t1, t1 + 0.26));
    ctx.save(); ctx.beginPath(); ctx.rect(x - 4, y - 4, z.w + 8, z.h + 8); ctx.clip();
    plate(s, x, y + (1 - e) * (z.h + 6) - out * (z.h + 8), o);
    ctx.restore();
  }
  // a tagged caption: [Claude|Code] plate + text, one at a time, bottom band of the live passage
  function caption(c, t) {
    if (t < c.t0 || t > c.t1 + 0.3) return;
    const o = { size: 46, wght: 560, wdth: 100 };
    const y = 1012;
    let x = 160;
    if (c.who) {
      const po = { size: 34, wght: 700, wdth: 100, bg: c.who === 'Claude' ? AMBER : GREEN, ink: '#0A1510', pad: 11 };
      const z = plateSize(c.who, po);
      const py = y - meas('H', o).a / 2 - z.h / 2 - 1;
      line(c.who, x, y, o, t, c.t0, c.t1, (lx, ly, blur) => { ctx.save(); if (blur > 0.3) ctx.filter = `blur(${blur.toFixed(1)}px)`; plate(c.who, lx, py + (ly - y), po); ctx.restore(); });
      x += z.w + 18;
    }
    line(c.text, x, y, o, t, c.t0 + (c.who ? 0.08 : 0), c.t1);
  }

  // ---------------- props ----------------
  function bgField(c1, c2, lx, ly, rad = 1400) {
    const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, rad);
    g.addColorStop(0, c1); g.addColorStop(1, c2);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  function actor(r, o = {}) {
    if (!r) return;
    const col = o.color || GREEN, lw = o.lw || 5, sq = o.squash || 0;
    let { x, y, w, h } = r;
    const cx = x + w / 2, cy = y + h / 2; w *= 1 + sq; h *= 1 - sq * 0.6; x = cx - w / 2; y = cy - h / 2;
    ctx.save(); ctx.globalAlpha *= o.a == null ? 1 : o.a;
    if (o.tint) { ctx.fillStyle = o.tint; ctx.fillRect(x, y, w, h); }
    ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 18;
    ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.strokeRect(x - lw / 2, y - lw / 2, w + lw, h + lw);
    ctx.shadowBlur = 0;
    const hs = lw * 2.6 + 3;
    ctx.fillStyle = C.bg; ctx.fillRect(x + w - hs / 2 - 3, y + h - hs / 2 - 3, hs + 6, hs + 6);
    ctx.fillStyle = col; ctx.fillRect(x + w - hs / 2, y + h - hs / 2, hs, hs);
    ctx.restore();
  }
  const lerpRect = (a, b, p) => ({ x: lerp(a.x, b.x, p), y: lerp(a.y, b.y, p), w: lerp(a.w, b.w, p), h: lerp(a.h, b.h, p) });
  const grow = (r, g) => ({ x: r.x - g, y: r.y - g, w: r.w + 2 * g, h: r.h + 2 * g });
  // mark geometry in logo units -> screen
  function markRects(ox, oy, k) {
    return { cells: E.MARK.cells.map(([x, y, w, h]) => ({ x: ox + x * k, y: oy + (y + 510) * k, w: w * k, h: h * k })), bar: { x: ox, y: oy + 340 * k, w: 510 * k, h: 170 * k }, r: 26 * k };
  }
  function fillR(r, color, rad = 0, a = 1) { ctx.save(); ctx.globalAlpha *= a; ctx.fillStyle = color; rrect(r.x, r.y, r.w, r.h, rad); ctx.fill(); ctx.restore(); }
  const WORD = new Path2D(window.TIEOUT_WORD_D);

  // ---------------- sheet world data (real Southpoint v1 values) ----------------
  const CW = E.CW, RH = E.RH;
  const cellsAll = {};
  const vMW = r => (r <= 24 ? 490 : 505);
  for (let r = 8; r <= 31; r++) {
    cellsAll['G' + r] = { col: 6, row: r, text: String(vMW(r)) };
    cellsAll['H' + r] = { col: 7, row: r, text: '7' };
    cellsAll['I' + r] = { col: 8, row: r, text: E.fmt(vMW(r) * 7) };
  }
  cellsAll.G33 = { col: 6, row: 33, text: '11,865', wght: 650 };
  cellsAll.I34 = { col: 8, row: 34, text: '79,625', wght: 700 };
  const cellRect = (col, row) => ({ x: col * CW, y: (row - 1) * RH, w: CW, h: RH });
  const scr = (cam, r) => E.rectToScreen(cam, r);
  const VIEW_S = { x: 560, y: 1312, s: 0.5 }; // whole column I, rows 7-35
  const VIEW_E = { x: 1277, y: 2129, s: 1.3 }; // close on I34

  function hookCam(t) {
    const k = [
      [0, { x: 960, y: 540, s: 1 }],
      [3.0, { x: 960, y: 540, s: 1 }],
      [3.75, { x: 1340, y: 640, s: 1.5 }, expoOut],
      [3.95, { x: 1340, y: 640, s: 1.5 }],
      [4.65, { x: 1340, y: 1997, s: 1.5 }, inOut],
      [5.35, VIEW_S, inOut],
    ];
    if (t <= k[0][0]) return k[0][1];
    for (let i = 1; i < k.length; i++) if (t < k[i][0]) {
      const [t0, a] = k[i - 1], [t1, b, e] = k[i]; const p = (e || inOut)((t - t0) / (t1 - t0));
      // zoom moves interpolate scale geometrically so the dive feels even
      const s = a.s * Math.pow(b.s / a.s, p);
      return { x: lerp(a.x, b.x, p), y: lerp(a.y, b.y, p), s };
    }
    return k[k.length - 1][1];
  }

  // push through I34 at the end of the hook
  function camFull(t) {
    if (t < 10.25) return hookCam(t);
    if (t < 12.6) { const p = inOut(seg(t, 10.25, 10.95)); return { x: lerp(VIEW_S.x, VIEW_E.x, p), y: lerp(VIEW_S.y, VIEW_E.y, p), s: VIEW_S.s * Math.pow(VIEW_E.s / VIEW_S.s, p) }; }
    const p = expoIn(seg(t, 12.6, 13.5)); const i34c = { x: 8 * CW + CW / 2, y: 33 * RH + RH / 2 };
    return { x: lerp(VIEW_E.x, i34c.x, p), y: lerp(VIEW_E.y, i34c.y, p), s: VIEW_E.s * Math.pow(7, p) };
  }
  // ---------------- HOOK 0 - 13.6 ----------------
  const L1 = { size: 150, wght: 450, wdth: 87, color: C.ink2 };
  const L2 = { size: 228, wght: 700, wdth: 75 };
  const L3 = { size: 228, wght: 700, wdth: 75 };
  function hook(t) {
    // field: deep ledger green with a lit area where the action is
    const lx = t < 3 ? 700 : 1300;
    bgField('#123326', '#07100C', lx, 380, 1500);
    const cam = camFull(t);

    // which sheet cells are visible
    const cells = {};
    const valuesIn = seg(t, 3.1, 4.4), valuesOut = seg(t, 6.0, 6.5), valuesBack = seg(t, 9.8, 10.3);
    for (const key in cellsAll) {
      const c = cellsAll[key];
      const appear = clamp((valuesIn * 1.6) - (c.row - 8) * 0.025 - (c.col - 6) * 0.08);
      let o = appear * (1 - valuesOut) + valuesBack * (t >= 9.8 ? 1 : 0);
      if (t >= 9.8) o = valuesBack;
      if (c.col === 8 && c.row >= 9 && c.row <= 33 && t >= 6.0 && t < 9.8) o = 0; // these cells flew into the mark
      cells[key] = { ...c, o: clamp(o), size: 30, color: C.paper };
    }
    // I8: the left-out row turns red ink once noticed
    const missOn = seg(t, 10.5, 10.8);
    if (t > 4.9) cells.I8.color = t >= 10.5 ? RED : '#F1B3A6';
    cells.I34.color = t >= 10.2 ? RED : C.paper;
    const gridA = t < 6 ? 1 : t < 9.8 ? lerp(1, 0.25, seg(t, 6, 6.6)) : lerp(0.25, 1, seg(t, 9.8, 10.3));
    const active = t > 4.3 ? { col: 8, row: 34 } : t > 3.6 ? { col: 8, row: 8 } : null;
    if (t < 7.4 || t >= 9.6) E.drawSheet(ctx, cam, { cells, alpha: gridA, active, headers: t < 12.6 ? 1 : 1 - seg(t, 12.6, 13.2) });

    // opening sentence in world space (moves with the camera when it dives)
    if (t < 4.5) {
      const S = (x, y) => E.toScreen(cam, x, y);
      const sc = cam.s;
      const words = [
        ['Your prices live in', 150, 300, L1, 0.15],
        ['a', 150, 540, L2, 0.55],
        ['spreadsheet', 150 + meas('a ', L2).w, 540, { ...L2, color: C.paper }, 0.72],
        ['nobody', 150, 790, L3, 1.25],
        ['checks it', 150 + meas('nobody ', L3).w, 790, { ...L3, color: '#F1B3A6' }, 1.5],
      ];
      for (const [s, wx, wy, o, t0] of words) {
        const p = S(wx, wy);
        ctx.save(); ctx.translate(p.x, p.y); ctx.scale(sc, sc);
        line(s, 0, 0, o, t, t0, 2.95 + t0 * 0.04);
        ctx.restore();
      }
      // the actor grabs "spreadsheet": starts as one cell, stretches over the word
      const sw = meas('spreadsheet', L2), sx = 150 + meas('a ', L2).w;
      const wordR = { x: sx - 18, y: 540 - sw.a - 22, w: sw.r + sw.l + 36, h: sw.a + sw.d + 44 };
      const cellR = { x: sx - 18, y: 540 - sw.a - 22, w: CW, h: wordR.h };
      if (t > 1.85) {
        const p = expoOut(seg(t, 1.95, 2.35));
        const r = lerpRect(cellR, wordR, p);
        const a = 1 - seg(t, 3.0, 3.3);
        actor(scr(cam, r), { a: Math.min(seg(t, 1.85, 1.95), a), lw: 6 * sc, tint: 'rgba(95,211,156,0.10)', squash: 0.04 * Math.sin(seg(t, 2.35, 2.6) * Math.PI) });
      }
    }
    // the track, top left, sized from its text
    if (t >= 0.3 && t < 12.6) {
      const a = Math.min(seg(t, 0.3, 0.6), 1 - seg(t, 12.3, 12.6));
      ctx.save(); ctx.globalAlpha = a;
      const yy = 64 + (1 - expoOut(seg(t, 0.3, 0.7))) * -30;
      plate('Everyday track', 96, yy, { size: 30, wght: 650, bg: GREEN, ink: '#06150E', pad: 12 });
      ctx.restore();
    }

    // B: ants over I9:I33 while the camera rides down
    if (t >= 3.8 && t < 6.2) {
      const bottom = Math.round(lerp(9, 33, inOut(seg(t, 3.95, 4.65))));
      const r = scr(cam, { x: 8 * CW, y: 8 * RH, w: CW, h: (bottom - 8) * RH });
      ctx.save(); ctx.globalAlpha = 1 - seg(t, 6.0, 6.15);
      E.ants(ctx, r, t, GREEN, Math.max(3, 5 * cam.s));
      ctx.restore();
    }
    // the actor on I34 with the formula
    if (t >= 4.45 && t < 6.0) {
      const r = scr(cam, cellRect(8, 34));
      const p = seg(t, 4.45, 4.6);
      actor(grow(r, 0), { a: p * (1 - seg(t, 5.85, 6.0)), lw: Math.max(4, 6 * cam.s / 1.5), squash: 0.06 * Math.sin(seg(t, 4.6, 4.85) * Math.PI) });
      const fo = { size: 30, wght: 500, mono: true, bg: '#0B1A13', ink: C.paper, pad: 10 };
      ctx.save(); ctx.globalAlpha = seg(t, 4.65, 4.8) * (1 - seg(t, 5.85, 6.0));
      plate('=SUM(I9:I33)', r.x + r.w + 22, r.y + r.h / 2 - plateSize('=SUM(I9:I33)', fo).h / 2, fo);
      ctx.restore();
    }
    // B caption: the problem
    const capO = { size: 124, wght: 700, wdth: 75 };
    line('One total', 110, 430, capO, t, 3.75, 5.95);
    line('skips a row', 110, 560, { ...capO, color: '#F1B3A6' }, t, 3.95, 5.95);
    line('In a real Enron workbook', 110, 670, { size: 64, wght: 500, wdth: 87, color: C.ink2 }, t, 4.9, 5.95);

    // C: the 25 cells of the range fly into the mark's three top cells; the bar draws
    const M = markRects(1180, 320, 0.8);
    if (t >= 6.0 && t < 7.8) {
      for (let i = 0; i < 25; i++) {
        const from = scr(VIEW_S, cellRect(8, 9 + i));
        const target = M.cells[Math.min(2, Math.floor(i / 8.34))];
        const p = expoOut(seg(t, 6.05 + i * 0.018, 6.55 + i * 0.018));
        const r = lerpRect(from, target, p);
        fillR(r, p < 1 ? lerp(0, 1, p) > 0.5 ? GREEN : '#2A4A3B' : GREEN, lerp(0, M.r, p), 0.4 + 0.6 * p);
      }
      if (t > 7.4) for (const c of M.cells) { const p = expoIn(seg(t, 7.4, 7.7)); fillR({ ...c, y: c.y - p * 700 }, GREEN, M.r, 1 - p * 0.5); }
    }
    if (t >= 6.6 && t < 7.4) {
      const p = expoOut(seg(t, 6.6, 7.0));
      fillR({ ...M.bar, w: M.bar.w * p }, C.paper, M.r);
      const la = seg(t, 6.9, 7.1);
      txt('sheet', M.bar.x + M.bar.w + 40, M.cells[0].y + M.cells[0].h / 2 + 14, { size: 40, wght: 500, color: C.ink2, a: la });
      txt('program', M.bar.x + M.bar.w + 40, M.bar.y + M.bar.h / 2 + 14, { size: 40, wght: 500, color: C.ink2, a: la });
    }
    const cO = { size: 112, wght: 700, wdth: 75 };
    line('Tieout turns', 110, 400, cO, t, 6.2, 7.35);
    line('the sheet into', 110, 520, cO, t, 6.35, 7.35);
    line('a program', 110, 640, { ...cO, color: C.paper }, t, 6.55, 7.35);

    // D: push into the bar: it becomes the proof field, 10,000 cells flip green
    const FR = { x: 860, y: 120, w: 960, h: 840 };
    if (t >= 7.4 && t < 10.3) {
      let r;
      if (t < 9.6) r = lerpRect(M.bar, FR, expoOut(seg(t, 7.4, 7.95)));
      else r = lerpRect(FR, scr(VIEW_S, cellRect(8, 34)), inOut(seg(t, 9.6, 10.2)));
      const wave = seg(t, 7.9, 9.1);
      if (t < 7.6) fillR(r, C.paper, M.r * (1 - seg(t, 7.4, 7.6)));
      else E.drawField(ctx, r, { cols: 100, rows: 100, wave, gap: 0.2 });
      if (t >= 9.6) { ctx.save(); ctx.globalAlpha = seg(t, 9.95, 10.2); fillR(r, '#3A1C15'); ctx.restore(); }
    }
    const dO = { size: 66, wght: 560, wdth: 87 };
    line('It proves the program', 110, 330, dO, t, 7.6, 9.55);
    line('matches the sheet on', 110, 410, dO, t, 7.75, 9.55);
    {
      const wave = seg(t, 7.9, 9.1);
      const n = wave >= 1 ? 10000 : Math.round(E.fieldCount(wave, 100, 100) / 100) * 100;
      line('', 104, 640, { size: 236 }, t, 7.9, 9.55, (x, y, blur) => num(E.fmt(n), x, y, { size: 236, wght: 700, wdth: 75, color: GREEN, blur }));
    }
    line('inputs', 110, 740, dO, t, 8.1, 9.55);

    // E: the error nobody saw
    if (t >= 10.2 && t < 12.6) {
      const r = scr(cam, cellRect(8, 34));
      actor(r, { color: RED, lw: 6, a: seg(t, 10.2, 10.3), tint: 'rgba(255,106,77,0.16)', squash: 0.08 * Math.sin(seg(t, 10.3, 10.55) * Math.PI) });
      const r8 = scr(cam, cellRect(8, 8));
      ctx.save(); ctx.globalAlpha = missOn; ctx.strokeStyle = RED; ctx.lineWidth = 3; ctx.setLineDash([8, 6]); ctx.strokeRect(r8.x + 2, r8.y + 2, r8.w - 4, r8.h - 4); ctx.restore();
      const po = { size: 30, wght: 650, bg: RED, ink: '#1A0703', pad: 10 };
      const fo = { size: 28, wght: 500, mono: true, bg: '#2A0F0A', ink: '#FFD2C8', pad: 10 };
      ctx.save();
      ctx.globalAlpha = seg(t, 10.55, 10.75);
      if (t < 10.9) { const z1 = plateSize('I8 is left out', po); plate('I8 is left out', r8.x + r8.w + 24, r8.y + r8.h / 2 - z1.h / 2, po); }
      ctx.globalAlpha = 1;
      const fo2 = { ...fo, size: 36, pad: 12 }, po2 = { ...po, size: 36, pad: 12 };
      plateIn('=SUM(I9:I33)', r.x, r.y + r.h + 26, fo2, t, 11.0, 12.45);
      plateIn('leaves out I8 = 3,430', r.x, r.y + r.h + 26 + plateSize('=SUM(I9:I33)', fo2).h + 14, po2, t, 11.35, 12.45);
      ctx.restore();
    }
    const eO = { size: 96, wght: 700, wdth: 75 };
    line('and finds the error', 110, 440, eO, t, 9.85, 12.5);
    line('nobody saw,', 110, 550, eO, t, 10.05, 12.5);
    line('', 110, 660, eO, t, 10.3, 12.5, (x, y, blur) => {
      const w = meas('at cell ', eO).w;
      txt('at cell ', x, y, { ...eO, blur });
      txt('I34', x + w, y, { ...eO, color: RED, blur });
    });
  }

  // ---------------- LIVE: the real product ----------------
  const F = window.FOOT;
  const IMG = {};
  const WR = { x: 160, y: 92, w: 1600, h: 834 };
  const camH = w => w * WR.h / WR.w;
  const R = (shot, key, cls) => { const a = F[shot].rects[key]; if (!a) return null; if (!Array.isArray(a)) return a; return (cls && a.find(e => (e.cls || '').includes(cls) || e.tag === cls)) || a[0]; };
  const full = y => ({ x: 0, y, w: 1920 });
  // camera that shows rect r with context: rect centred horizontally, top margin m
  const around = (shot, r, w, top) => ({ x: clamp(r.x + r.w / 2 - w / 2, 0, 1920 - w), y: top, w });

  function pageToScreen(cam, r) { const k = WR.w / cam.w; return { x: WR.x + (r.x - cam.x) * k, y: WR.y + (r.y - cam.y) * k, w: r.w * k, h: r.h * k }; }
  function camAt(keys, t) {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) if (t < keys[i][0]) {
      const [t0, a] = keys[i - 1], [t1, b, e] = keys[i]; const p = (e || inOut)((t - t0) / (t1 - t0));
      return { x: lerp(a.x, b.x, p), y: lerp(a.y, b.y, p), w: a.w * Math.pow(b.w / a.w, p) };
    }
    return keys[keys.length - 1][1];
  }
  function drawPage(img, cam, rect = WR, blurY = 0, rx = 0) {
    if (!img) return;
    const h = camH(cam.w);
    ctx.save(); ctx.beginPath(); ctx.rect(rect.x, rect.y, rect.w, rect.h); ctx.clip();
    ctx.fillStyle = '#0F1613'; ctx.fillRect(WR.x, WR.y, WR.w, WR.h);
    if (blurY > 0.5) ctx.filter = `blur(${Math.min(blurY, 24).toFixed(1)}px)`;
    if (Math.abs(rx) < 0.01) ctx.drawImage(img, cam.x, cam.y, cam.w, h, WR.x, WR.y, WR.w, WR.h);
    else {
      // 2.5D: the page leans back around its horizontal axis while it travels (perspective by strips)
      const P = 1700, N = 72, cx = WR.x + WR.w / 2, cy = WR.y + WR.h / 2;
      const map = v => { const y0 = (v - 0.5) * WR.h, z = -y0 * Math.sin(rx), k = P / (P + z); return { y: cy + y0 * Math.cos(rx) * k, w: WR.w * k }; };
      ctx.fillStyle = '#060D0A'; ctx.fillRect(WR.x, WR.y, WR.w, WR.h);
      for (let i = 0; i < N; i++) {
        const a = map(i / N), b = map((i + 1) / N), w = (a.w + b.w) / 2;
        ctx.drawImage(img, cam.x, cam.y + h * i / N, cam.w, h / N, cx - w / 2, a.y, w, b.y - a.y + 0.8);
      }
    }
    ctx.restore();
  }
  function chrome(url, a = 1, slide = 0) {
    ctx.save(); ctx.globalAlpha = a; ctx.translate(0, slide);
    ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 60; ctx.shadowOffsetY = 20;
    ctx.fillStyle = '#16211C'; rrect(WR.x, WR.y - 46, WR.w, WR.h + 46, 14); ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    for (let i = 0; i < 3; i++) { ctx.fillStyle = ['#3A4A42', '#34443C', '#2E3D36'][i]; ctx.beginPath(); ctx.arc(WR.x + 26 + i * 24, WR.y - 23, 7, 0, 7); ctx.fill(); }
    const uo = { size: 22, wght: 500, color: C.ink2 };
    const uw = meas(url, uo).w + 40;
    ctx.fillStyle = '#0D1511'; rrect(WR.x + 110, WR.y - 37, Math.max(520, uw), 28, 14); ctx.fill();
    txt(url, WR.x + 130, WR.y - 16, uo);
    ctx.restore();
  }

  // shot list: times, footage, camera keys, captions, actor moves
  const SH = [];
  function build() {
    for (const k of ['home', 'report', 'versions']) { IMG[k] = new Image(); IMG[k].src = '../' + F[k].img; }
    F.form.frames.forEach((f, i) => { IMG['form' + i] = new Image(); IMG['form' + i].src = '../' + f.img; });
    const rep = F.report, card = R('home', 'card', 'tool-row'), example = R('home', 'example', 'a');
    const examples = R('home', 'examples', 'section');
    const proofBlock = R('report', 'proof', 'brand-field') || { x: 360, y: 390, w: 490, h: 300 };
    const issue = R('report', 'issue', 'article');
    const why = R('report', 'why', 'p');
    const impact = R('report', 'impact', 'p');
    const errorsH = R('report', 'errors', 'h2');
    const code = R('report', 'code', 'pre');
    const progH = R('report', 'program', 'h2');
    const input = F.form.rects.input, result = R('form', 'resultAfter', 'section');
    const sentence = R('versions', 'sentence', 'p'), strip = R('versions', 'strip', 'vr-strip');
    const head = { x: issue.x + 18, y: issue.y + 14, w: issue.w - 36, h: Math.max(60, why.y - issue.y - 22) };
    const issueTop = errorsH.y - 28;
    const homeExY = clamp(examples.y - 60, 0, F.home.h - camH(1920));
    SH.push({
      id: 'home', t0: 13.5, t1: 22.4, img: () => IMG.home, url: F.home.url,
      cam: [[13.5, full(0)], [18.25, full(0)], [19.25, full(homeExY), inOut]],
      caps: [
        { t0: 14.1, t1: 18.0, text: 'The Tieout home page: upload a spreadsheet, or open a real example' },
        { t0: 18.5, t1: 22.0, text: 'A real workbook from the public Enron files: the Southpoint Gas Model' },
      ],
      acts: [
        { t0: 15.0, t1: 17.3, rect: grow(R('home', 'h1', 'h1'), 16) },
        { t0: 17.3, t1: 18.3, rect: grow(example, 10), press: 17.9 },
        { t0: 20.0, t1: 22.4, rect: grow(card, 4), press: 21.0 },
      ],
      exit: { t0: 21.4, t1: 22.4, rect: card },
    });
    SH.push({
      id: 'report', t0: 22.4, t1: 49.0, img: () => IMG.report, url: rep.url,
      cam: [[22.4, full(0)], [26.0, full(0)], [27.0, { x: 310, y: 96, w: 1300 }, inOut],
        [30.4, { x: 310, y: 96, w: 1300 }], [31.4, { x: 300, y: issueTop, w: 1190 }, inOut],
        [42.0, { x: 300, y: issueTop, w: 1190 }], [43.2, { x: 300, y: progH.y - 40, w: 1150 }, inOut]],
      caps: [
        { t0: 22.8, t1: 26.4, text: 'The report: the program matches the sheet on 10,000 inputs' },
        { t0: 26.8, t1: 30.4, who: 'Code', text: 'ran the sheet and the program on the same 10,000 inputs and compared' },
        { t0: 31.5, t1: 35.2, who: 'Code', text: 'flagged cell I34: the total adds I9:I33 and leaves out I8' },
        { t0: 35.5, t1: 38.9, who: 'Claude', text: 'judged it an error and wrote why, in plain words' },
        { t0: 39.2, t1: 42.2, who: 'Code', text: 'measured the fix: the daily total changes for 99.7% of inputs' },
        { t0: 43.5, t1: 48.6, who: 'Claude', text: 'wrote the program; its comments point back to cells of the sheet' },
      ],
      acts: [
        { t0: 23.6, t1: 26.0, rect: grow(R('report', 'title', 'h1'), 10) },
        { t0: 26.9, t1: 28.6, rect: grow(proofBlock, 6) },
        { t0: 28.6, t1: 30.4, rect: { x: proofBlock.x + proofBlock.w + 18, y: proofBlock.y - 6, w: 1560 - proofBlock.x - proofBlock.w - 12, h: proofBlock.h + 12 } },
        { t0: 31.6, t1: 35.3, rect: grow(head, 4) },
        { t0: 35.3, t1: 39.0, rect: grow(why, 6), color: AMBER },
        { t0: 39.0, t1: 42.2, rect: grow(impact, 6) },
        { t0: 43.5, t1: 48.6, rect: { x: code.x + 6, y: code.y + 10, w: Math.min(code.w - 12, 1060), h: 186 }, color: AMBER },
      ],
      exit: { t0: 48.2, t1: 49.0, shrink: true },
    });
    const fz = { x: 400, y: 60, w: 1150 };
    SH.push({
      id: 'form', t0: 49.0, t1: 58.0, img: t => IMG['form' + (t < 53.8 ? 0 : t < 54.25 ? 1 : t < 54.7 ? 2 : t < 55.6 ? 3 : 4)], url: F.form.url,
      cam: [[49.0, full(0)], [52.4, full(0)], [53.2, fz, inOut]],
      caps: [
        { t0: 49.4, t1: 52.9, text: 'The team gets a form instead of the file' },
        { t0: 53.2, t1: 57.6, text: 'Type 520 for hour 6: the total comes from the proved program and is saved' },
      ],
      acts: [
        { t0: 53.3, t1: 55.6, rect: grow(input, 6), press: 53.6 },
        { t0: 55.6, t1: 58.0, rect: grow(result, 4) },
      ],
      exit: { t0: 57.2, t1: 58.0, rect: result },
    });
    SH.push({
      id: 'versions', t0: 58.0, t1: 66.8, img: () => IMG.versions, url: F.versions.url,
      cam: [[58.0, full(0)], [61.6, full(0)], [62.4, { x: 300, y: 84, w: 1150 }, inOut]],
      caps: [
        { t0: 58.4, t1: 61.9, text: 'Version 2 of the file is proved again and compared with version 1' },
        { t0: 62.3, t1: 65.9, who: 'Code', text: 'Total Gas Usage changed for 99.75% of cases: the fix took effect' },
      ],
      acts: [{ t0: 59.6, t1: 62.4, rect: grow(R('versions', 'title', 'h1'), 10) }, { t0: 62.4, t1: 64.4, rect: grow(sentence, 8) }, { t0: 64.4, t1: 66.0, rect: grow(strip, 4) }],
      exit: { t0: 66.0, t1: 66.8, toBar: true },
    });
    // events for sound
    for (const s of SH) {
      for (const c of s.caps) EV('cap-' + s.id + c.t0, c.t0, c.who ? 'tag' : 'caption', 0.3);
      for (const a of s.acts) { EV('act-' + s.id + a.t0, a.t0 + 0.05, 'land', 0.5); if (a.press) EV('press-' + a.press, a.press, 'click', 0.5); }
      EV('cam-' + s.id, s.cam[1] ? s.cam[s.cam.length - 1][0] - 0.6 : s.t0, 'move', 0.5);
    }
    EV('form-type1', 53.8, 'key'); EV('form-type2', 54.25, 'key'); EV('form-type3', 54.7, 'key'); EV('form-result', 55.6, 'chime-small');
  }

  function shotAt(t) { return SH.find(s => t >= s.t0 && t < s.t1); }
  function camOf(s, t) { return camAt(s.cam, t); }
  function live(t) {
    bgField('#14382A', '#060D0A', 960, 160, 1500);
    const s = shotAt(t); if (!s) return;
    const cam = camOf(s, t);
    // camera speed -> vertical blur when the page scrolls fast
    const c2 = camOf(s, t - 1 / 60);
    const vy = Math.abs(cam.y - c2.y) * (WR.w / cam.w);
    const enter = s.id === 'home' ? seg(t, 13.45, 13.7) : 1;
    chrome(s.url, enter, (1 - expoOut(seg(t, 13.45, 13.8))) * -30);
    // lean back in proportion to the travel speed, flat again when the camera stops to read
    const lean = Math.min(0.42, vy * 0.009) * Math.sign(cam.y - c2.y || 1);
    drawPage(s.img(t), cam, WR, vy * 0.12, lean);
    // actor moves
    for (const a of s.acts) {
      if (t < a.t0 || t >= a.t1) continue;
      const r = pageToScreen(cam, a.rect);
      const pin = expoOut(seg(t, a.t0, a.t0 + 0.3));
      const from = grow(r, 40);
      const sq = a.press && t > a.press ? 0.05 * Math.sin(seg(t, a.press, a.press + 0.22) * Math.PI) : 0;
      actor(lerpRect(from, r, pin), { color: a.color || GREEN, a: Math.min(1, pin * 2), lw: 5, squash: -sq, tint: a.color === AMBER ? 'rgba(232,172,74,0.08)' : 'rgba(95,211,156,0.07)' });
    }
    for (const c of s.caps) caption(c, t);
    // joins
    const nx = SH[SH.indexOf(s) + 1];
    if (s.exit && t >= s.exit.t0) {
      const p = inOut(seg(t, s.exit.t0, s.exit.t1));
      if (s.exit.rect && nx) {
        // the clicked element grows into the next page
        const r0 = pageToScreen(cam, s.exit.rect);
        const r = lerpRect(r0, WR, p);
        ctx.save(); ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, 8 * (1 - p)); ctx.clip();
        drawPage(nx.img(nx.t0), camOf(nx, nx.t0), WR);
        ctx.restore();
        actor(r, { a: 1 - seg(t, s.exit.t1 - 0.2, s.exit.t1), lw: 5 });
      } else if (s.exit.shrink && nx) {
        // the actor collapses to one cell, the cell opens into the next page
        const center = { x: 880, y: 470, w: 160, h: 56 };
        const r = p < 0.5 ? null : lerpRect(center, WR, inOut((p - 0.5) * 2));
        const act = s.acts[s.acts.length - 1];
        const ra = pageToScreen(cam, act.rect);
        if (p < 0.5) actor(lerpRect(ra, center, expoOut(p * 2)), { color: AMBER, lw: 5 });
        else { ctx.save(); ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip(); drawPage(nx.img(nx.t0), camOf(nx, nx.t0), WR); ctx.restore(); actor(r, { color: GREEN, lw: 5, a: 1 - seg(t, s.exit.t1 - 0.15, s.exit.t1) }); }
      }
    }
  }

  // ---------------- RECAP 66 - 76 / BREADTH 76 - 87 / END 87 - 96 ----------------
  const RM = markRects(130, 196, 1.0);
  const GRID = (() => { const out = []; const pitch = 64, cs = 56, x0 = 1000, y0 = 430; for (let i = 0; i < 52; i++) out.push({ x: x0 + (i % 13) * pitch, y: y0 + Math.floor(i / 13) * pitch, w: cs, h: cs }); return out; })();
  const ENDK = 0.36, END_W = 3075 * ENDK, END_X = (W - END_W) / 2 + 20 * ENDK, END_Y = 280;
  const EM = markRects(END_X, END_Y, ENDK);
  function finale(t) {
    bgField(t < 76 ? '#14382A' : '#123326', '#060D0A', t < 87 ? 700 : 960, 380, 1500);
    // window -> bar
    if (t < 66.9) {
      const s = SH[SH.length - 1];
      const p = inOut(seg(t, 66.0, 66.8));
      const r = lerpRect(WR, RM.bar, p);
      ctx.save(); ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, RM.r * p); ctx.clip();
      drawPage(s.img(t), camOf(s, 66.0), WR);
      ctx.fillStyle = GREEN; ctx.globalAlpha = seg(t, 66.35, 66.8); ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.restore();
      if (t < 66.8) return;
    }
    const barShown = t < 76.2;
    if (barShown) fillR(RM.bar, GREEN, RM.r);
    // Claude: three cells drop in amber
    if (t < 76.6) {
      RM.cells.forEach((c, i) => {
        const t0 = 67.0 + i * 0.14;
        if (t < t0) return;
        const sp = E.spring(t - t0, 0.55, 15);
        const out = expoIn(seg(t, 76.0 + i * 0.05, 76.35 + i * 0.05));
        fillR({ ...c, y: c.y - (1 - sp) * 260 - out * 700 }, AMBER, RM.r, Math.min(1, (t - t0) * 8));
      });
    }
    const po = { size: 40, wght: 700, pad: 12, ink: '#0A1510' };
    const bo = { size: 54, wght: 540, wdth: 100 };
    const CLAUDE_L = ['reads the sheet', 'names its inputs and results', 'writes the program', 'judges each finding: error, check or intended'];
    const CODE_L = ['runs sheet and program on 10,000 inputs', 'compares every answer', 'finds suspect cells', 'counts what each one changes'];
    const claudeT = 'reads the sheet, names its inputs and results, writes the program and judges each finding';
    const codeT = 'runs the sheet and the program on 10,000 inputs, compares every answer, finds suspect cells and counts what each one changes';
    if (t >= 67.4 && t < 76.4) {
      plateIn('Claude', 760, 196, { ...po, bg: AMBER }, t, 67.4, 76.0);
      CLAUDE_L.forEach((l, i) => line(l, 760, 306 + i * 62, bo, t, 67.7 + i * 0.5, 76.0));
    }
    if (t >= 70.2 && t < 76.4) {
      // a flip runs along the bar: code checking
      const p = seg(t, 70.2, 70.9);
      ctx.save(); ctx.beginPath(); ctx.roundRect(RM.bar.x, RM.bar.y, RM.bar.w, RM.bar.h, RM.r); ctx.clip();
      E.drawField(ctx, RM.bar, { cols: 24, rows: 8, wave: p * 1.2, gap: 0.12, pending: GREEN });
      ctx.restore();
      plateIn('Code', 760, 548, { ...po, bg: GREEN }, t, 70.4, 76.0);
      CODE_L.forEach((l, i) => line(l, 760, 654 + i * 62, bo, t, 70.7 + i * 0.5, 76.0));
    }
    // BREADTH: the bar breaks into 52 cells, one per real Enron workbook
    if (t >= 76.0 && t < 87.9) {
      const miss = window.BASELINE_MISS;
      GRID.forEach((g, i) => {
        const from = { x: RM.bar.x + (i % 13) * RM.bar.w / 13, y: RM.bar.y + Math.floor(i / 13) * RM.bar.h / 4, w: RM.bar.w / 13 - 3, h: RM.bar.h / 4 - 3 };
        const p = expoOut(seg(t, 76.2 + i * 0.008, 76.9 + i * 0.008));
        let r = lerpRect(from, g, p);
        // gather into the end mark
        const pe = inOut(seg(t, 87.0 + (i % 13) * 0.012, 87.7 + (i % 13) * 0.012));
        if (pe > 0) { const tgt = i < 39 ? EM.bar : EM.cells[i % 3]; r = lerpRect(r, tgt, pe); }
        const d = (i % 13 + Math.floor(i / 13)) / 16;
        const f1 = seg(t, 78.0 + d * 0.9, 78.12 + d * 0.9), f2 = seg(t, 82.7 + d * 0.8, 82.82 + d * 0.8);
        let col = t < 76.9 ? GREEN : '#22342B';
        if (f1 > 0.5) col = miss[i] ? RED : '#2F8F66';
        if (f2 > 0.5) col = '#2F8F66';
        if (pe > 0.3) col = GREEN;
        const flip = Math.abs(Math.cos((f1 > 0 && f1 < 1 ? f1 : f2 > 0 && f2 < 1 ? f2 : 0) * Math.PI));
        const rr = { x: r.x, y: r.y + r.h * (1 - flip) / 2, w: r.w, h: r.h * flip };
        fillR(rr, col, lerp(5, pe > 0 ? EM.r : 5, pe));
      });
      const a = { size: 70, wght: 650, wdth: 87 };
      const b = { size: 54, wght: 500, wdth: 87, color: C.ink2 };
      const big = { size: 200, wght: 700, wdth: 75 };
      line('52 real Enron workbooks', 120, 330, a, t, 76.7, 86.8);
      line('One prompt in an ordinary chat', 120, 420, b, t, 77.3, 82.1);
      line('', 116, 640, big, t, 79.0, 82.1, (x, y, blur) => { const w = num('39', x, y, { ...big, color: RED, blur }); txt(' of 52', x + w, y, { ...big, blur }); });
      line('fully right', 120, 730, b, t, 79.3, 86.8);
      line('Tieout, with its proof and repair', 120, 420, { ...b, color: C.paper }, t, 82.4, 86.8);
      line('', 116, 640, big, t, 83.5, 86.8, (x, y, blur) => { const w = num('52', x, y, { ...big, color: GREEN, blur }); txt(' of 52', x + w, y, { ...big, blur }); });
    }
    // END: the mark, the name, the line
    if (t >= 87.6) {
      if (t >= 87.75) { for (const c of EM.cells) fillR(c, GREEN, EM.r); fillR(EM.bar, GREEN, EM.r); }
      const p = expoOut(seg(t, 88.0, 88.7));
      ctx.save();
      ctx.beginPath(); ctx.rect(END_X + 600 * ENDK, END_Y + (510 - 820) * ENDK, 2500 * ENDK * p, 900 * ENDK); ctx.clip();
      ctx.translate(END_X + 660 * ENDK, END_Y + 510 * ENDK + (1 - p) * 30); ctx.scale(ENDK, ENDK);
      ctx.fillStyle = '#E8EFE9'; ctx.fill(WORD);
      ctx.restore();
      const so = { size: 50, wght: 500, wdth: 100, align: 'center', color: C.paper };
      line('Turn the spreadsheet your prices depend on', 960, 660, so, t, 88.9);
      line('into a form for your team, proved to match it', 960, 726, so, t, 89.1);
      if (t >= 89.8) {
        const po2 = { size: 30, wght: 650, bg: GREEN, ink: '#06150E', pad: 12 };
        const z = plateSize('Everyday track', po2);
        ctx.save(); ctx.globalAlpha = seg(t, 89.8, 90.0);
        plate('Everyday track', 960 - z.w / 2, 820 + (1 - expoOut(seg(t, 89.8, 90.2))) * 20, po2);
        ctx.restore();
      }
      // the selection frame lands once on the finished mark, then everything holds
      if (t >= 90.6) {
        const all = { x: EM.cells[0].x, y: EM.cells[0].y, w: EM.bar.w, h: EM.bar.y + EM.bar.h - EM.cells[0].y };
        const pa = expoOut(seg(t, 90.6, 90.95));
        actor(lerpRect(grow(all, 60), grow(all, 18), pa), { a: Math.min(1, pa * 2), lw: 5 });
      }
    }
  }

  // ---------------- sound events from the picture ----------------
  function hookEvents() {
    EV('w-every', 0.15, 'stab', 0.2); EV('w-a', 0.55, 'stab', 0.2); EV('w-sheet', 0.72, 'stab', 0.45);
    EV('w-holds', 1.25, 'stab', 0.3); EV('w-money', 1.5, 'stab-hi', 0.6); EV('grab', 1.95, 'click', 0.5);
    EV('dive', 3.0, 'whoosh-down', 0.7, { dur: 0.75 }); EV('ride', 3.95, 'ticks', 0.8, { dur: 0.7, n: 25 }); EV('i34-land', 4.6, 'land', 0.8);
    EV('cap-one', 3.75, 'stab-lo', 0.2);
    EV('gather', 6.05, 'swarm', 0.7, { dur: 0.9 }); EV('bar', 6.6, 'swipe', 0.6); EV('riser', 7.4, 'riser-end', 0.5);
    EV('push-field', 7.4, 'impact', 0.6); EV('wave', 7.9, 'tick-cloud', 0.6, { dur: 1.2 }); EV('ten-k', 9.1, 'chime', 0.3);
    EV('pull', 9.6, 'whoosh-up', 0.6, { dur: 0.6 }); EV('red', 10.2, 'error', 0.75); EV('left-out', 10.55, 'stab-lo', 0.8);
    EV('push-through', 12.6, 'riser-end', 0.75); EV('window', 13.5, 'impact', 0.5);
    EV('exit-home', 21.4, 'whoosh', 0.5, { dur: 1 }); EV('exit-report', 48.2, 'swipe', 0.5); EV('exit-form', 57.2, 'whoosh', 0.6, { dur: 0.8 });
    EV('to-bar', 66.0, 'whoosh-down', 0.5, { dur: 0.8 });
    EV('claude-1', 67.0, 'stab', 0.15); EV('claude-2', 67.14, 'stab', 0.2); EV('claude-3', 67.28, 'stab-hi', 0.25);
    EV('code-flip', 70.2, 'tick-cloud', 0.2, { dur: 0.7 });
    for (let i = 0; i < 4; i++) { EV('cl-line' + i, 67.7 + i * 0.5, 'caption', 0.6); EV('co-line' + i, 70.7 + i * 0.5, 'tag', 0.6); }
    EV('i34-push', 10.25, 'whoosh', 0.75, { dur: 0.7 }); EV('i34-formula', 11.0, 'land', 0.8); EV('i34-left', 11.35, 'stab-lo', 0.8);
    EV('split', 76.2, 'swarm', 0.7, { dur: 0.8 }); EV('wave1', 78.0, 'tick-cloud', 0.7, { dur: 0.9 }); EV('n39', 79.0, 'error', 0.3);
    EV('wave2', 82.7, 'tick-cloud', 0.7, { dur: 0.8 }); EV('n52', 83.5, 'chime', 0.3);
    EV('gather-end', 87.0, 'swarm', 0.5, { dur: 0.7 }); EV('logo', 87.75, 'logo-hit', 0.5); EV('frame-end', 90.6, 'click', 0.5);
  }

  window.BUILDERS = [() => {
    build(); hookEvents();
    // music section marks (film time), then every event moved to output time
    for (const [id, tau] of [['m-pulse', 3.0], ['m-proof', 7.4], ['m-drop', 9.6], ['m-groove', 13.5], ['m-calm', 35.0], ['m-calm-end', 43.0], ['m-recap', 66.0], ['m-breadth', 76.0], ['m-logo', 87.75]]) EV(id, tau, 'mark');
    for (const e of E.EVENTS) { const t2 = E.toT(e.time); if (e.dur) e.dur = +(e.dur * (E.toT(e.time + e.dur) - t2) / e.dur).toFixed(3); e.time = +t2.toFixed(4); }
  }];
  window.renderFilm = T => renderTau(E.toTau(T));
  const renderTau = t => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.filter = 'none'; ctx.fontStretch = 'normal';
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    if (t < 13.5) hook(t);
    else if (t < 66.0) live(t);
    else finale(t);
    if (t >= 12.6 && t < 13.6) {
      // the I34 cell opens into the product window
      const p = inOut(seg(t, 12.75, 13.5));
      const from = E.rectToScreen(camFull(t), { x: 8 * CW, y: 33 * RH, w: CW, h: RH });
      const r = lerpRect(from, WR, p);
      if (p > 0) {
        ctx.save(); ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
        drawPage(IMG.home, full(0), WR);
        ctx.restore();
        actor(r, { color: RED, lw: 5, a: 1 - seg(t, 13.3, 13.5) });
      }
    }
  };
  window.IMAGES_READY = () => Promise.all(Object.values(IMG).map(i => i.decode().catch(() => {})));
})();
