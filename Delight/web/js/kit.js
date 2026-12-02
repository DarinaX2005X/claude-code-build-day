// Wires the design kit page (web/kit.html).
import { initTheme } from "/js/brand/theme.js";
import { markSVG, statusGlyph } from "/js/brand/marks.js";
import { sliderHTML, initSlider } from "/js/brand/slider.js";
import { toast } from "/js/brand/toast.js";
import { initCover } from "/js/brand/cover.js";
import { stateHTML } from "/js/brand/states.js";
import { initThawField } from "/js/brand/thaw-field.js";
import { initThawWord } from "/js/brand/thaw-word.js";

document.querySelectorAll("[data-mark]").forEach((el) => { el.outerHTML = markSVG(); });
document.querySelectorAll("[data-glyph]").forEach((el) => el.insertAdjacentHTML("afterbegin", statusGlyph(el.dataset.glyph)));
document.querySelector("[data-notice-art]").insertAdjacentHTML("afterbegin", statusGlyph("failed"));
initTheme();

const sw = ["paper","sheet","inset","ink","ink-2","ink-3","rule","grid","paper-ink","live","live-wash","ok","part","fail","s1","s2","s3","s4","s5"];
document.querySelector("[data-swatches]").innerHTML = sw.map((n) => `<div style="background:var(--${n});color:${["ink","ink-2","ink-3","paper-ink","live","ok","part","fail","s1","s2","s3","s4","s5"].includes(n) ? "var(--paper)" : "var(--ink)"}">--${n}</div>`).join("");

const fmt2 = (v) => Number(v).toFixed(2);
const sl = document.querySelector("[data-sliders]");
sl.innerHTML = [
  sliderHTML({ id: "s-beta", label: "Infection rate β, 1/day", min: 0, max: 1, step: 0.01, value: 0.34, paperValue: 0.34, format: fmt2 }),
  sliderHTML({ id: "s-gamma", label: "Recovery rate γ, 1/day", min: 0, max: 0.5, step: 0.01, value: 0.21, paperValue: 0.1, format: fmt2 }),
  sliderHTML({ id: "s-n", label: "Population N", min: 100, max: 10000, step: 100, value: 2500, format: (v) => Number(v).toLocaleString("en") }),
].join("");
sl.querySelectorAll(".slider").forEach((el, i) => initSlider(el, { format: i === 2 ? (v) => Number(v).toLocaleString("en") : fmt2 }));

document.querySelector("[data-toast]").addEventListener("click", () => toast("Link copied"));

const ex = await fetch("/assets/examples.mock.json").then((r) => r.json());
const cards = document.querySelector("[data-cards]");
cards.innerHTML = ex.slice(0, 3).map((e) => `<li style="display:flex"><a class="card" href="#" style="flex:1"><div class="card__cover"></div><div class="card__body"><span class="pill" data-status="${e.status}">${statusGlyph(e.status)}${e.figureLabel}</span><h3 class="card__title">${e.title}</h3><p class="card__meta">${e.field}, ${e.year}</p></div></a></li>`).join("");
cards.querySelectorAll(".card").forEach((c, i) => initCover(c, c.querySelector(".card__cover"), ex[i].preview, { status: ex[i].status }));

document.querySelector("[data-states]").innerHTML =
  stateHTML({ art: "empty", title: "No articles yet", text: "Paste an arXiv link to build the first one.", actionHTML: '<button class="btn btn--primary">Build article</button>' }) +
  stateHTML({ art: "error", title: "Could not reproduce Figure 4", text: "The live curve stays more than 15% away from the printed points. The article says so and shows both." }) +
  stateHTML({ art: "notfound", title: "No article at this address", text: "It may have been renamed. The saved examples are on the first page.", actionHTML: '<a class="btn" href="/">Back to all</a>' });

initThawField(document.querySelector("[data-field]"));
initThawWord(document.querySelector("[data-word]"));
