// One figure block of the living article: status, the pair (paper | live), sliders,
// explore / reset, and the second layer "How this was checked".
// mountFigure(fig, ctx) -> { el, values(), destroy() }
import { createPlot, formatNumber } from "../chart/plot.js";
import { createSimulator } from "../chart/sim.js";
import { sliderHTML, initSlider } from "../brand/slider.js";
import { statusGlyph } from "../brand/marks.js";
import { toast } from "../brand/toast.js";
import { esc, renderMd, renderInline, pageRef } from "./md.js";

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const pct = (v) => (Number.isFinite(v) ? `${(v * 100).toFixed(1)}%` : "n/a");

export function statusLine(fig) {
  const v = fig.verification || {};
  const label = fig.paperLabel || "the figure";
  if (v.status === "reproduced") return `Matches ${label} within ${pct(v.worstNrmse)}`;
  if (v.status === "partial") {
    const worst = Object.entries(v.nrmse || {}).sort((a, b) => b[1] - a[1])[0];
    const s = worst && (fig.series || []).find((x) => x.key === worst[0]);
    return `Close to ${label}, off by ${pct(v.worstNrmse)}${s ? ` on ${s.label}` : ""}`;
  }
  return `Could not reproduce ${label}`;
}

const fmtParam = (v, step) => formatNumber(Number(v), Number(step) || 0);

function checksHTML(fig, ctx) {
  const v = fig.verification || {};
  const th = v.thresholds || { reproduced: 0.06, partial: 0.15 };
  const model = (fig.series || []).filter((s) => s.source !== "data");
  const verdict = (e) => (!Number.isFinite(e) ? ["failed", "not checked"] : e < th.reproduced ? ["reproduced", "matches"] : e < th.partial ? ["partial", "close"] : ["failed", "off"]);
  const rows = model.map((s) => {
    const e = v.nrmse?.[s.key];
    const [st, word] = verdict(e);
    return `<tr data-key="${esc(s.key)}"><th scope="row">${esc(s.label)}</th><td class="num">${pct(e)}</td><td><span class="verdict" data-status="${st}">${statusGlyph(st)}${word}</span></td></tr>`;
  }).join("");
  const attempts = (v.attempts || []).map((a) => `<li><p><b>Attempt ${esc(a.n)}</b>: <span class="verdict" data-status="${esc(a.status)}">${statusGlyph(a.status)}${esc(a.status)}</span>${Number.isFinite(a.worstNrmse) ? `, worst series ${pct(a.worstNrmse)} off` : ""}${Number.isFinite(a.ms) ? `, ran in ${Math.round(a.ms)} ms` : ""}</p>${a.note ? `<pre class="checks__note">${esc(a.note)}</pre>` : ""}</li>`).join("");
  const params = (fig.params || []).map((p) => `<tr><th scope="row">${esc(p.label)}</th><td class="num">${esc(fmtParam(p.paperValue, p.step))}${p.unit ? ` <span class="t-faint">${esc(p.unit)}</span>` : ""}</td><td>${p.source?.quote ? `<q>${esc(p.source.quote)}</q> ${pageRef(ctx, p.source.page)}` : `<span class="t-faint">Not stated in the paper; set by the builder</span>`}</td></tr>`).join("");
  const assumptions = (fig.assumptions || []).map((a) => `<li>${renderInline(a, ctx)}</li>`).join("");
  return `
  <details class="checks">
    <summary><span>How this was checked</span></summary>
    <div class="checks__body">
      <section>
        <h3>Error per curve at the paper's values</h3>
        <p class="t-small t-quiet">Root-mean-square gap between the live curve and the points read off the printed figure, as a share of the y-axis span. Under ${pct(th.reproduced).replace(".0", "")} counts as a match, under ${pct(th.partial).replace(".0", "")} as close.</p>
        <table class="checks__table"><thead><tr><th scope="col">Curve</th><th scope="col">Error</th><th scope="col">Verdict</th></tr></thead><tbody>${rows}</tbody></table>
      </section>
      ${attempts ? `<section><h3>Attempts</h3><ol class="checks__attempts" role="list">${attempts}</ol></section>` : ""}
      ${v.readingNotes ? `<section><h3>Reading the printed figure</h3><p class="t-small">${renderInline(v.readingNotes, ctx)}</p></section>` : ""}
      ${assumptions ? `<section><h3>Assumptions the builder made</h3><ul class="checks__list">${assumptions}</ul></section>` : ""}
      ${params ? `<section><h3>Where the parameters come from</h3><div class="checks__scroll"><table class="checks__table checks__table--params"><thead><tr><th scope="col">Parameter</th><th scope="col">Paper value</th><th scope="col">Source</th></tr></thead><tbody>${params}</tbody></table></div></section>` : ""}
      <section>
        <div class="checks__code-head"><h3>The simulation code</h3><button class="btn btn--sm" type="button" data-copy-code>Copy code</button></div>
        <pre class="checks__code"><code>${esc(fig.code)}</code></pre>
      </section>
    </div>
  </details>`;
}

export function mountFigure(fig, ctx) {
  const cleanups = [];
  const params = fig.params || [];
  const v = fig.verification || {};
  const status = v.status || "failed";
  const paperVals = Object.fromEntries(params.map((p) => [p.key, Number(p.paperValue)]));
  const startVals = Object.fromEntries(params.map((p) => [p.key, Number.isFinite(p.authorValue) ? p.authorValue : Number(p.paperValue)]));
  const values = { ...startVals };
  const exploreTarget = fig.explore?.params ? { ...paperVals, ...fig.explore.params } : null;
  const imgSrc = fig.image ? `/files/${encodeURIComponent(ctx.slug)}/${encodeURIComponent(fig.image)}` : null;

  const el = document.createElement("figure");
  el.className = "fig";
  el.id = `fig-${fig.id}`;
  el.setAttribute("aria-label", `${fig.paperLabel}: the printed figure and its live rebuild`);
  el.innerHTML = `
  <div class="wrap--figure fig__inner">
    <div class="fig__status">
      <span class="pill" data-status="${esc(status)}">${statusGlyph(status)}<span>${esc(statusLine(fig))}</span></span>
      ${v.note ? `<p class="fig__note">${esc(v.note)}</p>` : ""}
    </div>
    <div class="figpair">
      <div class="figpane figpane--paper">
        <div class="figpane__label"><span>${esc(fig.paperLabel)} in the paper</span>${fig.page ? pageRef(ctx, fig.page) : ""}</div>
        <div class="figpane__frame fig__paper">${imgSrc ? `<img src="${esc(imgSrc)}" alt="${esc(`${fig.paperLabel} as printed in the paper. ${fig.caption || ""}`)}" decoding="async" loading="lazy">` : ""}<p class="fig__missing t-small" hidden>The crop of the printed figure is missing.</p></div>
      </div>
      <div class="figpane figpane--live">
        <div class="figpane__label"><span>Live</span><span class="fig__state t-faint" aria-live="polite">At the paper's values</span></div>
        <div class="figpane__frame fig__live"></div>
        <div class="notice fig__error" data-tone="fail" role="alert" hidden><span class="fig__error-text"></span></div>
      </div>
    </div>
    ${fig.caption ? `<figcaption class="figcaption"><b>${esc(fig.paperLabel)}.</b> ${esc(fig.caption)}</figcaption>` : ""}
    <div class="fig__controls">
      <div class="fig__sliders">${params.map((p) => sliderHTML({
        id: `${fig.id}-${p.key}`.replace(/[^\w-]/g, "_"),
        label: `${esc(p.label)}${p.unit ? ` <span class="slider__unit">${esc(p.unit)}</span>` : ""}`,
        min: p.min, max: p.max, step: p.step, value: startVals[p.key], paperValue: p.paperValue,
        format: (x) => fmtParam(x, p.step),
      })).join("")}</div>
      <div class="fig__actions">
        ${exploreTarget ? `<button class="btn btn--primary" type="button" data-explore>Explore: ${esc(fig.explore.label || "beyond the paper")}</button>` : ""}
        <button class="btn" type="button" data-reset>Reset to paper</button>
        <button class="btn btn--ghost fig__defaults" type="button" data-defaults>Use current sliders as defaults</button>
      </div>
      ${fig.explore?.md || fig.explore?.why ? `<div class="prose fig__explore">${renderMd(fig.explore.md || fig.explore.why, ctx)}</div>` : ""}
    </div>
    ${checksHTML(fig, ctx)}
  </div>`;

  const $ = (s) => el.querySelector(s);
  const liveFrame = $(".fig__live");
  const stateEl = $(".fig__state");
  const errBox = $(".fig__error");
  const resetBtn = $("[data-reset]");
  const exploreBtn = $("[data-explore]");

  // match the live plot's shape to the printed crop so the two read as one comparison
  const img = $(".fig__paper img");
  const setAspect = () => {
    if (!img?.naturalWidth) return;
    const ar = Math.min(2, Math.max(0.8, img.naturalWidth / img.naturalHeight));
    el.style.setProperty("--fig-ar", ar.toFixed(3));
  };
  if (img) {
    const onLoad = () => setAspect();
    const onErr = () => { img.hidden = true; $(".fig__missing").hidden = false; };
    img.addEventListener("load", onLoad);
    img.addEventListener("error", onErr);
    if (img.complete) setAspect();
    cleanups.push(() => { img.removeEventListener("load", onLoad); img.removeEventListener("error", onErr); });
  }

  // the chart is built when the figure nears the screen (see ensureStarted), so the text paints first
  let plot = null;
  const buildPlot = () => {
    plot = createPlot(liveFrame, { axes: fig.axes, series: fig.series || [] });
    plot.setDigitized(fig.digitized || {});
    const legend = liveFrame.querySelector(".plot__legend");
    on(legend, "pointerover", (e) => { const li = e.target.closest("li[data-key]"); plot.highlight(li ? li.dataset.key : null); });
    on(legend, "pointerleave", () => plot.highlight(null));
  };
  cleanups.push(() => { if (plot) plot.destroy(); });

  // the sandboxed simulator is created when the figure nears the screen, so the text paints first
  let simInst = null;
  const sim = {
    run: (vals) => (simInst ||= createSimulator(fig.code)).run(vals),
    destroy: () => { if (simInst) simInst.destroy(); simInst = null; },
  };
  cleanups.push(() => sim.destroy());
  let paperResult = null;
  let alive = true;

  const near = (a, b, step) => Math.abs(a - b) <= Math.max(1e-12, Math.abs(b) * 1e-9, (Number(step) || 0) * 1e-6);
  const atPaper = () => params.every((p) => near(values[p.key], paperVals[p.key], p.step));

  const showError = (msg) => {
    errBox.hidden = false;
    errBox.querySelector(".fig__error-text").textContent = `${msg} The chart keeps the last values that worked.`;
  };
  const syncState = () => {
    const at = atPaper();
    stateEl.textContent = at ? "At the paper's values" : "Your values";
    el.dataset.moved = String(!at);
    resetBtn.disabled = at;
  };

  function rerun() {
    const snapshot = { ...values };
    const at = atPaper();
    syncState();
    sim.run(snapshot).then((res) => {
      if (!res || !alive) return;
      errBox.hidden = true;
      plot.setLive(res, { asPaper: at });
      plot.setGhost(at ? null : paperResult);
    }, (e) => { if (alive) showError(e.message); });
  }

  // sliders
  const sliders = new Map();
  el.querySelectorAll(".slider").forEach((node, i) => {
    const p = params[i];
    const s = initSlider(node, {
      format: (x) => fmtParam(x, p.step),
      onInput: (x) => { stopAnim(); values[p.key] = x; rerun(); },
    });
    sliders.set(p.key, s);
    cleanups.push(() => s.destroy());
  });

  // explore / reset: sliders travel to their targets over ~600 ms, started by the person
  let raf = 0;
  function stopAnim() { if (raf) { cancelAnimationFrame(raf); raf = 0; } }
  function animateTo(target) {
    stopAnim();
    const from = { ...values };
    const keys = params.map((p) => p.key).filter((k) => Number.isFinite(target[k]));
    const done = () => {
      for (const k of keys) { values[k] = Number(target[k]); sliders.get(k)?.set(values[k]); }
      rerun();
    };
    if (reduced()) { done(); return; }
    const t0 = performance.now(), D = 600;
    const frame = (t) => {
      const u = Math.min(1, (t - t0) / D);
      const e = 1 - (1 - u) ** 3;
      if (u >= 1) { raf = 0; done(); return; }
      for (const k of keys) { values[k] = from[k] + (Number(target[k]) - from[k]) * e; sliders.get(k)?.set(values[k]); }
      rerun();
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  }
  cleanups.push(stopAnim);

  const on = (node, type, fn) => { if (!node) return; node.addEventListener(type, fn); cleanups.push(() => node.removeEventListener(type, fn)); };
  on(exploreBtn, "click", () => animateTo(exploreTarget));
  on(resetBtn, "click", () => animateTo(paperVals));
  on($("[data-defaults]"), "click", () => {
    ctx.defaults[fig.id] = { ...values };
    toast("Current sliders will open as defaults once you save");
  });
  on($("[data-copy-code]"), "click", async () => {
    try { await navigator.clipboard.writeText(fig.code || ""); toast("Code copied"); }
    catch { toast("Copy is blocked here; select the code and copy it"); }
  });
  // a row of the check table focuses its curve in the live chart
  const table = $(".checks__table tbody");
  on(table, "pointerover", (e) => { const tr = e.target.closest("tr[data-key]"); plot?.highlight(tr ? tr.dataset.key : null); });
  on(table, "pointerleave", () => plot?.highlight(null));

  // first draw: the paper's values (kept as the ghost), then the opening values if an author changed them
  syncState();
  const firstDraw = () => sim.run({ ...paperVals }).then((res) => {
    if (!alive || !res) return;
    paperResult = res;
    if (atPaper()) { plot.setLive(res, { asPaper: true }); plot.setGhost(null); }
    else rerun();
  }, (e) => { if (alive) showError(e.message); });
  let started = false;
  let io = null;
  const ensureStarted = () => {
    if (started || !alive) return;
    started = true;
    if (io) { io.disconnect(); io = null; }
    buildPlot();
    firstDraw();
  };
  const rawRun = sim.run;
  // a slider moved before the figure came into view still has to work
  sim.run = (vals) => { ensureStarted(); return rawRun(vals); };
  if ("IntersectionObserver" in window) {
    io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) ensureStarted(); }, { rootMargin: "600px 0px" });
    io.observe(el);
    cleanups.push(() => { if (io) io.disconnect(); io = null; });
  } else ensureStarted();

  return {
    el,
    values: () => ({ ...values }),
    destroy() { alive = false; cleanups.splice(0).reverse().forEach((c) => c()); },
  };
}
