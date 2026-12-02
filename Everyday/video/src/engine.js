// Film engine: pure time -> picture. Every visible property is set from absolute time t.
(function () {
  const E = (window.E = {});
  E.W = 1920; E.H = 1080; E.FPS = 60;
  E.clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  E.seg = (t, a, b) => E.clamp((t - a) / (b - a));
  E.lerp = (a, b, p) => a + (b - a) * p;
  E.expoOut = p => (p >= 1 ? 1 : 1 - Math.pow(2, -10 * p));
  E.expoIn = p => (p <= 0 ? 0 : Math.pow(2, 10 * (p - 1)));
  E.cubicOut = p => 1 - Math.pow(1 - p, 3);
  E.cubicIn = p => p * p * p;
  E.inOut = p => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
  E.quintInOut = p => (p < 0.5 ? 16 * p ** 5 : 1 - Math.pow(-2 * p + 2, 5) / 2);
  E.backOut = (p, s = 1.7) => 1 + (s + 1) * Math.pow(p - 1, 3) + s * Math.pow(p - 1, 2);
  // closed-form damped spring, ts in seconds since start
  E.spring = (ts, z = 0.6, w = 14) => {
    if (ts <= 0) return 0;
    const wd = w * Math.sqrt(1 - z * z);
    return 1 - Math.exp(-z * w * ts) * (Math.cos(wd * ts) + ((z * w) / wd) * Math.sin(wd * ts));
  };
  E.hash = (a, b = 0) => {
    let h = (a * 374761393 + b * 668265263) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return ((h >>> 0) % 100000) / 100000;
  };
  E.fmt = n => Math.round(n).toLocaleString('en-US');

  // keyframe track: [[t, value], ...] with easing per segment (ease applied to the segment ending at key i)
  E.track = (keys, t, ease = E.inOut) => {
    if (t <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      if (t < keys[i][0]) {
        const [t0, v0] = keys[i - 1], [t1, v1, e] = keys[i];
        const p = (e || ease)((t - t0) / (t1 - t0));
        if (Array.isArray(v0)) return v0.map((x, j) => x + (v1[j] - x) * p);
        return v0 + (v1 - v0) * p;
      }
    }
    return keys[keys.length - 1][1];
  };

  E.el = (tag, cls, parent, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  };
  E.font = (n, { size = 100, wdth = 100, wght = 600, color, mono } = {}) => {
    n.style.fontFamily = mono ? 'JBM' : 'IS';
    n.style.fontSize = size + 'px';
    n.style.fontVariationSettings = `'wdth' ${wdth}, 'wght' ${wght}`;
    if (color) n.style.color = color;
    return n;
  };
  // absolutely positioned word, measured once
  E.word = (parent, text, opts = {}) => {
    const n = E.font(E.el('div', 'word', parent, text), opts);
    n.w = n.offsetWidth; n.h = n.offsetHeight;
    return n;
  };
  // landing: blur + scale + rise, resolved by t0+dur
  E.land = (n, t, t0, { dur = 0.38, x = 0, y = 0, dy = 0, dx = 0, s0 = 1.14, blur = 16, rot = 0 } = {}) => {
    const p = E.seg(t, t0, t0 + dur), e = E.expoOut(p);
    n.style.opacity = p <= 0 ? 0 : Math.min(1, p * 2.2);
    const s = s0 + (1 - s0) * e;
    n.style.transform = `translate(${x + dx * (1 - e)}px, ${y + dy * (1 - e)}px) scale(${s}) rotate(${rot * (1 - e)}deg)`;
    n.style.filter = p < 1 ? `blur(${blur * (1 - e)}px)` : 'none';
    return p;
  };
  E.place = (n, x, y, { s = 1, o = 1, r = 0, blur = 0 } = {}) => {
    n.style.transform = `translate(${x}px, ${y}px) scale(${s}) rotate(${r}deg)`;
    n.style.opacity = o;
    n.style.filter = blur > 0.2 ? `blur(${blur}px)` : 'none';
  };

  // scenes with half-open ranges [start, end) and handles
  E.scenes = [];
  E.scene = (id, start, end, build) => {
    const root = E.el('div', 'scene', document.getElementById('stage'));
    root.dataset.id = id;
    const s = { id, start, end, root };
    s.render = build(root, s) || (() => {});
    E.scenes.push(s);
    return s;
  };

  E.EVENTS = [];
  E.ev = (id, time, kind, x = 0.5, extra = {}) => E.EVENTS.push({ id, time: +time.toFixed(4), kind, x, ...extra });

  // images that must be decoded before a frame is captured
  E.pending = new Set();
  E.setImg = (img, src) => {
    if (img.dataset.src === src) return;
    img.dataset.src = src;
    img.src = src;
    const p = img.decode().catch(() => {});
    E.pending.add(p);
    p.then(() => E.pending.delete(p));
  };

  E.globalRenders = [];
  window.renderAt = async t => {
    for (const s of E.scenes) {
      const on = t >= s.start && t < s.end;
      s.root.style.display = on ? 'block' : 'none';
      if (on) s.render(t - s.start, t);
    }
    for (const g of E.globalRenders) g(t);
    if (E.pending.size) await Promise.all([...E.pending]);
  };
})();
