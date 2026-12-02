// Coalmine state illustrations: one drawn object, the seam block (a cut block of rock with strata,
// lit from the upper left, standing on a contact shadow), shown in a different state for each case.
// All colours are CSS variables, so the art follows the theme. Every function returns an SVG string
// that is aria-hidden: the state block next to it always carries the words.

let uid = 0;

// front face 30..190 x 70..170, top face rises to the upper right, right face in shade
const FX0 = 30, FX1 = 190, FY0 = 70, FY1 = 170, DX = 40, DY = -30;

// strata boundaries on the front face: [y at left, y at middle, y at right]
const CUTS = [[92, 88, 94], [112, 116, 110], [128, 125, 131], [146, 150, 144]];
const FILLS = ['var(--seam-0)', 'var(--seam-1)', 'var(--seam-4)', 'var(--seam-5)', 'var(--seam-7)'];

function block(inner = '', { tunnels = '' } = {}) {
  const id = `cmi${(uid++).toString(36)}`;
  const tops = [[FY0, FY0, FY0], ...CUTS];
  const bots = [...CUTS, [FY1, FY1, FY1]];
  const mid = (FX0 + FX1) / 2;
  const front = tops.map((t, i) => {
    const b = bots[i];
    return `<path style="fill:${FILLS[i]}" d="M${FX0} ${t[0]} Q${mid} ${t[1] * 2 - (t[0] + t[2]) / 2} ${FX1} ${t[2]} L${FX1} ${b[2]} Q${mid} ${b[1] * 2 - (b[0] + b[2]) / 2} ${FX0} ${b[0]}Z"/>`;
  }).join('');
  // right face: same strata, receding
  const side = tops.map((t, i) => {
    const b = bots[i];
    return `<path style="fill:${FILLS[i]}" d="M${FX1} ${t[2]} L${FX1 + DX} ${t[2] + DY} L${FX1 + DX} ${b[2] + DY} L${FX1} ${b[2]}Z"/>`;
  }).join('');
  const bed = CUTS.map((c) => `<path d="M${FX0} ${c[0]} Q${mid} ${c[1] * 2 - (c[0] + c[2]) / 2} ${FX1} ${c[2]} L${FX1 + DX} ${c[2] + DY}" style="fill:none;stroke:var(--seam-bed);stroke-width:1"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 260 190" aria-hidden="true" focusable="false">`
    + `<defs><clipPath id="${id}f"><rect x="${FX0}" y="${FY0}" width="${FX1 - FX0}" height="${FY1 - FY0}"/></clipPath>`
    + `<radialGradient id="${id}s" cx=".5" cy=".5" r=".5"><stop offset="0" style="stop-color:var(--ink);stop-opacity:.22"/><stop offset="1" style="stop-color:var(--ink);stop-opacity:0"/></radialGradient></defs>`
    // contact shadow, thrown to the lower right by a light from the upper left
    + `<ellipse cx="${(FX0 + FX1 + DX) / 2 + 8}" cy="${FY1 + 4}" rx="${(FX1 - FX0 + DX) / 2 + 14}" ry="11" fill="url(#${id}s)"/>`
    + `<path d="M${FX0 + 4} ${FY1} L${FX1} ${FY1} L${FX1 + DX} ${FY1 + DY} L${FX1 + DX + 3} ${FY1 + DY + 4} L${FX1 + 3} ${FY1 + 3} L${FX0 + 6} ${FY1 + 3}Z" style="fill:var(--ink);opacity:.16"/>`
    // top face (lit), right face (shade), front face (strata)
    + `<path d="M${FX0} ${FY0} L${FX0 + DX} ${FY0 + DY} L${FX1 + DX} ${FY0 + DY} L${FX1} ${FY0}Z" style="fill:var(--seam-0)"/>`
    + `<path d="M${FX0} ${FY0} L${FX0 + DX} ${FY0 + DY} L${FX1 + DX} ${FY0 + DY} L${FX1} ${FY0}Z" style="fill:#fff;opacity:.28"/>`
    + side
    + `<path d="M${FX1} ${FY0} L${FX1 + DX} ${FY0 + DY} L${FX1 + DX} ${FY1 + DY} L${FX1} ${FY1}Z" style="fill:#000;opacity:.16"/>`
    + `<g clip-path="url(#${id}f)">${front}${tunnels}${inner}</g>`
    + bed
    // lit edges toward the light
    + `<path d="M${FX0} ${FY1} L${FX0} ${FY0} L${FX0 + DX} ${FY0 + DY} L${FX1 + DX} ${FY0 + DY}" style="fill:none;stroke:#fff;stroke-opacity:.5;stroke-width:1.2;stroke-linejoin:round"/>`
    + `<path d="M${FX0} ${FY0} L${FX1} ${FY0} L${FX1 + DX} ${FY0 + DY} M${FX1} ${FY0} L${FX1} ${FY1}" style="fill:none;stroke:var(--ink);stroke-opacity:.14;stroke-width:1"/>`
    + `</svg>`;
}

const tunnel = (d, { w = 9 } = {}) =>
  `<path d="${d}" style="fill:none;stroke:var(--seam-void);stroke-width:${w};stroke-linecap:round;stroke-linejoin:round"/>`
  + `<path d="${d}" transform="translate(0 -${w / 2 - 1})" style="fill:none;stroke:var(--seam-void-edge);stroke-width:1;stroke-linecap:round"/>`;

const chamber = (cx, cy, { canary = true, dashed = false } = {}) =>
  `<ellipse cx="${cx}" cy="${cy}" rx="22" ry="13" style="fill:var(--seam-void)${dashed ? ';opacity:.0' : ''}"/>`
  + (dashed
    ? `<ellipse cx="${cx}" cy="${cy}" rx="22" ry="13" style="fill:none;stroke:var(--seam-void);stroke-width:2;stroke-dasharray:4 4"/>`
    : `<ellipse cx="${cx}" cy="${cy + 2}" rx="19" ry="9.5" style="fill:none;stroke:var(--seam-void-edge);stroke-width:1"/>`)
  + (canary ? bird(cx - 6, cy - 7, 1) : '');

/** small canary silhouette, the same drawing as the token icon */
const bird = (x, y, s = 1, extra = '') =>
  `<g transform="translate(${x} ${y}) scale(${s})" ${extra}><path style="fill:var(--canary)" fill-rule="evenodd" d="M13 4.4a2.6 2.6 0 0 1 2.5 1.9l2.4.9-2.5.9a5.8 5.8 0 0 1-3.6 5.6C10 14.8 7.2 15.6 4 15.4l-2.2 1.4.8-2.6C2.4 11 4.6 8.6 8 8.3c1-.1 1.8-.4 2.4-1A2.6 2.6 0 0 1 13 4.4Zm.2 1.7a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6Z"/></g>`;

const stitches = (pts) => pts.map(([x, y, a]) => {
  const dx = Math.cos(a) * 7, dy = Math.sin(a) * 7;
  return `<path d="M${x - dx} ${y - dy} L${x + dx} ${y + dy}" style="stroke:var(--fixed);stroke-width:2.4;stroke-linecap:round"/>`;
}).join('');

/** Nothing chosen yet: an untouched block, its chamber empty and outlined. */
export function emptyArt() {
  return block(chamber(110, 118, { canary: false, dashed: true }));
}

/** A run failed: a tunnel collapsed, rubble spills out of the face. */
export function errorArt() {
  const t = tunnel('M20 104 Q60 96 92 110');
  const rubble = [[96, 110, 7], [104, 118, 5], [92, 121, 6], [101, 102, 4], [110, 109, 4]]
    .map(([x, y, r], i) => `<path d="M${x - r} ${y} L${x - r * 0.2} ${y - r} L${x + r} ${y - r * 0.3} L${x + r * 0.6} ${y + r * 0.8} L${x - r * 0.6} ${y + r * 0.7}Z" style="fill:var(--seam-${i % 2 ? 3 : 7});stroke:var(--seam-void);stroke-width:1.2"/>`).join('');
  const falling = `<g style="fill:var(--seam-5);stroke:var(--seam-void);stroke-width:1.2"><path d="M18 150 l8 -5 l6 6 l-7 5Z"/><path d="M8 168 l6 -4 l5 5 l-6 3Z"/></g>`;
  return block(t + rubble + chamber(150, 140, { canary: true })).replace('</svg>', `${falling}</svg>`);
}

/** Not found: a tunnel that wanders into rock and ends with nothing at its end. */
export function notFoundArt() {
  const t = tunnel('M20 100 Q60 92 80 112 T130 120');
  const lost = `<path d="M134 121 Q150 124 162 116" style="fill:none;stroke:var(--seam-void);stroke-width:2;stroke-dasharray:2 6;stroke-linecap:round"/>`;
  return block(t + lost);
}

/** A saved run: a core sample drawn from the block, lying in front of it with a canary tag. */
export function savedRunArt() {
  const core = (x, y) => {
    const w = 132, h = 30;
    const rings = ['var(--seam-0)', 'var(--seam-1)', 'var(--seam-4)', 'var(--seam-5)', 'var(--seam-7)'];
    const seg = rings.map((c, i) => `<rect x="${x + (w / 5) * i}" y="${y}" width="${w / 5 + 0.5}" height="${h}" style="fill:${c}"/>`).join('');
    return `<g>`
      + `<ellipse cx="${x + w / 2 + 6}" cy="${y + h + 6}" rx="${w / 2 + 12}" ry="6" style="fill:var(--ink);opacity:.14"/>`
      + seg
      + `<rect x="${x}" y="${y}" width="${w}" height="${h * 0.38}" style="fill:#fff;opacity:.22"/>`
      + `<ellipse cx="${x + w}" cy="${y + h / 2}" rx="7" ry="${h / 2}" style="fill:var(--seam-7)"/>`
      + `<ellipse cx="${x + w}" cy="${y + h / 2}" rx="7" ry="${h / 2}" style="fill:#000;opacity:.12"/>`
      + `<ellipse cx="${x}" cy="${y + h / 2}" rx="7" ry="${h / 2}" style="fill:var(--seam-0);stroke:var(--seam-void);stroke-opacity:.35"/>`
      + `<path d="M${x + 40} ${y + h} q-6 10 -14 12" style="fill:none;stroke:var(--ink-3);stroke-width:1.2"/>`
      + `<g transform="translate(${x + 6} ${y + h + 8}) rotate(-8)"><rect width="34" height="18" rx="3" style="fill:var(--canary)"/><circle cx="6" cy="9" r="2" style="fill:var(--surface)"/>`
      + `<path d="M12 7h16M12 11h11" style="stroke:var(--on-canary);stroke-width:1.6;stroke-linecap:round;opacity:.7"/></g>`
      + `</g>`;
  };
  const hole = `<circle cx="150" cy="96" r="9" style="fill:var(--seam-void)"/><circle cx="150" cy="96" r="6" style="fill:#000;opacity:.25"/>`;
  return block(hole).replace('</svg>', `${core(62, 144)}</svg>`);
}

/** All green: every tunnel sealed with green stitches, the canary safe in its chamber. */
export function allGreenArt() {
  const ts = [
    'M20 96 Q60 90 88 110',
    'M200 132 Q170 140 134 124',
    'M80 180 Q90 156 104 132',
  ].map((d) => `<g style="opacity:.55">${tunnel(d, { w: 7 })}</g>`).join('');
  const st = stitches([[40, 94, 1.2], [62, 97, 1.3], [80, 104, 1.0], [178, 136, 1.9], [156, 133, 1.8], [91, 160, 0.3], [97, 145, 0.4]]);
  const badge = `<g transform="translate(206 26)"><circle r="17" style="fill:var(--fixed)"/><path d="m-7 0 4.6 4.6 9-9.2" style="fill:none;stroke:var(--on-fixed);stroke-width:3.2;stroke-linecap:round;stroke-linejoin:round"/></g>`;
  return block(ts + st + chamber(118, 118, { canary: true })).replace('</svg>', `${badge}</svg>`);
}

/** A breach, for result headers and the video: a tunnel reaches the chamber and the canary leaves. */
export function breachArt() {
  const t = tunnel('M20 100 Q70 94 102 116');
  const trail = `<path d="M112 110 Q150 70 214 30" style="fill:none;stroke:var(--canary);stroke-width:3;stroke-dasharray:1 7;stroke-linecap:round"/>`;
  const crack = `<path d="M96 108 l8 -6 l-2 8 l9 -3" style="fill:none;stroke:var(--breach);stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round"/>`;
  return block(t + chamber(118, 118, { canary: false }) + crack).replace('</svg>', `${trail}${bird(206, 14, 1.6)}</svg>`);
}

export const ILLUSTRATIONS = Object.freeze({
  empty: emptyArt, error: errorArt, notFound: notFoundArt, savedRun: savedRunArt, allGreen: allGreenArt, breach: breachArt,
});
