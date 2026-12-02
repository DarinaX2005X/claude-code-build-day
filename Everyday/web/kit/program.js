// Render the generated program (plain JS source) with quiet syntax colour, line numbers and every sheet
// address in comments and strings turned into a cell reference link.
//
//   import { renderProgram } from '/kit/program.js';
//   renderProgram(preEl, run.program, { cellHref: (addr) => `#cell-${encodeURIComponent(addr)}`, highlight: [12, 13] });

const KW = new Set(['function', 'return', 'const', 'let', 'var', 'if', 'else', 'for', 'of', 'in', 'while', 'switch', 'case', 'break', 'default', 'new', 'true', 'false', 'null', 'undefined', 'typeof', 'throw']);
const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Sheet!A1, 'My sheet'!B2:C9, $A$1 style absolute refs
const CELL = /((?:'[^'\n]+'|[A-Za-z_][\w.]*)!\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?)/g;
const TOKEN = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`)|(\b\d[\d_]*(?:\.\d+)?(?:e[+-]?\d+)?\b)|([A-Za-z_$][\w$]*)(?=\s*\()|([A-Za-z_$][\w$]*)/g;

function linkCells(text, cellHref) {
  let out = '', last = 0;
  text.replace(CELL, (m, _g, idx) => {
    out += esc(text.slice(last, idx));
    const k = m.lastIndexOf('!');
    const inner = `<span class="cell-ref__sheet">${esc(m.slice(0, k + 1))}</span>${esc(m.slice(k + 1))}`;
    out += cellHref ? `<a class="cell-ref" href="${esc(cellHref(m))}" data-cell="${esc(m)}">${inner}</a>` : `<span class="cell-ref">${inner}</span>`;
    last = idx + m.length;
    return m;
  });
  return out + esc(text.slice(last));
}

export function programToHTML(src, { cellHref = null, highlight = [] } = {}) {
  let html = '', last = 0;
  String(src).replace(TOKEN, (m, com, str, num, call, id, idx) => {
    html += esc(src.slice(last, idx));
    if (com) html += `<span class="tk-c">${linkCells(com, cellHref)}</span>`;
    else if (str) html += `<span class="tk-s">${linkCells(str, cellHref)}</span>`;
    else if (num) html += `<span class="tk-n">${esc(num)}</span>`;
    else if (call) html += KW.has(call) ? `<span class="tk-k">${esc(call)}</span>` : `<span class="tk-f">${esc(call)}</span>`;
    else if (id) html += KW.has(id) ? `<span class="tk-k">${esc(id)}</span>` : esc(id);
    last = idx + m.length;
    return m;
  });
  html += esc(String(src).slice(last));
  // split into lines without breaking open spans: close and reopen spans at line ends
  const hl = new Set(highlight);
  const lines = []; let open = [];
  for (const raw of html.split('\n')) {
    const prefix = open.join('');
    const tags = raw.match(/<span[^>]*>|<\/span>/g) || [];
    for (const t of tags) t.startsWith('</') ? open.pop() : open.push(t);
    lines.push(prefix + raw + '</span>'.repeat(open.length));
  }
  return lines.map((l, i) => `<span class="ln"${hl.has(i + 1) ? ' data-hl' : ''}>${l}</span>`).join('');
}

export function renderProgram(pre, src, opts = {}) {
  pre.classList.add('program__code');
  pre.innerHTML = programToHTML(src, opts);
  if (opts.onCell) {
    const h = (e) => { const a = e.target.closest('a.cell-ref'); if (a) { e.preventDefault(); opts.onCell(a.dataset.cell, a); } };
    pre.addEventListener('click', h);
    return () => pre.removeEventListener('click', h);
  }
  return () => {};
}
