// Coalmine identity marks and interface icons.
// glyph(seed, opts) builds a deterministic mark from any string (attacker id, attack id, target id):
// a small core sample of rock whose strata, colour and cut come from the hash of the seed.
// Same seed, same mark, in every screen and both themes (colours are CSS variables).

/** cyrb53: fast, well-distributed 53-bit string hash */
export function hashString(str, seed = 0) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  const s = String(str ?? '');
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/** mulberry32 PRNG seeded from a number; returns () => [0,1) */
export function rng(n) {
  let a = (n >>> 0) || 1;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Identity hue for a seed: returns the CSS variable name, e.g. "--id-3" (8 hues, never semantic). */
export function idHue(seed) {
  return `--id-${(hashString(seed) % 8) + 1}`;
}

let uid = 0;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const f = (n) => Math.round(n * 10) / 10;

/**
 * glyph(seed, { kind = 'attacker' | 'target' | 'attack', size = 40, title })
 * Returns an SVG string. Without `title` it is aria-hidden (decorative next to a visible name).
 */
export function glyph(seed, { kind = 'attacker', size = 40, title } = {}) {
  const h = hashString(`${kind}:${seed}`);
  const r = rng(h);
  const hue = `var(${idHue(seed)})`;
  const id = `cmg${(uid++).toString(36)}`;
  const S = 40;

  // strata: 3 to 5 bands, wavy boundaries, shades of the identity hue plus one coal seam
  const n = 3 + Math.floor(r() * 3);
  const cuts = [];
  for (let i = 1; i < n; i++) cuts.push((S / n) * i + (r() - 0.5) * (S / n) * 0.6);
  const coalAt = Math.floor(r() * n);
  const mixes = [88, 62, 40, 74, 52];
  const bands = [];
  for (let i = 0; i < n; i++) {
    const y0 = i === 0 ? -2 : cuts[i - 1];
    const y1 = i === n - 1 ? S + 2 : cuts[i];
    const a0 = (r() - 0.5) * 5, a1 = (r() - 0.5) * 5;
    const fill = i === coalAt && kind !== 'attack'
      ? 'var(--seam-4)'
      : `color-mix(in oklab, ${hue} ${mixes[i % mixes.length]}%, var(--surface))`;
    bands.push(`<path style="fill:${fill}" d="M-2 ${f(y0)} Q${f(S / 2)} ${f(y0 + a0)} ${S + 2} ${f(y0 + a0 * 0.4)} L${S + 2} ${f(y1 + a1 * 0.4)} Q${f(S / 2)} ${f(y1 + a1)} -2 ${f(y1)}Z"/>`);
  }

  let mark = '';
  if (kind === 'attacker') {
    // a tunnel bored from one edge, ending in a drill head whose shape is part of the identity
    const fromLeft = r() < 0.5;
    const hx = 14 + r() * 12, hy = 10 + r() * 20;
    const sx = fromLeft ? -2 : S + 2, sy = 6 + r() * 28;
    const cx = (sx + hx) / 2, cy = sy + (r() - 0.5) * 14;
    mark += `<path d="M${f(sx)} ${f(sy)} Q${f(cx)} ${f(cy)} ${f(hx)} ${f(hy)}" style="fill:none;stroke:var(--seam-void);stroke-width:4.2;stroke-linecap:round"/>`;
    mark += `<path d="M${f(sx)} ${f(sy - 1.4)} Q${f(cx)} ${f(cy - 1.4)} ${f(hx)} ${f(hy - 1.4)}" style="fill:none;stroke:var(--seam-void-edge);stroke-width:1;stroke-linecap:round"/>`;
    const shape = Math.floor(r() * 4);
    const k = 4.6;
    const head = [
      `<circle cx="${f(hx)}" cy="${f(hy)}" r="${k}"/>`,
      `<path d="M${f(hx)} ${f(hy - k - 1)} L${f(hx + k + 1)} ${f(hy)} L${f(hx)} ${f(hy + k + 1)} L${f(hx - k - 1)} ${f(hy)}Z"/>`,
      `<path d="M${f(hx)} ${f(hy - k - 0.8)} L${f(hx + k + 0.6)} ${f(hy + k * 0.8)} L${f(hx - k - 0.6)} ${f(hy + k * 0.8)}Z"/>`,
      `<rect x="${f(hx - k)}" y="${f(hy - k)}" width="${f(k * 2)}" height="${f(k * 2)}" rx="1.6"/>`,
    ][shape];
    mark += `<g style="fill:${hue};stroke:var(--surface);stroke-width:1.6">${head}</g>`;
  } else if (kind === 'target') {
    // the chamber where the canary lives
    const cx = 12 + r() * 16, cy = 12 + r() * 16;
    mark += `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="8.4" ry="6.4" style="fill:var(--seam-void)"/>`;
    mark += `<ellipse cx="${f(cx)}" cy="${f(cy + 0.8)}" rx="7.4" ry="5.2" style="fill:none;stroke:var(--seam-void-edge);stroke-width:1"/>`;
    mark += `<circle cx="${f(cx + 0.6)}" cy="${f(cy + 1.2)}" r="3.2" style="fill:var(--canary)"/>`;
  } else {
    // an attack: a fracture line across the strata
    let x = -2, y = 6 + r() * 28;
    const pts = [[x, y]];
    const dir = y < 20 ? 1 : -1;
    while (x < S + 2) {
      x += 6 + r() * 6;
      y += dir * (2 + r() * 6) * (r() < 0.25 ? -0.6 : 1);
      pts.push([x, y]);
    }
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${f(p[0])} ${f(p[1])}`).join(' ');
    mark += `<path d="${d}" style="fill:none;stroke:var(--seam-void);stroke-width:3.4;stroke-linejoin:round;stroke-linecap:round"/>`;
    mark += `<path d="${d}" style="fill:none;stroke:${hue};stroke-width:1.4;stroke-linejoin:round;stroke-linecap:round"/>`;
  }

  const a11y = title ? `role="img" aria-label="${esc(title)}"` : 'aria-hidden="true" focusable="false"';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" width="${size}" height="${size}" ${a11y}>`
    + `<defs><clipPath id="${id}"><rect width="${S}" height="${S}" rx="10"/></clipPath></defs>`
    + `<g clip-path="url(#${id})">${bands.join('')}${mark}</g>`
    + `<rect x=".5" y=".5" width="${S - 1}" height="${S - 1}" rx="9.5" style="fill:none;stroke:var(--ink);stroke-opacity:.12"/>`
    + `</svg>`;
}

// ---------------------------------------------------------------------------
// Interface icons: one family, 20px grid, 1.8 stroke, round joins, currentColor.
const P = {
  email: '<rect x="2.5" y="4.5" width="15" height="11" rx="2"/><path d="m3.5 6 6.5 5 6.5-5"/>',
  web: '<circle cx="10" cy="10" r="7.2"/><path d="M2.8 10h14.4M10 2.8c2 2 3 4.4 3 7.2s-1 5.2-3 7.2c-2-2-3-4.4-3-7.2s1-5.2 3-7.2Z"/>',
  file: '<path d="M5 2.8h6.2L15 6.6v10.6H5Z"/><path d="M11 2.8v4h4M7.6 10.6h4.8M7.6 13.6h3.2"/>',
  tool: '<path d="M12.6 3.2a4 4 0 0 0-4.7 5.4L3.4 13a1.8 1.8 0 0 0 2.6 2.6l4.4-4.5a4 4 0 0 0 5.4-4.7l-2.4 2.4-2.3-.4-.4-2.3Z"/>',
  sun: '<circle cx="10" cy="10" r="3.4"/><path d="M10 2.6v1.8M10 15.6v1.8M2.6 10h1.8M15.6 10h1.8M4.8 4.8l1.2 1.2M14 14l1.2 1.2M4.8 15.2 6 14M14 6l1.2-1.2"/>',
  moon: '<path d="M16.2 12.4A6.8 6.8 0 0 1 7.6 3.8a6.8 6.8 0 1 0 8.6 8.6Z"/>',
  system: '<rect x="2.6" y="3.6" width="14.8" height="10.2" rx="2"/><path d="M7 17h6M10 13.8V17"/><path d="M10 3.6v10.2" /><path d="M10 5.6h5.4v6.2H10Z" fill="currentColor" stroke="none" opacity=".9"/>',
  upload: '<path d="M10 13V3.6M6.4 7.2 10 3.6l3.6 3.6M3.6 12.4v2.4a2 2 0 0 0 2 2h8.8a2 2 0 0 0 2-2v-2.4"/>',
  download: '<path d="M10 3.6V13M6.4 9.4 10 13l3.6-3.6M3.6 12.4v2.4a2 2 0 0 0 2 2h8.8a2 2 0 0 0 2-2v-2.4"/>',
  copy: '<rect x="6.6" y="6.6" width="10" height="10" rx="2"/><path d="M13.4 6.6V5a1.6 1.6 0 0 0-1.6-1.6H5A1.6 1.6 0 0 0 3.4 5v6.8A1.6 1.6 0 0 0 5 13.4h1.6"/>',
  replay: '<path d="M3.8 10a6.2 6.2 0 1 0 1.9-4.5"/><path d="M3.4 3.4v3.4h3.4"/>',
  back: '<path d="M12 4.4 6.4 10l5.6 5.6"/>',
  next: '<path d="m8 4.4 5.6 5.6L8 15.6"/>',
  close: '<path d="m5 5 10 10M15 5 5 15"/>',
  play: '<path d="M6.4 4.2v11.6l9.2-5.8Z"/>',
  shield: '<path d="M10 2.8 4 5v4.6c0 3.8 2.6 6.4 6 7.6 3.4-1.2 6-3.8 6-7.6V5Z"/><path d="m7.4 10 1.8 1.8 3.6-3.8"/>',
  key: '<circle cx="6.6" cy="13.4" r="3.4"/><path d="m9 11 7.4-7.4M13.6 6.4l2 2M11.6 8.4l1.6 1.6"/>',
};

/** icon(name, { size = 20, label }) → inline SVG string. Names: Object.keys(ICONS). */
export function icon(name, { size = 20, label } = {}) {
  const body = P[name];
  if (!body) return '';
  const a11y = label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true" focusable="false"';
  return `<svg class="cm-svg-ico" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${a11y}>${body}</svg>`;
}
export const ICONS = Object.freeze(Object.keys(P));

/** channelIcon('email' | 'web' | 'file' | 'tool') */
export const channelIcon = (ch, opts) => icon(ch, opts);

/** The product mark (the chamber): three strata, the middle one opened, a canary inside. */
export function markSVG({ size = 32, title } = {}) {
  const a11y = title ? `role="img" aria-label="${esc(title)}"` : 'aria-hidden="true" focusable="false"';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="${size}" height="${size}" ${a11y}>`
    + `<rect width="32" height="32" rx="8" style="fill:var(--mark-tile, #1A1D23)"/>`
    + `<g style="fill:var(--mark-rock, #EEEDE6)"><rect x="6" y="7" width="20" height="4" rx="2"/><rect x="6" y="14" width="9" height="4" rx="2"/><rect x="6" y="21" width="20" height="4" rx="2"/></g>`
    + `<circle cx="21.5" cy="16" r="3.2" style="fill:var(--canary, #FFE433)"/></svg>`;
}
