// Drawn states in the product's print world. Inline SVG, currentColor = paper ink,
// .live parts use var(--live). Size via .state__art (180×120).

const axes = `<path d="M22 14v88h146" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
<path d="M22 102v4M58 102v4M94 102v4M130 102v4M166 102v4M18 80h4M18 58h4M18 36h4" stroke="currentColor" stroke-width="1.2" opacity=".55"/>`;

/** Empty: a figure frame waiting for its curve. Printed markers, live ink not yet drawn. */
export function emptyArt() {
  return `<svg class="state__art" viewBox="0 0 180 120" fill="none" aria-hidden="true">
${axes}
<g stroke="currentColor" stroke-width="1.5">
  <circle cx="40" cy="92" r="3.4"/><circle cx="62" cy="70" r="3.4"/><circle cx="84" cy="44" r="3.4"/>
  <circle cx="106" cy="40" r="3.4"/><circle cx="128" cy="60" r="3.4"/><circle cx="150" cy="82" r="3.4"/>
</g>
<path class="live" d="M28 99c6-2 9-4 12-7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>
<path class="live" d="M44 88l2-2.4" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" opacity=".6"/>
<path class="live" d="M50 82.5l1.6-2" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" opacity=".35"/>
</svg>`;
}

/** Error: the live curve could not stay on the printed marks; the sheet is torn at the corner. */
export function errorArt() {
  return `<svg class="state__art" viewBox="0 0 180 120" fill="none" aria-hidden="true">
${axes}
<g stroke="currentColor" stroke-width="1.5">
  <circle cx="40" cy="92" r="3.4"/><circle cx="62" cy="70" r="3.4"/><circle cx="84" cy="44" r="3.4"/>
  <circle cx="106" cy="40" r="3.4"/><circle cx="128" cy="60" r="3.4"/><circle cx="150" cy="82" r="3.4"/>
</g>
<path d="M28 98c14-4 24-12 34-26 6-9 12-14 20-12" stroke="var(--live)" stroke-width="2.4" stroke-linecap="round"/>
<path d="M82 60c8 2 14 10 20 26 3 8 6 12 9 13" stroke="var(--fail)" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="1 5"/>
<path d="M150 14h18v18" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" opacity=".55"/>
<path d="M150 14l18 18" stroke="currentColor" stroke-width="1.5" opacity=".55"/>
</svg>`;
}

/** Not found: an empty plate where a figure should be, one marker fallen off the axis. */
export function notFoundArt() {
  return `<svg class="state__art" viewBox="0 0 180 120" fill="none" aria-hidden="true">
<rect x="26" y="10" width="128" height="86" rx="8" stroke="currentColor" stroke-width="1.5" stroke-dasharray="4 5"/>
<path d="M44 78h92" stroke="currentColor" stroke-width="1.3" opacity=".5"/>
<path class="live" d="M44 78c14 0 18-28 30-28s16 18 26 18 14-10 18-10" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" opacity=".25"/>
<circle cx="148" cy="110" r="3.6" stroke="currentColor" stroke-width="1.5"/>
<path d="M140 104c-4-3-6-7-6-11" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-dasharray="1 4"/>
</svg>`;
}

/** Composed state block. */
export function stateHTML({ art = "empty", title, text, actionHTML = "" }) {
  const a = art === "error" ? errorArt() : art === "notfound" ? notFoundArt() : emptyArt();
  return `<div class="state">${a}<h2>${title}</h2>${text ? `<p>${text}</p>` : ""}${actionHTML}</div>`;
}
