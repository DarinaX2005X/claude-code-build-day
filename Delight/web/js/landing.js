// Landing: theme, the flow-field background, the live hero pair, examples, the source input (arXiv link / PDF), the
// check scene, the footer word. Every part returns a cleanup; pagehide releases them.
import { initTheme } from "./brand/theme.js";
import { markSVG, statusGlyph } from "./brand/marks.js";
import { initFlowField } from "./brand/flow-field.js";
import { initHeroLive } from "./brand/hero-live.js";
import { initThawWord } from "./brand/thaw-word.js";
import { initInkTitle } from "./brand/ink-title.js";
import { initLamp } from "./brand/lamp.js";
import { initCover } from "./brand/cover.js";
import { stateHTML } from "./brand/states.js";

const cleanups = [];
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

document.querySelectorAll("[data-mark]").forEach((el) => { el.outerHTML = markSVG({ size: 30 }); });
document.querySelectorAll("[data-glyph]").forEach((el) => el.insertAdjacentHTML("afterbegin", statusGlyph(el.dataset.glyph)));
cleanups.push(initTheme());

cleanups.push(initLamp());
const flow = $("[data-flow]");
const title = $("[data-ink-title]");
if (title) cleanups.push(initInkTitle(title, { host: $(".hero") }));
if (flow) cleanups.push(initFlowField(flow));
const live = $("[data-hero-live]");
if (live) cleanups.push(initHeroLive(live));
const word = $("[data-thaw-word]");
if (word) cleanups.push(initThawWord(word, { text: "Thaw" }));

/* ---------- examples ---------- */
export function statusText(ex0) {
  const ex = { ...ex0, figureLabel: ex0.figureLabel || "the figure" };
  const pct = ex.nrmse != null ? `${(ex.nrmse * 100).toFixed(1)}%` : "";
  if (ex.status === "reproduced") return `Matches ${ex.figureLabel} within ${pct}`;
  if (ex.status === "partial") return `Close to ${ex.figureLabel}, off by ${pct}`;
  return `Could not reproduce ${ex.figureLabel}`;
}

async function loadExamples() {
  const list = $("[data-examples]");
  let items = null;
  try {
    const r = await fetch("/api/examples", { headers: { accept: "application/json" } });
    if (r.ok) items = await r.json();
  } catch { /* server not running */ }
  if (!Array.isArray(items)) {
    try { const r = await fetch("/assets/examples.mock.json"); if (r.ok) items = await r.json(); } catch { /* none */ }
  }
  list.removeAttribute("aria-busy");
  if (!Array.isArray(items)) {
    list.innerHTML = `<li class="ex-empty">${stateHTML({ art: "error", title: "The examples did not load", text: "Check that the Thaw server is running, then reload this page. Building from an arXiv link above still works." })}</li>`;
    return;
  }
  if (!items.length) {
    list.innerHTML = `<li class="ex-empty">${stateHTML({ art: "empty", title: "No saved articles yet", text: "Paste an arXiv link above. The first finished article will appear here." })}</li>`;
    return;
  }
  list.innerHTML = items.map((ex, i) => `
  <li>
    <a class="card" href="/a/${encodeURIComponent(ex.slug)}" data-i="${i}">
      <div class="card__cover" data-cover></div>
      <div class="card__body">
        <span class="pill" data-status="${esc(ex.status)}">${statusGlyph(ex.status)}<span>${esc(statusText(ex))}</span></span>
        <h3 class="card__title">${esc(ex.title)}</h3>
        <p class="card__meta">${esc((ex.authors || []).slice(0, 2).join(", "))}${ex.authors && ex.authors.length > 2 ? " and others" : ""}, ${esc(ex.year)}. ${esc(ex.field)}</p>
      </div>
      <div class="card__folio"><span>${esc(ex.figureLabel || "")}</span><span class="card__go">Open article</span></div>
    </a>
  </li>`).join("");
  list.querySelectorAll("a.card").forEach((card) => {
    const ex = items[Number(card.dataset.i)];
    cleanups.push(initCover(card, card.querySelector("[data-cover]"), ex.preview, { status: ex.status }));
  });
}
loadExamples();

/* ---------- source: arXiv link or PDF ---------- */
const form = $(".source");
const input = $("#arxiv");
const fileInput = $("#pdf");
const errBox = $("[data-error]");
const fileName = $("[data-file-name]");
const goBtn = $(".source__go");
let pdfFile = null;

const ARXIV = /(?:arxiv\.org\/(?:abs|pdf)\/)?((?:\d{4}\.\d{4,5}|[a-z\-]+(?:\.[A-Z]{2})?\/\d{7})(?:v\d+)?)(?:\.pdf)?\/?$/i;
function parseArxiv(v) {
  const m = v.trim().replace(/^https?:\/\/(www\.)?/, "").match(ARXIV);
  return m ? m[1] : null;
}
function showError(msg, { field = false } = {}) {
  errBox.innerHTML = msg ? `<div class="notice" data-tone="fail">${stateArt()}<div>${msg}</div></div>` : "";
  input.setAttribute("aria-invalid", String(!!field && !!msg));
}
function stateArt() {
  return `<svg viewBox="0 0 28 28" fill="none" aria-hidden="true"><path d="M3 22c5-1 8-6 11-12" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M15 9c3 3 6 9 10 11" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="1 4"/><circle cx="21" cy="7" r="2.4" stroke="currentColor" stroke-width="1.5"/></svg>`;
}
function busy(on) {
  goBtn.setAttribute("aria-busy", String(on));
  goBtn.disabled = on;
  goBtn.querySelector(".btn__label").textContent = on ? "Starting" : "Build article";
}

async function start() {
  showError("");
  let body, headers;
  if (pdfFile) {
    body = new FormData();
    body.append("pdf", pdfFile, pdfFile.name);
  } else {
    const id = parseArxiv(input.value);
    if (!id) {
      showError(input.value.trim()
        ? "That does not look like an arXiv link or ID. It looks like <b>2003.06031</b> or <b>arxiv.org/abs/2003.06031</b>."
        : "Paste an arXiv link or ID, or drop a PDF.", { field: true });
      input.focus();
      return;
    }
    body = JSON.stringify({ arxiv: id });
    headers = { "content-type": "application/json" };
  }
  busy(true);
  try {
    const r = await fetch("/api/build", { method: "POST", body, headers });
    let data = null;
    try { data = await r.json(); } catch { /* not json */ }
    if (r.ok && data && data.jobId) { location.assign(`/build/${encodeURIComponent(data.jobId)}`); return; }
    const health = await fetch("/api/health").then((x) => (x.ok ? x.json() : null)).catch(() => null);
    if (health && health.keyConfigured === false || (data && /key/i.test(data.error || ""))) {
      showError("Add an Anthropic API key to <code>.env</code> to build new papers. The examples below are saved runs and work without one.");
    } else if (data && data.error) {
      showError(`${esc(data.error)} Your link is still in the field; try again or open an example below.`);
    } else {
      showError("The Thaw server did not answer. Start it with <code>npm start</code> and try again. The examples below still open.");
    }
  } catch {
    showError("The Thaw server did not answer. Start it with <code>npm start</code> and try again. The examples below still open.");
  } finally {
    busy(false);
  }
}
const onSubmit = (e) => { e.preventDefault(); start(); };
const onInput = () => { if (input.getAttribute("aria-invalid") === "true") showError(""); if (input.value) clearFile(); };
function setFile(f) {
  if (!f) return;
  if (!/pdf$/i.test(f.type) && !/\.pdf$/i.test(f.name)) { showError("That file is not a PDF. Drop the paper's PDF, or paste its arXiv link."); return; }
  pdfFile = f; input.value = ""; showError("");
  fileName.textContent = `${f.name} is ready.`;
  goBtn.querySelector(".btn__label").textContent = "Build article";
  goBtn.focus();
}
function clearFile() { pdfFile = null; fileName.textContent = ""; fileInput.value = ""; }
const onFile = () => setFile(fileInput.files[0]);
let dragDepth = 0;
const onDragEnter = (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes("Files")) { e.preventDefault(); dragDepth++; form.dataset.dragging = "true"; } };
const onDragOver = (e) => { if (form.dataset.dragging === "true") e.preventDefault(); };
const onDragLeave = () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) form.dataset.dragging = "false"; };
const onDrop = (e) => { if (!e.dataTransfer || !e.dataTransfer.files.length) return; e.preventDefault(); dragDepth = 0; form.dataset.dragging = "false"; setFile(e.dataTransfer.files[0]); };
const hero = $(".hero");
form.addEventListener("submit", onSubmit);
input.addEventListener("input", onInput);
fileInput.addEventListener("change", onFile);
hero.addEventListener("dragenter", onDragEnter);
hero.addEventListener("dragover", onDragOver);
hero.addEventListener("dragleave", onDragLeave);
hero.addEventListener("drop", onDrop);
cleanups.push(() => {
  form.removeEventListener("submit", onSubmit);
  input.removeEventListener("input", onInput);
  fileInput.removeEventListener("change", onFile);
  hero.removeEventListener("dragenter", onDragEnter);
  hero.removeEventListener("dragover", onDragOver);
  hero.removeEventListener("dragleave", onDragLeave);
  hero.removeEventListener("drop", onDrop);
});

/* ---------- the check scene: printed points, live curve, residuals ---------- */
function checkScene(host) {
  const W = 640, H = 400, l = 48, r = 616, t = 24, b = 352;
  const f = (x) => 0.92 * Math.exp(-((x - 0.42) ** 2) / 0.035) + 0.06; // live curve
  const sx = (x) => l + x * (r - l), sy = (y) => b - y * (b - t);
  const pts = [0.06, 0.14, 0.22, 0.3, 0.38, 0.46, 0.54, 0.62, 0.7, 0.78, 0.86, 0.94];
  const noise = [0.012, -0.02, 0.025, -0.015, 0.03, -0.022, 0.018, -0.028, 0.02, -0.012, 0.016, -0.01];
  let d = "";
  for (let i = 0; i <= 120; i++) { const x = i / 120; d += `${i ? "L" : "M"}${sx(x).toFixed(1)} ${sy(f(x)).toFixed(1)}`; }
  const marks = pts.map((x, i) => {
    const yp = f(x) + noise[i];
    return `<line class="chk-resid" x1="${sx(x)}" y1="${sy(f(x))}" x2="${sx(x)}" y2="${sy(yp)}" stroke="var(--part)" stroke-width="2" stroke-linecap="round"/>
      <circle cx="${sx(x)}" cy="${sy(yp)}" r="5" fill="var(--sheet)" stroke="var(--paper-ink)" stroke-width="1.6"/>`;
  }).join("");
  const yt = [0, 0.25, 0.5, 0.75, 1].map((v) => `<line x1="${l - 6}" x2="${l}" y1="${sy(v)}" y2="${sy(v)}" stroke="var(--rule-strong)"/><text class="axis-text" x="${l - 10}" y="${sy(v) + 4}" text-anchor="end">${v}</text>`).join("");
  host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="chk-t">
  <title id="chk-t">Points read off a printed figure, the live curve through them, and the small vertical gaps that are measured</title>
  <path d="M${l} ${t}V${b}H${r}" stroke="var(--rule-strong)" fill="none"/>
  ${yt}
  <path class="chk-live" d="${d}" stroke="var(--live)" stroke-width="2.6" fill="none" stroke-linecap="round" style="transition: stroke-width var(--d-hover) var(--ease-out)"/>
  ${marks}
  <g class="axis-text">
    <text x="${r}" y="${b + 26}" text-anchor="end">x, as on the paper's axis</text>
  </g>
  <g transform="translate(${sx(0.66)} ${sy(0.86)})">
    <circle r="5" fill="var(--sheet)" stroke="var(--paper-ink)" stroke-width="1.6"/>
    <text class="axis-text" x="12" y="4" style="fill:var(--ink-2)">read off the paper</text>
    <line x1="-6" x2="6" y1="26" y2="26" stroke="var(--live)" stroke-width="2.6" stroke-linecap="round"/>
    <text class="axis-text" x="12" y="30" style="fill:var(--ink-2)">live simulation</text>
    <line x1="0" x2="0" y1="46" y2="58" stroke="var(--part)" stroke-width="2" stroke-linecap="round"/>
    <text class="axis-text" x="12" y="56" style="fill:var(--ink-2)">measured gap, 2.1% of the axis</text>
  </g>
</svg>`;
}
const plot = $("[data-check-plot]");
if (plot) checkScene(plot);

window.addEventListener("pagehide", (e) => { if (e.persisted) return; cleanups.forEach((c) => { try { c(); } catch { /* already gone */ } }); });
