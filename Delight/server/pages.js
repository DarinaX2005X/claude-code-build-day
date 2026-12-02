// Pages for readers that do not run scripts (crawlers, parsers, link previews, language models):
// every article address answers with its own title, description, structured data and full text
// already in the HTML. The browser script then replaces the text with the live version.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (v) => (Number.isFinite(v) ? `${(v * 100).toFixed(1)}%` : null);
const STATUS = { reproduced: 'matches the printed figure', partial: 'is close to the printed figure', failed: 'does not match the printed figure' };

function inline(text) {
  return esc(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>').replace(/`([^`]+)`/g, '<code>$1</code>');
}
function md(text) {
  return String(text ?? '').split(/\n{2,}/).map((part) => {
    const lines = part.split('\n').filter((l) => l.trim());
    if (lines.length && lines.every((l) => /^\s*-\s+/.test(l))) return `<ul>${lines.map((l) => `<li>${inline(l.replace(/^\s*-\s+/, ''))}</li>`).join('')}</ul>`;
    return part.trim() ? `<p>${inline(part.trim())}</p>` : '';
  }).join('\n');
}

export function verdict(f) {
  const v = f.verification || {};
  const off = pct(v.worstNrmse);
  const n = v.attempts?.length;
  return `The rebuilt simulation ${STATUS[v.status] || STATUS.failed}${off ? `: ${off} of the y-axis span off at the paper's parameters` : ''}${n ? `, after ${n} ${n === 1 ? 'attempt' : 'attempts'}` : ''}.`;
}

function figureHtml(slug, f) {
  const params = (f.params || []).map((p) => `${esc(p.label)} from ${esc(p.min)} to ${esc(p.max)}${p.unit ? ` ${esc(p.unit)}` : ''}, ${esc(p.paperValue)} in the paper`).join('; ');
  return `<figure class="wrap--reading" id="${esc(f.id)}">
      <img src="/files/${esc(slug)}/${esc(f.image)}" alt="${esc(f.paperLabel)} as printed in the paper" loading="lazy" width="520">
      <figcaption><strong>${esc(f.paperLabel)}${f.page ? `, page ${esc(f.page)}` : ''}.</strong> ${esc(f.caption || '')} ${esc(verdict(f))}${params ? ` Sliders: ${params}.` : ''}</figcaption>
    </figure>`;
}

export function articlePage(template, a, slug, origin) {
  const src = a.source || {};
  const title = a.article?.title || src.title || 'Thaw';
  const desc = (a.article?.dek || a.summary || '').replace(/\s+/g, ' ').slice(0, 300);
  const url = `${origin}/a/${slug}`;
  const figs = new Map((a.figures || []).map((f) => [f.id, f]));
  const first = (a.figures || [])[0];
  const ld = {
    '@context': 'https://schema.org', '@type': 'Article', headline: title, description: desc, url, datePublished: a.createdAt, dateModified: a.editedAt || a.createdAt, inLanguage: 'en',
    ...(first ? { image: `${origin}/files/${slug}/${first.image}` } : {}),
    publisher: { '@type': 'Organization', name: 'Thaw' },
    isBasedOn: { '@type': 'ScholarlyArticle', name: src.title, author: (src.authors || []).map((n) => ({ '@type': 'Person', name: n })), datePublished: src.year ? String(src.year) : undefined, url: src.absUrl, identifier: src.arxivId ? `arXiv:${src.arxivId}` : undefined, license: src.license },
    hasPart: (a.figures || []).map((f) => ({ '@type': 'ImageObject', name: f.paperLabel, caption: f.caption, contentUrl: `${origin}/files/${slug}/${f.image}`, description: verdict(f) })),
  };
  const head = `<title>${esc(title)} | Thaw</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
<link rel="alternate" type="application/json" href="/api/articles/${esc(slug)}" title="This article as JSON: text, figure data, simulation code and the check results">
<meta property="og:type" content="article">
<meta property="og:site_name" content="Thaw">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}">
${first ? `<meta property="og:image" content="${esc(`${origin}/files/${slug}/${first.image}`)}">\n` : ''}<meta name="twitter:card" content="summary">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`;
  const byline = `From ${src.absUrl ? `<a class="link" href="${esc(src.absUrl)}">arXiv:${esc(src.arxivId)}</a>` : esc(src.fileName || 'an uploaded PDF')}${src.title ? `, “${esc(src.title)}”` : ''}${src.authors?.length ? ` by ${esc(src.authors.join(', '))}` : ''}${src.year ? `, ${esc(src.year)}` : ''}.`;
  const blocks = (a.article?.blocks || []).map((b) => {
    if (b.type === 'figure') { const f = figs.get(b.figureId); return f ? figureHtml(slug, f) : ''; }
    return `<section class="art__text wrap--reading">${b.heading ? `<h2>${esc(b.heading)}</h2>` : ''}<div class="prose">${md(b.md)}</div></section>`;
  }).join('\n    ');
  const mech = a.mechanism;
  const about = `${mech ? `<section class="about__block"><h2>The model</h2><p class="about__name">${esc(mech.name)}</p><p class="about__text">${esc(mech.explanation || '')}</p>${(mech.equations || []).length ? `<ul class="eqs">${mech.equations.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}</section>` : ''}
      ${(a.warnings || []).length ? `<section class="about__block"><h2>What to keep in mind</h2><ul class="about__list">${a.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></section>` : ''}
      ${(a.otherFigures || []).length ? `<section class="about__block"><h2>Other figures in the paper and why they were not rebuilt</h2><ul class="others">${a.otherFigures.map((f) => `<li><p class="others__label">${esc(f.label)}${f.page ? `, page ${esc(f.page)}` : ''}</p><p class="others__why">${esc(f.reason || '')}</p></li>`).join('')}</ul></section>` : ''}`;
  const body = `<main id="main" tabindex="-1" aria-busy="true">
  <article class="art">
    <header class="art__head wrap--reading">
      <h1>${esc(title)}</h1>
      <p class="dek">${esc(a.article?.dek || '')}</p>
      <p class="art__byline">${byline}</p>
    </header>
    <div class="art__body">
    ${blocks}
    </div>
    <footer class="art__about wrap--reading">
      ${about}
    </footer>
  </article>
</main>`;
  return template.replace('<title>Thaw</title>', () => head).replace(/<main id="main"[^>]*><\/main>/, () => body);
}

export function robotsTxt(origin) {
  return `# Thaw: saved articles are open to crawlers. Build pages are per-visitor and the build API costs money.\nUser-agent: *\nAllow: /\nDisallow: /build/\nDisallow: /api/build\nDisallow: /sandbox.html\nDisallow: /kit.html\n\nSitemap: ${origin}/sitemap.xml\n`;
}

export function sitemapXml(origin, examples) {
  const u = (loc, lastmod) => `  <url><loc>${esc(loc)}</loc>${lastmod ? `<lastmod>${esc(String(lastmod).slice(0, 10))}</lastmod>` : ''}</url>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[u(`${origin}/`), ...examples.map((e) => u(`${origin}/a/${e.slug}`, e.createdAt))].join('\n')}\n</urlset>\n`;
}

// A plain-text map of the site for language models and scripts (llmstxt.org layout).
export function llmsTxt(origin, examples) {
  const line = (e) => `- [${e.title}](${origin}/a/${e.slug}): from "${e.paperTitle}" (${e.year}). ${e.figures.map((f) => `${f.label} ${f.status}${Number.isFinite(f.nrmse) ? ` (${(f.nrmse * 100).toFixed(1)}% off)` : ''}`).join(', ')}. JSON: ${origin}/api/articles/${e.slug}`;
  return `# Thaw

> Thaw turns an arXiv paper into a living article: Claude reads the PDF and rebuilds the key figure as a simulation with sliders, and plain code checks the rebuild point by point against the printed figure. Each article states whether the rebuild matched and by how much.

Every article page carries its full text in the HTML and has a JSON twin with the figure data, the simulation code and the check results.

## Articles

${examples.map(line).join('\n')}

## API

- [List of articles](${origin}/api/examples): JSON array with slug, titles, authors, check status and error per figure, cost and time of the run
- Article: ${origin}/api/articles/{slug} returns the text blocks and, per figure, the axes, parameters, digitized points, simulation code and verification
- Printed figure: ${origin}/files/{slug}/{figure}.png
- [Health](${origin}/api/health): models in use and whether new builds are available
- Errors are JSON, {"error": {"code", "message"}}, with a matching HTTP status

## Limits

- POST /api/build starts a paid build and accepts requests only from the app's own pages; at most two builds run at once (HTTP 429 otherwise)
- Static files send an ETag; a repeat request with If-None-Match gets 304
`;
}

// The first page lists its articles with a script; a reader without scripts gets the same links.
export function landingPage(template, examples, origin) {
  const esc2 = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const links = examples.map((e) => `<li><a href="/a/${esc2(e.slug)}">${esc2(e.title)}</a>, from “${esc2(e.paperTitle)}” (${esc2(e.year)}): ${esc2(e.figures.map((f) => `${f.label} ${f.status}`).join(', '))}</li>`).join('\n        ');
  const ld = { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Thaw', url: `${origin}/`, description: 'Turns an arXiv paper into a living article whose key figure is rebuilt as a simulation and checked against the printed figure.', hasPart: examples.map((e) => ({ '@type': 'Article', headline: e.title, url: `${origin}/a/${e.slug}` })) };
  const head = `<link rel="canonical" href="${esc2(origin)}/">
<link rel="alternate" type="text/plain" href="/llms.txt" title="Site map for language models">
<link rel="alternate" type="application/json" href="/api/examples" title="The articles as JSON">
<meta property="og:type" content="website">
<meta property="og:title" content="Thaw: papers whose figures you can move">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
<meta name="color-scheme"`;
  return template.replace('<meta name="color-scheme"', () => head).replace(/(<ul class="ex-grid"[\s\S]*?<\/ul>)/, (m) => `${m}\n      <noscript><ul>\n        ${links}\n      </ul></noscript>`);
}
