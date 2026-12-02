// Shared props: palette, sheet world with camera, the actor (selection frame), proof field, the mark.
(function () {
  const { el, clamp, lerp, seg, expoOut, hash } = E;
  const C = (E.C = {
    bg: '#09120E', bg2: '#0F1A15', paper: '#F1F3EC', ink2: '#A3B3A9', ink3: '#6F8278',
    green: '#5FD39C', brand: '#0E6B4E', field: '#10402F', rule: '#22312A',
    miss: '#FF6A4D', missDeep: '#2A0F0A', missTint: '#3A1C15',
    amber: '#E8AC4A', amberDeep: '#1E1508', amberTint: '#3A2C12',
    pfPending: '#1B2822', pfCheck: '#B9F5D5', pfOk: '#2E8A62', pfOk2: '#36976C',
  });

  // ---------- sheet world: one camera maps world -> screen: S = centre + s*(P - cam) ----------
  E.CW = 200; E.RH = 64;
  E.colName = i => { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  E.cellRect = (col, row) => ({ x: col * E.CW, y: (row - 1) * E.RH, w: E.CW, h: E.RH });
  E.toScreen = (cam, x, y) => ({ x: 960 + cam.s * (x - cam.x), y: 540 + cam.s * (y - cam.y) });
  E.rectToScreen = (cam, r) => { const p = E.toScreen(cam, r.x, r.y); return { x: p.x, y: p.y, w: r.w * cam.s, h: r.h * cam.s }; };

  // draws the grid, headers and cell contents on a canvas
  E.drawSheet = (ctx, cam, { cells = {}, alpha = 1, active = null, headers = 1, lineColor = C.rule, glow = null } = {}) => {
    const W = 1920, H = 1080, s = cam.s, cw = E.CW * s, rh = E.RH * s;
    ctx.save();
    ctx.globalAlpha = alpha;
    const x0 = 960 - cam.x * s, y0 = 540 - cam.y * s;
    const c0 = Math.floor(-x0 / cw) - 1, c1 = Math.ceil((W - x0) / cw) + 1;
    const r0 = Math.floor(-y0 / rh) - 1, r1 = Math.ceil((H - y0) / rh) + 1;
    if (active) {
      const r = E.rectToScreen(cam, E.cellRect(active.col, active.row));
      ctx.fillStyle = 'rgba(95,211,156,0.05)';
      ctx.fillRect(r.x, 0, r.w, H); ctx.fillRect(0, r.y, W, r.h);
    }
    ctx.strokeStyle = lineColor; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = c0; c <= c1; c++) { const x = Math.round(x0 + c * cw) + 0.5; ctx.moveTo(x, 0); ctx.lineTo(x, H); }
    for (let r = r0; r <= r1; r++) { const y = Math.round(y0 + r * rh) + 0.5; ctx.moveTo(0, y); ctx.lineTo(W, y); }
    ctx.stroke();
    // cell contents
    for (const key in cells) {
      const c = cells[key];
      if (c.o === 0) continue;
      const r = E.rectToScreen(cam, E.cellRect(c.col, c.row));
      if (r.x > W || r.x + r.w < 0 || r.y > H || r.y + r.h < 0) continue;
      ctx.globalAlpha = alpha * (c.o == null ? 1 : c.o);
      if (c.fill) { ctx.fillStyle = c.fill; ctx.fillRect(r.x + 1, r.y + 1, r.w - 1, r.h - 1); }
      ctx.fillStyle = c.color || C.paper;
      const fs = (c.size || 30) * s;
      ctx.font = `${c.wght || 500} ${fs}px ${c.mono ? 'JBM' : 'IS'}`;
      ctx.textBaseline = 'middle';
      if (c.align === 'left') { ctx.textAlign = 'left'; ctx.fillText(c.text, r.x + 14 * s, r.y + r.h / 2 + 1); }
      else { ctx.textAlign = 'right'; ctx.fillText(c.text, r.x + r.w - 16 * s, r.y + r.h / 2 + 1); }
    }
    ctx.globalAlpha = alpha * headers;
    if (headers > 0) {
      // headers stay on the frame edges like a real sheet
      const hh = 40, hw = 64;
      ctx.fillStyle = 'rgba(11,17,14,0.92)';
      ctx.fillRect(0, 0, W, hh); ctx.fillRect(0, 0, hw, H);
      ctx.font = `500 20px IS`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (let c = Math.max(0, c0); c <= c1; c++) {
        const x = x0 + c * cw + cw / 2; if (x < hw) continue;
        const on = active && active.col === c;
        ctx.fillStyle = on ? C.green : C.ink3; ctx.fillText(E.colName(c), x, hh / 2 + 1);
      }
      for (let r = Math.max(0, r0); r <= r1; r++) {
        const y = y0 + r * rh + rh / 2; if (y < hh) continue;
        const on = active && active.row === r + 1;
        ctx.fillStyle = on ? C.green : C.ink3; ctx.fillText(String(r + 1), hw / 2, y + 1);
      }
      ctx.strokeStyle = '#2C3D35'; ctx.beginPath(); ctx.moveTo(0, hh + 0.5); ctx.lineTo(W, hh + 0.5); ctx.moveTo(hw + 0.5, 0); ctx.lineTo(hw + 0.5, H); ctx.stroke();
    }
    ctx.restore();
  };

  // marching ants around a screen rect
  E.ants = (ctx, r, t, color = C.green, lw = 3) => {
    ctx.save();
    ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.setLineDash([10, 8]); ctx.lineDashOffset = -t * 40;
    ctx.strokeRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
    ctx.restore();
  };

  // ---------- the actor: spreadsheet selection frame with fill handle and tag ----------
  E.makeActor = parent => {
    const root = el('div', 'actor', parent);
    const box = el('div', 'actor-box', root);
    const handle = el('div', 'actor-handle', root);
    const tag = el('div', 'actor-tag', root);
    return {
      root,
      set({ x, y, w, h, o = 1, color = C.green, tint = 'rgba(95,211,156,0.10)', tagText = '', tagColor, tagInk = '#06150E', tagSize = 26, tagO = 1, lw = 5, squash = 0 }) {
        root.style.opacity = o;
        root.style.display = o <= 0 ? 'none' : 'block';
        const sx = 1 + squash, sy = 1 - squash;
        const cx = x + w / 2, cy = y + h / 2;
        w *= sx; h *= sy; x = cx - w / 2; y = cy - h / 2;
        Object.assign(box.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px', borderColor: color, borderWidth: lw + 'px', background: tint });
        const hs = Math.max(12, lw * 3);
        Object.assign(handle.style, { left: x + w - hs / 2 - 1 + 'px', top: y + h - hs / 2 - 1 + 'px', width: hs + 'px', height: hs + 'px', background: color });
        tag.textContent = tagText;
        tag.style.display = tagText ? 'block' : 'none';
        E.font(tag, { size: tagSize, wdth: 90, wght: 650 });
        Object.assign(tag.style, { background: tagColor || color, color: tagInk, opacity: tagO });
        const tw = tag.offsetWidth;
        tag.style.left = x + w - tw + 'px';
        tag.style.top = y - tag.offsetHeight - 6 + 'px';
      },
    };
  };

  // ---------- proof field: N cells flipping in a diagonal wave ----------
  // draws into rect r; p: wave progress 0..1 (time-based), cols x rows grid
  E.drawField = (ctx, r, { cols = 125, rows = 80, wave = 0, quiet = null, alpha = 1, gap = 0.16, miss = null, pending = C.pfPending } = {}) => {
    const cw = r.w / cols, ch = r.h / rows;
    ctx.save();
    ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
    ctx.globalAlpha = alpha;
    const g = Math.min(cw, ch) * gap;
    const span = cols + rows;
    for (let j = 0; j < rows; j++) {
      const y = r.y + j * ch;
      if (y > 1080 || y + ch < 0) continue;
      for (let i = 0; i < cols; i++) {
        const x = r.x + i * cw;
        if (x > 1920 || x + cw < 0) continue;
        const k = i + j * cols;
        const start = (i + j) / span * 0.82 + hash(k, 7) * 0.1;
        const f = clamp((wave - start) / 0.08);
        let col, sy = 1;
        if (f <= 0) col = pending;
        else if (f < 1) { sy = Math.abs(Math.cos(f * Math.PI)); col = f < 0.5 ? pending : C.pfCheck; }
        else col = hash(k, 3) < 0.5 ? C.pfOk : C.pfOk2;
        if (f >= 1 && miss && miss(k)) col = C.miss;
        let a = 1;
        if (quiet) {
          const qx = (x + cw / 2 - quiet.x) / quiet.w, qy = (y + ch / 2 - quiet.y) / quiet.h;
          if (qx > 0 && qx < 1 && qy > 0 && qy < 1) a = quiet.floor;
        }
        ctx.globalAlpha = alpha * a;
        ctx.fillStyle = col;
        const hh = (ch - g) * sy;
        ctx.fillRect(x + g / 2, y + ch / 2 - hh / 2, cw - g, hh);
      }
    }
    ctx.restore();
  };
  E.fieldCount = (wave, cols = 125, rows = 80) => {
    // how many cells have flipped at this wave value (analytic, approximated on a coarse grid)
    let n = 0; const span = cols + rows;
    for (let j = 0; j < rows; j += 2) for (let i = 0; i < cols; i += 2) {
      const k = i + j * cols; const start = (i + j) / span * 0.82 + hash(k, 7) * 0.1;
      if (wave - start >= 0.08) n += 4;
    }
    return Math.min(cols * rows, n);
  };

  // ---------- the mark: three cells over one bar (units from web/assets/logo.svg) ----------
  E.MARK = { cells: [[0, -510, 143, 170], [183.5, -510, 143, 170], [367, -510, 143, 170]], bar: [0, -170, 510, 170], r: 26 };

  // rolling digits for a number string like "10,000"
  E.makeRoller = (parent, opts) => {
    const root = el('div', 'roller', parent);
    E.font(root, opts);
    return {
      root,
      set(value, digits, t) {
        // value 0..target, show formatted with fixed digit count
        const s = E.fmt(value);
        root.textContent = s;
      },
    };
  };
})();
