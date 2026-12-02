// The living article at /a/<slug>: loads the article JSON, renders the long read with its
// live figures, the honest run label, edit mode for the person's own articles, and the
// not-found / error states. Everything it starts is released on pagehide.
import { initTheme } from "../brand/theme.js";
import { markSVG, statusGlyph } from "../brand/marks.js";
import { stateHTML } from "../brand/states.js";
import { toast } from "../brand/toast.js";
import { initThawWord } from "../brand/thaw-word.js";
import { esc, renderMd, renderInline, pageRef } from "./md.js";
import { mountFigure, statusLine } from "./figure.js";
import { initEdit } from "./edit.js";

const $ = (s, r = document) => r.querySelector(s);
const main = $("#main");
const tools = $("[data-tools]");
const slug = decodeURIComponent(location.pathname.split("/")[2] || "");

const pageCleanups = [];
let articleCleanups = [];
const clearArticle = () => { articleCleanups.splice(0).reverse().forEach((c) => { try { c(); } catch { /* keep going */ } }); };

document.querySelectorAll("[data-mark]").forEach((el) => { el.outerHTML = markSVG({ size: 30 }); });
pageCleanups.push(initTheme());
const word = $("[data-thaw-word]");
if (word) pageCleanups.push(initThawWord(word, { text: "Thaw" }));

/* ---------- small formatters ---------- */
const modelName = (id) => {
  const m = String(id || "").replace(/^claude-/, "").match(/^([a-z]+)-(\d+)(?:-(\d+))?/i);
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ""}` : String(id || "");
};
const dateText = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
};
const durText = (s) => { s = Number(s); if (!Number.isFinite(s)) return ""; return s < 90 ? `${Math.round(s)} s` : `${Math.round(s / 60)} min`; };
const authorsText = (a = []) => (a.length > 3 ? `${a.slice(0, 3).join(", ")} et al.` : a.length > 1 ? `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}` : a[0] || "");

function runLabel(a) {
  const run = a.run || {};
  const models = [...new Set(Object.values(run.models || {}).filter(Boolean).map(modelName))];
  const parts = [dateText(a.createdAt), models.join(" and "), Number.isFinite(Number(run.totalUsd)) ? `$${Number(run.totalUsd).toFixed(2)}` : "", run.totalSeconds ? `${durText(run.totalSeconds)} of agent work` : ""].filter(Boolean);
  const kind = a.saved ? "Saved run" : "Your build";
  return `<p class="art__run t-small"><span class="pill" data-status="saved">${statusGlyph("saved")}${kind}</span><span class="art__run-meta">${esc(parts.join(", "))}</span></p>`;
}

/* ---------- article ---------- */
function render(a) {
  clearArticle();
  const src = a.source || {};
  const pdfBase = src.absUrl ? src.absUrl.replace("/abs/", "/pdf/") : src.pdfUrl || null;
  const ctx = { slug: slug || a.slug, pdfBase, figures: a.figures || [], defaults: {} };
  const figById = new Map((a.figures || []).map((f) => [f.id, f]));
  document.title = a.article?.title || src.title || "Thaw";

  const byline = src.arxivId
    ? `From ${src.absUrl ? `<a class="link" href="${esc(src.absUrl)}" target="_blank" rel="noopener">arXiv:${esc(src.arxivId)}</a>` : `arXiv:${esc(src.arxivId)}`}`
    : `From ${esc(src.fileName || "an uploaded PDF")}`;
  const who = authorsText(src.authors);
  const paperTitle = src.title && src.title !== a.article?.title ? `<span class="art__paper">“${esc(src.title)}”</span>` : "";

  main.innerHTML = `
  <article class="art">
    <header class="art__head wrap--reading">
      <h1 data-field="title">${esc(a.article?.title || src.title)}</h1>
      <p class="dek" data-field="dek">${esc(a.article?.dek || "")}</p>
      <p class="art__byline">${byline}${paperTitle ? `, ${paperTitle}` : ""}${who ? ` by ${esc(who)}` : ""}${src.year ? `, ${esc(src.year)}` : ""}.</p>
      ${runLabel(a)}
    </header>
    <div class="art__body"></div>
    <footer class="art__about wrap--reading"></footer>
    <nav class="art__next wrap--reading" aria-label="Next article" hidden></nav>
  </article>
  <div class="editbar" hidden>
    <div class="wrap editbar__inner">
      <p class="editbar__hint t-small">Editing. Text uses **bold**, *italic* and [p. 4] page references.</p>
      <p class="editbar__error t-small" role="alert" hidden></p>
      <div class="editbar__actions"><button class="btn btn--ghost" type="button" data-cancel>Cancel</button><button class="btn btn--primary" type="button" data-save>Save changes</button></div>
    </div>
  </div>`;

  const body = $(".art__body", main);
  const pendingFigs = [];
  const textSections = [];
  (a.article?.blocks || []).forEach((b, i) => {
    if (b.type === "figure") {
      const fig = figById.get(b.figureId);
      if (!fig) return;
      // figures mount after the text has painted; the holder keeps their place so nothing jumps
      const holder = document.createElement("div");
      holder.className = "fig-holder";
      body.appendChild(holder);
      pendingFigs.push({ fig, holder });
      return;
    }
    const sec = document.createElement("section");
    sec.className = "art__text wrap--reading";
    sec.dataset.block = String(i);
    sec.innerHTML = `<h2 data-field="heading" data-placeholder="Heading (optional)"></h2><div class="prose" data-field="md" data-placeholder="Paragraph text"></div>`;
    body.appendChild(sec);
    textSections.push({ sec, i });
  });
  const rerenderText = () => {
    $('[data-field="title"]', main).textContent = a.article.title;
    $('[data-field="dek"]', main).textContent = a.article.dek || "";
    for (const { sec, i } of textSections) {
      const b = a.article.blocks[i];
      const h = $('[data-field="heading"]', sec);
      h.textContent = b.heading || "";
      h.hidden = !b.heading;
      $('[data-field="md"]', sec).innerHTML = renderMd(b.md, ctx);
    }
  };
  rerenderText();

  // about the paper: model, caveats, figures not rebuilt
  const mech = a.mechanism;
  const warnings = (a.warnings || []).filter((w) => !/instructions? (addressed|aimed|directed) (to|at) an? AI/i.test(w));
  const others = a.otherFigures || [];
  const noFigures = !(a.figures || []).length;
  $(".art__about", main).innerHTML = `
    ${noFigures ? `<div class="notice art__nofig">${statusGlyph("failed")}<p>No figure in this paper could be rebuilt as a simulation from its own equations and parameters, so this article has no live figure. The notes below say what the reader found.</p></div>` : ""}
    ${mech ? `<section class="about__block"><h2>The model</h2>
      <p class="about__name">${esc(mech.name)}</p>
      ${mech.explanation ? `<p class="about__text">${renderInline(mech.explanation, ctx)}</p>` : ""}
      ${(mech.equations || []).length ? `<ul class="eqs" role="list" aria-label="Equations">${mech.equations.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>` : ""}
    </section>` : ""}
    ${warnings.length ? `<section class="about__block"><h2>What to keep in mind</h2><ul class="about__list">${warnings.map((w) => `<li>${renderInline(w, ctx)}</li>`).join("")}</ul></section>` : ""}
    ${others.length ? `<section class="about__block"><h2>Other figures in the paper and why they were not rebuilt</h2><ul class="others" role="list">${others.map((f) => `<li><p class="others__label">${esc(f.label)} ${f.page ? pageRef(ctx, f.page) : ""}</p><p class="others__why">${renderInline(f.reason || "", ctx)}</p></li>`).join("")}</ul></section>` : ""}
    ${src.license ? `<p class="t-small t-faint about__license">The printed figures are shown under the paper's licence (${esc(src.license)}).</p>` : `<p class="t-small t-faint about__license">The printed figures are crops from the paper on arXiv, shown with a link to the source.</p>`}`;

  // tools in the top bar: copy link, edit
  tools.innerHTML = `<button class="btn btn--sm" type="button" data-share>Copy link</button>${a.editable ? `<button class="btn btn--sm" type="button" data-edit aria-pressed="false">Edit</button>` : ""}`;
  const shareBtn = $("[data-share]", tools);
  const onShare = async () => {
    try { await navigator.clipboard.writeText(location.href.split("#")[0]); toast("Link copied"); }
    catch { toast("Copy is blocked here; copy the address from the address bar"); }
  };
  shareBtn.addEventListener("click", onShare);
  articleCleanups.push(() => { shareBtn.removeEventListener("click", onShare); tools.innerHTML = ""; });
  if (a.editable) {
    articleCleanups.push(initEdit({ article: a, root: main, bar: $(".editbar", main), toggle: $("[data-edit]", tools), ctx, rerenderText }));
  }

  const mountToken = {};
  currentMount = mountToken;
  const mountNext = () => {
    if (currentMount !== mountToken) return;
    const item = pendingFigs.shift();
    if (!item) return;
    const m = mountFigure(item.fig, ctx);
    item.holder.replaceWith(m.el);
    articleCleanups.push(() => m.destroy());
    setTimeout(mountNext, 0);
  };
  requestAnimationFrame(() => setTimeout(mountNext, 0));
  articleCleanups.push(() => { if (currentMount === mountToken) currentMount = null; });

  loadNext(ctx.slug);
}
let currentMount = null;

async function loadNext(current) {
  let items;
  try { const r = await fetch("/api/examples"); if (!r.ok) return; items = await r.json(); } catch { return; }
  if (!Array.isArray(items) || !items.length) return;
  const i = items.findIndex((x) => x.slug === current);
  const next = i >= 0 ? items[(i + 1) % items.length] : items[0];
  const nav = $(".art__next", main);
  if (!nav || !next || next.slug === current) return;
  nav.innerHTML = `<a class="nav-next" href="/a/${encodeURIComponent(next.slug)}"><span class="t-faint">Next article</span><span class="nav-next__title">${esc(next.title)}</span></a>`;
  nav.hidden = false;
}

/* ---------- states ---------- */
function showNotFound() {
  clearArticle();
  document.title = "No article here";
  main.innerHTML = stateHTML({ art: "notfound", title: "There is no article at this address", text: "The link may be mistyped, or the article was built on another computer.", actionHTML: `<a class="btn btn--primary" href="/">See all papers</a>` });
}
function showError(message) {
  clearArticle();
  main.innerHTML = stateHTML({ art: "error", title: "The article did not load", text: esc(message), actionHTML: `<button class="btn btn--primary" type="button" data-retry>Try again</button>` });
  $("[data-retry]", main).addEventListener("click", () => load(), { once: true });
}

let loading = null;
async function load() {
  if (loading) loading.abort();
  const ctl = new AbortController();
  loading = ctl;
  main.setAttribute("aria-busy", "true");
  try {
    if (!/^[a-z0-9][a-z0-9-]{0,80}$/.test(slug)) { showNotFound(); return; }
    const early = window.__thawArticle; window.__thawArticle = null;
    const r = (early && await early) || await fetch(`/api/articles/${encodeURIComponent(slug)}`, { headers: { accept: "application/json" }, signal: ctl.signal });
    if (r.status === 404) { showNotFound(); return; }
    if (!r.ok) {
      const b = await r.json().catch(() => null);
      throw new Error(b?.error?.message || `The server answered ${r.status}. Your link is fine; try again in a moment.`);
    }
    const a = await r.json();
    render(a);
  } catch (e) {
    if (e.name === "AbortError") return;
    showError(e instanceof TypeError ? "The server could not be reached. Check that Thaw is running, then try again." : e.message);
  } finally {
    if (loading === ctl) { loading = null; main.removeAttribute("aria-busy"); }
  }
}

load();

window.addEventListener("pagehide", () => {
  if (loading) loading.abort();
  clearArticle();
  pageCleanups.splice(0).forEach((c) => c());
}, { once: true });
window.addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });

export { statusLine };
