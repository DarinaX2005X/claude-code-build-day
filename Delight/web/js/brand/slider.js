// Slider helper for .slider markup (see base.css). Keeps --val, bubble, output and
// data-at-paper in sync, snaps to the paper value within half a step.
// initSlider(el, { format, onInput }) -> destroy()

export function sliderHTML({ id, label, min, max, step, value, paperValue, format = (v) => String(v) }) {
  const hasPaper = paperValue !== undefined && paperValue !== null;
  return `<div class="slider" style="--min:${min};--max:${max};--val:${value};--paper:${hasPaper ? paperValue : min}">
  <label class="slider__label" for="${id}"><span>${label}</span><output class="slider__out num" for="${id}">${format(value)}</output></label>
  <div class="slider__track-wrap">
    <input class="slider__input" id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${value}"${hasPaper ? ` data-paper="${paperValue}"` : ""}>
    ${hasPaper ? `<span class="slider__paper" aria-hidden="true"><span>paper ${format(paperValue)}</span></span>` : ""}
    <span class="slider__bubble num" aria-hidden="true">${format(value)}</span>
  </div>
</div>`;
}

export function initSlider(el, { format = (v) => String(v), onInput } = {}) {
  const input = el.querySelector(".slider__input");
  const out = el.querySelector(".slider__out");
  const bubble = el.querySelector(".slider__bubble");
  const paper = input.dataset.paper !== undefined ? Number(input.dataset.paper) : null;
  const step = Number(input.step) || 0;

  const sync = (fromUser) => {
    let v = Number(input.value);
    if (fromUser && paper !== null && step && Math.abs(v - paper) < step * 0.5 + 1e-9 && v !== paper) {
      input.value = String(paper); v = paper;
    }
    el.style.setProperty("--val", v);
    const s = format(v);
    if (out) out.textContent = s;
    if (bubble) bubble.textContent = s;
    el.dataset.atPaper = String(paper !== null && Math.abs(v - paper) < 1e-9);
    input.setAttribute("aria-valuetext", paper !== null && Math.abs(v - paper) < 1e-9 ? `${s}, value in the paper` : s);
    if (fromUser && onInput) onInput(v);
  };
  const onIn = () => sync(true);
  const down = () => { el.dataset.dragging = "true"; };
  const up = () => { el.dataset.dragging = "false"; };
  input.addEventListener("input", onIn);
  input.addEventListener("pointerdown", down);
  window.addEventListener("pointerup", up);
  sync(false);
  return {
    set(v) { input.value = String(v); sync(false); },
    destroy() {
      input.removeEventListener("input", onIn);
      input.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", up);
    },
  };
}
