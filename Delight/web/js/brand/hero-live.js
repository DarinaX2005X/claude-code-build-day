// Hero pair: the printed figure of a saved paper next to its live rebuild, the paper's
// points as open circles on the curves, the verification pill and one slider.
// initHeroLive(host, { slug }) -> destroy(). Resolves quietly to a hidden host when the
// saved run is not available (the landing still works without it).
import { createSimulator } from "../chart/sim.js";
import { createPlot } from "../chart/plot.js";
import { sliderHTML, initSlider } from "./slider.js";
import { statusGlyph } from "./marks.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const decimals = (step) => Math.min(3, Math.max(0, Math.round(-Math.log10(step || 1))));

export function initHeroLive(host, { slug = "sir-epidemic-2026" } = {}) {
  let dead = false, sim = null, plot = null, slider = null;

  (async () => {
    let art;
    try {
      const r = await fetch(`/api/articles/${encodeURIComponent(slug)}`, { headers: { accept: "application/json" } });
      if (!r.ok) throw new Error("no article");
      art = await r.json();
    } catch { host.hidden = true; return; }
    const fig = art && art.figures && art.figures[0];
    if (dead || !fig || !fig.code || !fig.params || !fig.params.length || !fig.image) { host.hidden = true; return; }

    const pct = fig.verification && fig.verification.worstNrmse != null ? `${(fig.verification.worstNrmse * 100).toFixed(1)}%` : "";
    const status = (fig.verification && fig.verification.status) || "reproduced";
    const label = fig.paperLabel || "the figure";
    const pill = status === "reproduced" ? `Matches ${label} within ${pct}`
      : status === "partial" ? `Close to ${label}, off by ${pct}` : `Could not reproduce ${label}`;
    const prm = fig.params[0];
    const dec = decimals(prm.step);
    const fmt = (v) => Number(v).toFixed(dec);
    const paperParams = Object.fromEntries(fig.params.map((p) => [p.key, p.paperValue ?? p.min]));
    const src = art.source || {};

    host.innerHTML = `
    <div class="pair__bar">
      <span class="pill" data-status="${esc(status)}">${statusGlyph(status)}<span>${esc(pill)}</span></span>
      <span class="pair__note" data-note aria-live="polite"></span>
    </div>
    <div class="pair__panes">
      <figure class="pane">
        <div class="pane__frame pane__frame--print"><img src="/files/${encodeURIComponent(slug)}/${esc(fig.image)}" alt="${esc(label)} as printed in the paper: ${esc(fig.caption || "")}" width="1212" height="737"></div>
        <figcaption><b>Printed</b> ${esc(label)}, page ${esc(fig.page)}${src.arxivId ? `, arXiv:${esc(src.arxivId)}` : ""}</figcaption>
      </figure>
      <figure class="pane">
        <div class="pane__frame pane__frame--live" data-plot></div>
        <figcaption><b>Rebuilt as code</b>, live in your browser. Open circles are the printed points.</figcaption>
      </figure>
    </div>
    <div class="pair__ctrl">${sliderHTML({ id: "hero-param", label: esc(prm.label) + (prm.unit ? ` <span class="pair__unit">${esc(prm.unit)}</span>` : ""), min: prm.min, max: prm.max, step: prm.step, value: prm.paperValue, paperValue: prm.paperValue, format: fmt })}</div>`;
    host.removeAttribute("aria-busy");

    const note = host.querySelector("[data-note]");
    plot = createPlot(host.querySelector("[data-plot]"), { axes: fig.axes, series: fig.series });
    plot.setDigitized(fig.digitized);
    sim = createSimulator(fig.code);

    let paperRes = null;
    const atPaperNote = `Open circles are points read off the printed figure; the lines are the rebuilt model at the paper's values.`;
    note.textContent = atPaperNote;
    try {
      paperRes = await sim.run(paperParams);
      if (dead) return;
      plot.setLive(paperRes, { asPaper: true });
    } catch { note.textContent = "The live figure could not run here."; return; }

    slider = initSlider(host.querySelector(".slider"), {
      format: fmt,
      onInput: async (v) => {
        const at = Math.abs(v - prm.paperValue) < 1e-9;
        note.textContent = at ? atPaperNote : `Not in the paper: ${prm.label} moved from ${fmt(prm.paperValue)} to ${fmt(v)}. The dashed line is where the paper had it.`;
        try {
          const res = await sim.run({ ...paperParams, [prm.key]: v });
          if (dead || !res) return;
          plot.setLive(res, { asPaper: at });
          plot.setGhost(at ? null : paperRes);
        } catch { note.textContent = "That value broke the simulation. Move the slider back."; }
      },
    });
  })();

  return () => {
    dead = true;
    try { slider && slider.destroy(); } catch { /* gone */ }
    try { plot && plot.destroy(); } catch { /* gone */ }
    try { sim && sim.destroy(); } catch { /* gone */ }
  };
}
