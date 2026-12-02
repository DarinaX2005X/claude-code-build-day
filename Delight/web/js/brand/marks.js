// Thaw marks and glyphs. All strokes use currentColor; the live part uses var(--live).

/** The mark: printed dots thawing into a live stroke. */
export function markSVG({ size = 30, title = "" } = {}) {
  const t = title ? `<title>${title}</title>` : "";
  return `<svg viewBox="0 0 32 32" width="${size}" height="${size}" fill="none" ${title ? 'role="img"' : 'aria-hidden="true"'}>${t}
  <circle cx="4.5" cy="24" r="2.1" stroke="currentColor" stroke-width="1.6"/>
  <circle cx="10.5" cy="15.5" r="2.1" stroke="currentColor" stroke-width="1.6"/>
  <path class="mark-live" d="M12.4 13.2C15.2 9 18 6.6 21 7.4c3.4 1 4.4 6.5 6.6 12.6" stroke="var(--live)" stroke-width="3.2" stroke-linecap="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="0"/>
  <path d="M27.6 20c.6 1.7 1.3 3.2 2 4.4" stroke="var(--live)" stroke-width="3.2" stroke-linecap="round" opacity=".55"/>
</svg>`;
}

/** Status glyph: a live curve vs three printed markers.
 *  reproduced: passes through all; partial: misses one; failed: runs away. */
export function statusGlyph(status) {
  const marks = `<circle cx="4" cy="11" r="1.9"/><circle cx="11" cy="5" r="1.9"/><circle cx="18" cy="10" r="1.9"/>`;
  const paths = {
    reproduced: "M1.5 13C4 10 7 4.5 11 4.5S16 8 20.5 11.5",
    partial: "M1.5 12.5C5 9.5 8 7.5 11 7.8S16 10.5 20.5 13.5",
    failed: "M1.5 6C6 6.5 9 13 13 13.5S18 12.5 20.5 14.5",
    saved: "M1.5 13C4 10 7 4.5 11 4.5S16 8 20.5 11.5",
  };
  const d = paths[status] || paths.saved;
  return `<svg viewBox="0 0 22 16" width="22" height="16" fill="none" aria-hidden="true">
  <g stroke="currentColor" stroke-width="1.3" opacity=".7">${marks}</g>
  <path d="${d}" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
</svg>`;
}

/** Theme icons: a page, blank (light), inked (dark), half inked (system). */
export function themeIcon(mode) {
  const page = `<path d="M6 3.5h8.5L18.5 7.5V20a.5.5 0 0 1-.5.5H6a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>`;
  const lines = `<path d="M8.5 10.5h7M8.5 13.5h7M8.5 16.5h4.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>`;
  let fill = "";
  if (mode === "dark") fill = `<path d="M6 3.5h8.5L18.5 7.5V20a.5.5 0 0 1-.5.5H6a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5Z" fill="currentColor"/><path d="M8.5 10.5h7M8.5 13.5h7M8.5 16.5h4.5" stroke="var(--sheet)" stroke-width="1.4" stroke-linecap="round"/>`;
  if (mode === "system") fill = `<path d="M12 3.5h2.5L18.5 7.5V20a.5.5 0 0 1-.5.5h-6Z" fill="currentColor"/>`;
  return `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true">${page}${mode === "dark" ? "" : lines}${fill}</svg>`;
}

/** Small upload / document glyph for the PDF drop. */
export function pdfGlyph() {
  return `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true"><path d="M6 3.5h8.5L18.5 7.5V20a.5.5 0 0 1-.5.5H6a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M14.5 3.5v4h4" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M8.5 16c1.5-2.5 2.5-5 4-5s1.8 2.3 3 3" stroke="var(--live)" stroke-width="1.8" stroke-linecap="round"/></svg>`;
}
