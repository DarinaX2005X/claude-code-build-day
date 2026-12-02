// A tiny, safe markdown for model-written text: **bold**, *italic*, `code`, paragraphs,
// "- " lists, and page references. Everything else is escaped; links are never made from
// model text. [p. 4] becomes a small ref linking to that page of the PDF; [FIG. 2] becomes
// a ref that jumps to the live figure on this page when the article rebuilt it.

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** "FIG. 4 (top, ...)" / "Figure 4" / "Fig 4" -> "fig 4" */
export function labelKey(s) {
  const m = String(s || "").toLowerCase().match(/(fig(?:ure)?|table|tab|eq(?:uation)?)\.?\s*([0-9]+[a-z]?|[ivxl]+)\b/);
  if (!m) return null;
  const kind = m[1].startsWith("fig") ? "fig" : m[1].startsWith("tab") ? "table" : "eq";
  return `${kind} ${m[2]}`;
}

export function pdfPage(ctx, page) {
  if (!ctx?.pdfBase || !Number.isFinite(Number(page))) return null;
  return `${ctx.pdfBase}#page=${Number(page)}`;
}

export function pageRef(ctx, page, text) {
  const href = pdfPage(ctx, page);
  const label = esc(text || `p. ${page}`);
  return href
    ? `<a class="ref" href="${esc(href)}" target="_blank" rel="noopener" title="Open page ${esc(page)} of the paper">${label}</a>`
    : `<span class="ref">${label}</span>`;
}

export function renderInline(text, ctx = {}) {
  let s = esc(text);
  const codes = [];
  s = s.replace(/`([^`\n]+)`/g, (_, c) => { codes.push(c); return `\u0000${codes.length - 1}\u0000`; });
  s = s.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^*\w])\*([^*\s][^*\n]*?)\*(?![*\w])/g, "$1<em>$2</em>");
  // [p. 4], [pp. 4-5], [page 4], [p. 4, Eq. 2]
  s = s.replace(/\[(?:pp?\.?|pages?)\s*(\d+)(?:\s*[–-]\s*(\d+))?([^\]]{0,40})\]/gi, (m, a, b, rest) => {
    const text = `p. ${a}${b ? `–${b}` : ""}${rest || ""}`;
    return pageRef(ctx, a, text.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">"));
  });
  // [FIG. 4], [Figure 2], [Table I], [Eq. 5]
  s = s.replace(/\[((?:fig(?:ure)?|tab(?:le)?|eq(?:uation)?)\.?\s*[^\]\n]{1,40})\]/gi, (m, inner) => {
    const key = labelKey(inner);
    const target = key && ctx.figures ? ctx.figures.find((f) => labelKey(f.paperLabel) === key) : null;
    return target
      ? `<a class="ref" href="#fig-${esc(target.id)}">${inner}</a>`
      : `<span class="ref">${inner}</span>`;
  });
  s = s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[Number(i)]}</code>`);
  return s;
}

export function renderMd(md, ctx = {}) {
  const blocks = String(md ?? "").replace(/\r\n?/g, "\n").trim().split(/\n\s*\n/);
  return blocks.filter((b) => b.trim()).map((b) => {
    const lines = b.split("\n");
    if (lines.every((l) => /^\s*[-*]\s+/.test(l))) {
      return `<ul>${lines.map((l) => `<li>${renderInline(l.replace(/^\s*[-*]\s+/, ""), ctx)}</li>`).join("")}</ul>`;
    }
    return `<p>${renderInline(lines.join(" "), ctx)}</p>`;
  }).join("");
}
