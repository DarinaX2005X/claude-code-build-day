// Theme: System (default) / Light / Dark. One button, a 3-item menu.
// Markup: <div class="theme-switch" data-theme-switch></div>  (filled by initTheme)
// Early paint: put THEME_BOOT in an inline <script> in <head> to avoid a flash.
import { themeIcon } from "./marks.js";

const KEY = "thaw-theme";
const MODES = [
  { id: "system", label: "System" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
];

export const THEME_BOOT = `try{var t=localStorage.getItem('${KEY}');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch(e){}`;

function stored() {
  try { const v = localStorage.getItem(KEY); return v === "light" || v === "dark" ? v : "system"; } catch { return "system"; }
}
function store(mode) {
  try { mode === "system" ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, mode); } catch { /* private mode */ }
}
const mq = () => window.matchMedia("(prefers-color-scheme: dark)");
const resolved = (mode) => (mode === "system" ? (mq().matches ? "dark" : "light") : mode);
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function apply(mode, origin) {
  const root = document.documentElement;
  const before = resolved(root.dataset.theme || "system");
  const after = resolved(mode);
  const write = () => {
    if (mode === "system") delete root.dataset.theme; else root.dataset.theme = mode;
    store(mode);
  };
  if (before === after || reduced()) { write(); return; }
  if (document.startViewTransition) {
    if (origin) {
      const r = origin.getBoundingClientRect();
      root.style.setProperty("--ink-x", `${r.left + r.width / 2}px`);
      root.style.setProperty("--ink-y", `${r.top + r.height / 2}px`);
    }
    root.classList.add("theme-ink");
    const vt = document.startViewTransition(write);
    vt.finished.finally(() => root.classList.remove("theme-ink"));
  } else {
    root.classList.add("theme-fade");
    write();
    setTimeout(() => root.classList.remove("theme-fade"), 320);
  }
}

/** Wire every [data-theme-switch] on the page. Returns destroy(). */
export function initTheme(scope = document) {
  const hosts = [...scope.querySelectorAll("[data-theme-switch]")];
  const cleanups = hosts.map(setup);
  const onSystem = () => hosts.forEach((h) => h._sync && h._sync());
  const m = mq();
  m.addEventListener("change", onSystem);
  return () => { cleanups.forEach((c) => c()); m.removeEventListener("change", onSystem); };
}

function setup(host) {
  host.classList.add("theme-switch");
  host.innerHTML = `<button class="theme-switch__btn" type="button" aria-haspopup="menu" aria-expanded="false"></button>`;
  const btn = host.querySelector("button");
  let menu = null;

  const sync = () => {
    const mode = stored();
    btn.innerHTML = themeIcon(mode);
    btn.setAttribute("aria-label", `Theme: ${MODES.find((m) => m.id === mode).label}`);
    if (menu) menu.querySelectorAll("[role=menuitemradio]").forEach((it) => it.setAttribute("aria-checked", String(it.dataset.mode === mode)));
  };
  host._sync = sync;

  const close = (focusBtn) => {
    if (!menu) return;
    menu.remove(); menu = null;
    btn.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", onOutside, true);
    document.removeEventListener("keydown", onKey, true);
    if (focusBtn) btn.focus();
  };
  const onOutside = (e) => { if (!host.contains(e.target)) close(false); };
  const onKey = (e) => {
    if (!menu) return;
    const items = [...menu.querySelectorAll("[role=menuitemradio]")];
    const i = items.indexOf(document.activeElement);
    if (e.key === "Escape" || e.key === "Esc") { e.preventDefault(); e.stopPropagation(); close(true); }
    else if (e.key === "ArrowDown") { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
    else if (e.key === "Home") { e.preventDefault(); items[0].focus(); }
    else if (e.key === "End") { e.preventDefault(); items[items.length - 1].focus(); }
    else if (e.key === "Tab") close(false);
  };
  const open = () => {
    menu = document.createElement("div");
    menu.className = "menu";
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", "Theme");
    menu.innerHTML = MODES.map((m) => `<button class="menu__item" type="button" role="menuitemradio" data-mode="${m.id}" aria-checked="false">${themeIcon(m.id)}<span>${m.label}</span></button>`).join("");
    host.appendChild(menu);
    btn.setAttribute("aria-expanded", "true");
    sync();
    menu.addEventListener("click", (e) => {
      const it = e.target.closest("[role=menuitemradio]");
      if (!it) return;
      close(true);
      apply(it.dataset.mode, btn);
      sync();
    });
    (menu.querySelector('[aria-checked="true"]') || menu.firstElementChild).focus();
    document.addEventListener("pointerdown", onOutside, true);
    document.addEventListener("keydown", onKey, true);
  };
  const onBtn = () => (menu ? close(true) : open());
  const onBtnKey = (e) => { if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !menu) { e.preventDefault(); open(); } };
  btn.addEventListener("click", onBtn);
  btn.addEventListener("keydown", onBtnKey);
  sync();
  return () => { close(false); btn.removeEventListener("click", onBtn); btn.removeEventListener("keydown", onBtnKey); host._sync = null; };
}
