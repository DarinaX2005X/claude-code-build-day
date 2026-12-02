// Tiny DOM helpers. Data only ever enters the page through textContent and attributes.
// svg() is for trusted kit strings (glyph(), icon(), ILLUSTRATIONS) and nothing else.

/** h('div', { class: 'x', 'data-id': 1, on: { click: fn } }, 'text', childNode, [more]) */
export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'on') for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
      else if (k === 'style') el.style.cssText = v;
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, String(v));
    }
  }
  append(el, kids);
  return el;
}

export function append(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k === undefined || k === null || k === false) continue;
    el.append(k.nodeType ? k : document.createTextNode(String(k)));
  }
  return el;
}

/** Wraps a trusted SVG string from the kit. */
export function svg(markup, cls = '', size) {
  const s = document.createElement('span');
  s.className = `cm-glyph ${cls}`.trim();
  if (size) s.style.cssText = `width:${size}px;height:${size}px`;
  s.innerHTML = markup; // trusted: kit generators only, never run data
  return s;
}

export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = h('textarea', { 'aria-hidden': 'true', tabindex: '-1', style: 'position:fixed;left:-9999px;top:0' });
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.parentNode?.removeChild(ta);
      return ok;
    } catch { return false; }
  }
}

export function downloadJSON(filename, obj) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.parentNode?.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
