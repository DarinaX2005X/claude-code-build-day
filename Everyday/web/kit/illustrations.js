// Tieout drawings: the logo and the state illustrations, drawn from the product's own matter (a sheet of
// cells with thickness, lit from the top left, standing on the paper). They take colours from the theme
// tokens through the .ill-* classes in components.css, so they change with the theme.
//
//   import { ill, logo } from '/kit/illustrations.js';
//   el.innerHTML = ill.empty();      // empty | error | notFound | unsupported | noFormulas | drop
//   header.innerHTML = logo();       // inline logo, ink wordmark + green mark; logo({ mark: true }) for the mark alone

const WORDMARK = 'M254 10Q169 10 128 -31Q87 -72 87 -155V-614L229 -673V-154Q229 -128 244 -115Q258 -101 289 -101Q301 -101 311 -104Q321 -106 331 -110V-3Q320 4 299 7Q279 10 254 10ZM11 -400V-510H328V-400Z M390 0V-510H532V0ZM386 -575V-727H535V-575Z M822 10Q753 10 701 -24Q649 -57 620 -117Q592 -177 592 -256Q592 -337 621 -396Q650 -455 702 -487Q754 -520 824 -520Q891 -520 939 -490Q986 -459 1011 -403Q1037 -347 1037 -268Q1037 -253 1036 -240Q1035 -228 1033 -217H677V-310H934L907 -283Q907 -354 885 -385Q863 -417 823 -417Q780 -417 757 -378Q734 -339 734 -255Q734 -171 756 -132Q779 -93 825 -93Q854 -93 872 -109Q891 -125 898 -158H1027Q1010 -83 959 -36Q908 10 822 10Z M1302 10Q1232 10 1179 -23Q1126 -56 1097 -117Q1068 -177 1068 -257Q1068 -337 1097 -396Q1126 -455 1179 -488Q1232 -520 1302 -520Q1373 -520 1425 -488Q1478 -455 1507 -396Q1536 -337 1536 -257Q1536 -177 1507 -117Q1478 -56 1425 -23Q1372 10 1302 10ZM1302 -101Q1327 -101 1347 -117Q1366 -134 1378 -168Q1389 -202 1389 -257Q1389 -337 1365 -373Q1340 -409 1302 -409Q1264 -409 1239 -373Q1214 -337 1214 -257Q1214 -202 1226 -168Q1237 -134 1257 -117Q1277 -101 1302 -101Z M1723 10Q1683 10 1653 -7Q1623 -25 1608 -56Q1592 -88 1592 -131V-510H1734V-164Q1734 -134 1748 -119Q1762 -103 1787 -103Q1811 -103 1828 -116Q1844 -128 1854 -148Q1864 -169 1864 -194L1880 -104Q1859 -51 1819 -20Q1779 10 1723 10ZM1868 0V-104H1864V-510H2006V0Z M2299 10Q2214 10 2173 -31Q2132 -72 2132 -155V-614L2274 -673V-154Q2274 -128 2289 -115Q2303 -101 2334 -101Q2346 -101 2356 -104Q2366 -106 2376 -110V-3Q2365 4 2344 7Q2324 10 2299 10ZM2056 -400V-510H2373V-400Z';
const MARK = '<rect x="0" y="-510" width="143" height="170" rx="26"/><rect x="183.5" y="-510" width="143" height="170" rx="26"/><rect x="367" y="-510" width="143" height="170" rx="26"/><rect x="0" y="-170" width="510" height="170" rx="26"/>';

/** Inline logo. Colours follow the theme (mark: --brand, wordmark: --ink). */
export function logo({ mark = false, title = 'Tieout' } = {}) {
  if (mark) return `<svg class="logo logo--mark" viewBox="-60 -570 630 630" role="img" aria-label="${title}"><g class="ill-brand">${MARK}</g></svg>`;
  return `<svg class="logo" viewBox="-20 -760 3095 800" role="img" aria-label="${title}"><g class="ill-brand">${MARK}</g><path class="ill-ink" transform="translate(660 0)" d="${WORDMARK}"/></svg>`;
}

// ---------- the sheet object ----------
// A sheet 172 x 118 at (x, y) with a header row, a row-number column and a grid of cells.
const C = { cols: 5, rows: 6, cw: 31, rh: 15, hx: 17, hy: 15 }; // cell width, row height, header widths
function sheet(x, y, { tilt = 0, id = 's' } = {}) {
  const w = C.hx + C.cols * C.cw, h = C.hy + C.rows * C.rh;
  let grid = '';
  for (let c = 0; c <= C.cols; c++) grid += `M${x + C.hx + c * C.cw} ${y}v${h}`;
  for (let r = 0; r <= C.rows; r++) grid += `M${x} ${y + C.hy + r * C.rh}h${w}`;
  return {
    w, h,
    cell: (c, r) => ({ x: x + C.hx + c * C.cw, y: y + C.hy + r * C.rh, w: C.cw, h: C.rh }),
    svg: `<g transform="rotate(${tilt} ${x + w / 2} ${y + h / 2})">
      <rect class="ill-side" x="${x + 4}" y="${y + 5}" width="${w}" height="${h}" rx="7"/>
      <rect class="ill-sheet" x="${x}" y="${y}" width="${w}" height="${h}" rx="7"/>
      <clipPath id="${id}-clip"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="7"/></clipPath>
      <g clip-path="url(#${id}-clip)">
        <rect class="ill-head" x="${x}" y="${y}" width="${w}" height="${C.hy}"/>
        <rect class="ill-head" x="${x}" y="${y}" width="${C.hx}" height="${h}"/>
        <path class="ill-grid" d="${grid}"/>
      </g>
      <rect class="ill-edge" x="${x}" y="${y}" width="${w}" height="${h}" rx="7"/>
    </g>`,
  };
}
const shadow = (cx, cy, rx) => `<ellipse class="ill-shadow" cx="${cx}" cy="${cy}" rx="${rx}" ry="6"/><ellipse class="ill-shadow" cx="${cx}" cy="${cy}" rx="${rx * 0.7}" ry="3"/>`;
const wrap = (body, label) => `<svg viewBox="0 0 240 168" role="img" aria-label="${label}">${body}</svg>`;
const bar = (cell, frac, cls = 'ill-value') => `<rect class="${cls}" x="${cell.x + cell.w - 4 - (cell.w - 9) * frac}" y="${cell.y + 6}" width="${(cell.w - 9) * frac}" height="3.5" rx="1.75"/>`;
const selected = (cell, cls = 'ill-select') => `<rect class="${cls}" x="${cell.x - 0.5}" y="${cell.y - 0.5}" width="${cell.w + 1}" height="${cell.h + 1}" rx="1.5"/><rect class="${cls}-handle" x="${cell.x + cell.w - 2.5}" y="${cell.y + cell.h - 2.5}" width="5" height="5"/>`;
const text = (x, y, t, cls) => `<text class="${cls}" x="${x}" y="${y}">${t}</text>`;

export const ill = {
  /** Nothing here yet: an empty sheet with the cell cursor waiting in A1, a file arriving from above. */
  empty() {
    const s = sheet(34, 40, { id: 'em' });
    const a1 = s.cell(0, 0);
    return wrap(`${shadow(122, 160, 92)}${s.svg}${selected(a1)}
      <g class="ill-float"><rect class="ill-side" x="157" y="10" width="44" height="34" rx="5"/><rect class="ill-file" x="153" y="6" width="44" height="34" rx="5"/>
      <path class="ill-grid-strong" d="M153 17h44M153 28h44M168 6v34M183 6v34"/></g>
      <path class="ill-arrow" d="M175 47v10m-4-4 4 4 4-4"/>`, 'An empty sheet waiting for a file');
  },
  /** Something failed: a cell holds #REF! and the sheet is cracked through it. */
  error() {
    const s = sheet(34, 30, { id: 'er' });
    const c = s.cell(2, 2), c2 = s.cell(3, 4);
    return wrap(`${shadow(122, 152, 92)}${s.svg}
      <rect class="ill-miss-fill" x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}"/>${selected(c, 'ill-miss')}
      ${text(c.x + 3, c.y + 11, '#REF!', 'ill-miss-text')}
      ${bar(s.cell(0, 1), .7)}${bar(s.cell(1, 3), .5)}${bar(c2, .8)}${bar(s.cell(4, 0), .6)}
      <path class="ill-crack" d="M${c.x + c.w / 2} ${c.y + c.h}l-6 14 9 9-7 13 6 12"/>
      <path class="ill-crack" d="M${c.x + c.w / 2} ${c.y}l5-10-7-8 4-9"/>`, 'A broken cell in a cracked sheet');
  },
  /** Not found: a lookup leaves its cell, runs along the row and finds nothing: #N/A. */
  notFound() {
    const s = sheet(34, 30, { id: 'nf' });
    const from = s.cell(0, 3), to = s.cell(4, 3);
    return wrap(`${shadow(122, 152, 92)}${s.svg}
      ${bar(s.cell(0, 0), .6)}${bar(s.cell(0, 1), .8)}${bar(s.cell(0, 2), .5)}${selected(from)}
      <path class="ill-trace" d="M${from.x + from.w} ${from.y + from.h / 2}H${to.x - 3}"/>
      <path class="ill-trace-head" d="M${to.x - 7} ${to.y + 3.5}l4 4-4 4"/>
      <rect class="ill-quiet-fill" x="${to.x}" y="${to.y}" width="${to.w}" height="${to.h}"/>
      ${text(to.x + 5, to.y + 11, '#N/A', 'ill-quiet-text')}`, 'A lookup that finds no match');
  },
  /** Unsupported file: a text document arrives where a sheet should be; its lines do not fall into cells. */
  unsupported() {
    const s = sheet(20, 46, { id: 'us' });
    return wrap(`${shadow(120, 160, 100)}<g opacity=".55">${s.svg}</g>
      <g transform="rotate(7 160 80)">
        <path class="ill-side" d="M126 32h52l18 18v80h-70z" transform="translate(4 5)"/>
        <path class="ill-file" d="M126 32h52l18 18v80h-70z"/>
        <path class="ill-fold" d="M178 32v18h18"/>
        <path class="ill-lines" d="M136 62h48M136 72h40M136 82h48M136 92h30M136 102h44M136 112h36"/>
      </g>
      <g class="ill-badge"><rect x="110" y="118" width="24" height="24" rx="5"/><path d="M117 125l10 10m0-10-10 10"/></g>`, 'A document that is not a spreadsheet');
  },
  /** No formulas: every cell is a typed number; the formula bar above is empty. */
  noFormulas() {
    const s = sheet(34, 46, { id: 'nfm' });
    let vals = '';
    const f = [.8, .5, .7, .6, .9, .4, .7, .55, .8, .65, .5, .75];
    let k = 0;
    for (let r = 0; r < 6; r++) for (let c = 0; c < 5; c++) if ((r + c) % 2 === 0 || r < 2) vals += bar(s.cell(c, r), f[k++ % f.length]);
    return wrap(`${shadow(122, 166, 92)}
      <rect class="ill-side" x="38" y="16" width="${s.w}" height="20" rx="5"/><rect class="ill-sheet" x="34" y="12" width="${s.w}" height="20" rx="5"/><rect class="ill-edge" x="34" y="12" width="${s.w}" height="20" rx="5"/>
      ${text(42, 26, 'fx', 'ill-fx')}<path class="ill-grid-strong" d="M60 15v14"/><rect class="ill-caret" x="67" y="16.5" width="1.6" height="11"/>
      ${s.svg}${vals}`, 'A sheet of typed numbers with no formulas');
  },
  /** For the drop zone: a sheet with the selection frame, rising slightly when a file is over the zone. */
  drop() {
    return `<svg viewBox="0 0 120 84" aria-hidden="true">
      <ellipse class="ill-shadow" cx="60" cy="79" rx="44" ry="4"/>
      <rect class="ill-side" x="17" y="11" width="90" height="64" rx="6"/>
      <rect class="ill-sheet" x="13" y="7" width="90" height="64" rx="6"/>
      <path class="ill-head" d="M19 7h78a6 6 0 016 6v1H13v-1a6 6 0 016-6z"/>
      <path class="ill-grid" d="M13 14h90M13 25h90M13 36h90M13 47h90M13 58h90M25 7v64M51 7v64M77 7v64"/>
      <rect class="ill-edge" x="13" y="7" width="90" height="64" rx="6"/>
      <rect class="ill-select" x="50.5" y="35.5" width="27" height="12" rx="1.5"/><rect class="ill-select-handle" x="75" y="45" width="5" height="5"/>
    </svg>`;
  },
};
