// Author mode for the person's own articles: edit title, dek and text blocks in place,
// keep current sliders as defaults, save with PUT /api/articles/<slug>.
// initEdit({ article, root, bar, toggle, ctx, rerenderText }) -> destroy()
import { toast } from "../brand/toast.js";

const EDITABLE = (() => {
  const d = document.createElement("div");
  d.contentEditable = "plaintext-only";
  return d.contentEditable === "plaintext-only" ? "plaintext-only" : "true";
})();

export function initEdit({ article, root, bar, toggle, ctx, rerenderText }) {
  let editing = false;
  const errBox = bar.querySelector(".editbar__error");
  const saveBtn = bar.querySelector("[data-save]");
  const cancelBtn = bar.querySelector("[data-cancel]");

  const fields = () => [...root.querySelectorAll("[data-field]")];

  function enter() {
    editing = true;
    document.body.dataset.editing = "true";
    toggle.setAttribute("aria-pressed", "true");
    bar.hidden = false;
    errBox.hidden = true;
    root.querySelector('[data-field="title"]').textContent = article.article.title;
    root.querySelector('[data-field="dek"]').textContent = article.article.dek || "";
    article.article.blocks.forEach((b, i) => {
      if (b.type !== "text") return;
      const sec = root.querySelector(`[data-block="${i}"]`);
      if (!sec) return;
      const h = sec.querySelector('[data-field="heading"]');
      h.hidden = false;
      h.textContent = b.heading || "";
      sec.querySelector('[data-field="md"]').textContent = b.md || "";
    });
    for (const f of fields()) { f.contentEditable = EDITABLE; f.spellcheck = true; }
    root.querySelector('[data-field="title"]').focus();
  }

  function leave() {
    editing = false;
    delete document.body.dataset.editing;
    toggle.setAttribute("aria-pressed", "false");
    bar.hidden = true;
    for (const f of fields()) f.removeAttribute("contenteditable");
    rerenderText();
  }

  async function save() {
    const text = (el) => (el?.innerText ?? "").replace(/ /g, " ").trim();
    const title = text(root.querySelector('[data-field="title"]')) || article.article.title;
    const dek = text(root.querySelector('[data-field="dek"]'));
    const blocks = article.article.blocks.map((b, i) => {
      if (b.type !== "text") return b;
      const sec = root.querySelector(`[data-block="${i}"]`);
      return { type: "text", heading: text(sec.querySelector('[data-field="heading"]')), md: sec.querySelector('[data-field="md"]').innerText.replace(/ /g, " ").trim() };
    });
    saveBtn.setAttribute("aria-busy", "true");
    saveBtn.disabled = true;
    errBox.hidden = true;
    try {
      const r = await fetch(`/api/articles/${encodeURIComponent(article.slug)}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title, dek, blocks, defaults: ctx.defaults }),
      });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(body?.error?.message || `The server answered ${r.status}.`);
      article.article.title = title;
      article.article.dek = dek;
      article.article.blocks = blocks;
      for (const f of article.figures) {
        const d = ctx.defaults[f.id];
        if (d) for (const p of f.params) if (Number.isFinite(d[p.key])) p.authorValue = d[p.key];
      }
      leave();
      toast("Saved");
    } catch (e) {
      errBox.textContent = `Could not save: ${e.message} Your edits are still on the page.`;
      errBox.hidden = false;
    } finally {
      saveBtn.removeAttribute("aria-busy");
      saveBtn.disabled = false;
    }
  }

  const onToggle = () => (editing ? leave() : enter());
  const onCancel = () => leave();
  const onSave = () => save();
  const onKey = (e) => { if (editing && e.key === "Escape") leave(); if (editing && (e.ctrlKey || e.metaKey) && e.key === "s") { e.preventDefault(); save(); } };
  toggle.addEventListener("click", onToggle);
  cancelBtn.addEventListener("click", onCancel);
  saveBtn.addEventListener("click", onSave);
  document.addEventListener("keydown", onKey);
  return () => {
    toggle.removeEventListener("click", onToggle);
    cancelBtn.removeEventListener("click", onCancel);
    saveBtn.removeEventListener("click", onSave);
    document.removeEventListener("keydown", onKey);
    delete document.body.dataset.editing;
  };
}
