// toast("Link copied") — secondary acknowledgements only; failures stay on the page.
import { statusGlyph } from "./marks.js";

let region = null;
export function toast(text, { ms = 2400 } = {}) {
  if (!region || !document.body.contains(region)) {
    region = document.createElement("div");
    region.className = "toasts";
    region.setAttribute("role", "status");
    region.setAttribute("aria-live", "polite");
    document.body.appendChild(region);
  }
  const el = document.createElement("div");
  el.className = "toast";
  el.innerHTML = `<span style="color:var(--live)">${statusGlyph("reproduced")}</span><span></span>`;
  el.lastElementChild.textContent = text;
  region.appendChild(el);
  const t1 = setTimeout(() => { el.dataset.leaving = ""; }, ms);
  const t2 = setTimeout(() => el.remove(), ms + 200);
  return () => { clearTimeout(t1); clearTimeout(t2); el.remove(); };
}
