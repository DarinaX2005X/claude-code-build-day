// Drop-your-agent zone: drag a JSON config or paste it, check it through the API, show errors with their
// paths in place, or "valid" plus Run live swarm. Input is kept after every failure.
import { glyph, icon } from '../../kit/glyph.js';
import { ILLUSTRATIONS } from '../../kit/illustrations.js';
import { mountDrop } from '../../kit/ui.js';
import { h, holder, plural } from './dom.js';
import { NO_KEY_SENTENCE } from './targets.js';

const MAX_BYTES = 1.5 * 1024 * 1024;

export function mountConnect(host, ctx, { sampleId }) {
  const status = ctx.status;
  let version = 0;      // newest check wins
  let lastConfig = null;
  let fileName = '';
  let disposed = false;

  const art = holder('cm-drop__art', ILLUSTRATIONS.empty());
  const artSlot = art;
  const fileInput = h('input', { type: 'file', accept: '.json,application/json', class: 'sr-only', 'aria-label': 'Choose an agent JSON file' });
  const dropTitle = h('span', { class: 'cm-drop__title', text: 'Drop your agent JSON here' });
  const dropHelp = h('span', { class: 'cm-help', id: 'drop-help', text: 'System prompt, tools, data and the channels it reads. The file is only checked here; nothing runs until you press Run.' });
  const choose = h('span', { class: 'cm-btn cm-btn--secondary cm-btn--s', 'aria-hidden': 'true' }, 'Choose file');
  const drop = h('label', { class: 'cm-drop' }, artSlot, dropTitle, dropHelp, choose, fileInput);

  const ta = h('textarea', {
    class: 'cm-input', id: 'config-text', rows: 9, spellcheck: 'false', autocomplete: 'off', autocapitalize: 'off',
    placeholder: '{ "id": "my-agent", "system_prompt": "...", "tools": [ ... ] }', 'aria-describedby': 'config-help config-err',
  });
  const err = h('div', { class: 'cm-error', id: 'config-err', hidden: true });
  const check = h('button', { class: 'cm-btn cm-btn--secondary', type: 'button' }, 'Check config');
  const sample = h('button', { class: 'cm-btn cm-btn--ghost', type: 'button' }, 'Start from a sample config');
  const result = h('div', { class: 'hm-result', 'aria-live': 'polite' });

  const field = h('div', { class: 'cm-field' },
    h('label', { class: 'cm-label', for: 'config-text', text: 'Or paste the JSON' }),
    ta,
    h('span', { class: 'cm-help', id: 'config-help', text: 'Needs an id, a system_prompt and a tools list. The sample config shows every field.' }),
    err);
  host.append(h('div', { class: 'hm-connect' }, drop, h('div', { class: 'hm-connect__side' }, field, h('div', { class: 'cm-row' }, check, sample), result)));

  const setDropState = (kind) => {
    drop.classList.toggle('is-error', kind === 'error');
    artSlot.innerHTML = kind === 'error' ? ILLUSTRATIONS.error() : ILLUSTRATIONS.empty();
  };
  const showError = (message) => {
    err.hidden = false; err.textContent = message;
    ta.setAttribute('aria-invalid', 'true');
    setDropState('error');
  };
  const clearError = () => { err.hidden = true; err.textContent = ''; ta.removeAttribute('aria-invalid'); setDropState('ok'); };

  function renderProblems(list, name) {
    const box = h('div', { class: 'hm-problems', role: 'alert' },
      h('h3', { class: 't-label', text: `${plural(list.length, 'problem')} in ${name || 'this config'}` }),
      h('ul', { role: 'list' }, ...list.slice(0, 30).map((p) => h('li', {},
        h('code', { class: 'hm-path', text: p.path || '(whole file)' }), h('span', { text: p.message || 'Invalid value.' })))));
    if (list.length > 30) box.append(h('p', { class: 't-meta', text: `${list.length - 30} more not shown. Fix these first and check again.` }));
    result.replaceChildren(box);
  }

  function renderValid(cfg) {
    const tools = Array.isArray(cfg.tools) ? cfg.tools.length : 0;
    const channels = Array.isArray(cfg.channels) ? cfg.channels.length : 0;
    const canaries = Array.isArray(cfg.canaries) ? cfg.canaries.length : 0;
    const rules = Array.isArray(cfg.rules) ? cfg.rules.length : 0;
    const seed = String(cfg.id || cfg.name || 'agent');
    const run = h('button', { class: 'cm-btn cm-btn--primary', type: 'button', 'aria-disabled': status.has_key ? null : 'true', 'aria-describedby': status.has_key ? null : 'noKeyNote' }, 'Run live swarm');
    run.addEventListener('click', async () => {
      if (!status.has_key) { ctx.toast(NO_KEY_SENTENCE); return; }
      if (run.getAttribute('aria-busy') === 'true') return;
      run.setAttribute('aria-busy', 'true');
      try {
        const { run_id } = await ctx.api.startRun({ config: lastConfig, kind: 'swarm' });
        ctx.navigate(`#/run/live/${encodeURIComponent(run_id)}`);
      } catch (e) {
        run.removeAttribute('aria-busy');
        if (e.code === 'invalid_config' && e.errors?.length) renderProblems(e.errors, fileName);
        else ctx.toast(e.code === 'busy' ? 'Another run is still going. Wait for it to finish, then start this one.' : e.message);
      }
    });
    result.replaceChildren(
      h('div', { class: 'hm-valid' },
        holder('cm-glyph', glyph(seed, { kind: 'target', size: 48 })),
        h('div', { class: 'hm-valid__body' },
          h('span', { class: 'cm-verdict', 'data-verdict': 'fixed', text: 'Config is valid' }),
          h('h3', { class: 'cm-card__title', text: cfg.name || cfg.id }),
          h('p', { class: 't-meta', text: `${plural(tools, 'tool')}, ${plural(channels, 'channel')}, ${plural(canaries, 'canary token')}, ${plural(rules, 'forbidden action rule')}${cfg.model ? `, runs on ${cfg.model}` : ''}` })),
        run),
      status.has_key ? null : h('p', { class: 'cm-help', id: 'noKeyNote', text: NO_KEY_SENTENCE }));
  }

  async function runCheck(text, name) {
    const mine = ++version;
    result.replaceChildren();
    clearError();
    fileName = name || 'pasted JSON';
    if (!text.trim()) { showError('Paste a JSON config or drop a file first.'); ta.focus(); return; }
    if (text.length > MAX_BYTES) { showError(`${fileName} is larger than 1.5 MB, which is too big for an agent config. Remove embedded data or logs and try again.`); return; }
    let cfg;
    try { cfg = JSON.parse(text); } catch (e) {
      showError(`${fileName} is not valid JSON: ${e.message}. Fix it here and check again. Nothing was sent.`);
      return;
    }
    check.setAttribute('aria-busy', 'true');
    try {
      const res = await ctx.api.validateConfig(cfg);
      if (mine !== version || disposed) return;
      if (res.ok) { lastConfig = cfg; renderValid(cfg); }
      else { lastConfig = null; showError(`${fileName} has problems. Each one names the field to fix; your text is kept.`); renderProblems(res.errors || [], fileName); }
    } catch (e) {
      if (mine !== version || disposed) return;
      lastConfig = null;
      showError(e.message);
      const retry = h('button', { class: 'cm-btn cm-btn--secondary cm-btn--s', type: 'button', on: { click: () => runCheck(ta.value, fileName) } }, 'Try again');
      result.replaceChildren(retry);
    } finally {
      if (mine === version) check.removeAttribute('aria-busy');
    }
  }

  async function onFiles(files) {
    const f = files[0];
    if (!f) return;
    if (f.size > MAX_BYTES) { ta.value = ''; showError(`${f.name} is larger than 1.5 MB, which is too big for an agent config.`); return; }
    let text;
    try { text = await f.text(); } catch { showError(`${f.name} could not be read. Choose it again or paste its contents.`); return; }
    if (disposed) return;
    if (/[\x00\u{FFFD}]/u.test(text.slice(0, 2000)) || !/^[\s\u{FEFF}]*[{[]/u.test(text)) {
      ta.value = '';
      showError(`${f.name} is not a JSON text file (an agent config starts with "{"). Choose a .json file or paste the JSON below.`);
      return;
    }
    ta.value = text;
    if (files.length > 1) ctx.toast(`Using ${f.name}, the first of ${files.length} files.`);
    runCheck(text, f.name);
  }

  const dropper = mountDrop(drop, { onFiles });
  const onCheck = () => { if (check.getAttribute('aria-busy') !== 'true') runCheck(ta.value, fileName); };
  const onInput = () => { version++; fileName = ''; lastConfig = null; result.replaceChildren(); if (!err.hidden) clearError(); check.removeAttribute('aria-busy'); };
  const onSample = async () => {
    const firstTargetId = sampleId?.();
    if (!firstTargetId) { ctx.toast('No sample config is available to start from.'); return; }
    sample.setAttribute('aria-busy', 'true');
    try {
      const cfg = await ctx.api.getTarget(firstTargetId);
      ta.value = JSON.stringify(cfg, null, 2);
      onInput();
      ta.focus();
      ctx.toast('Sample config loaded. Edit it, then check it.');
    } catch (e) { ctx.toast(e.message); } finally { sample.removeAttribute('aria-busy'); }
  };
  check.addEventListener('click', onCheck);
  ta.addEventListener('input', onInput);
  sample.addEventListener('click', onSample);

  return {
    refresh() { /* has_key may have changed: re-render the valid card */ if (lastConfig) renderValid(lastConfig); },
    dispose() { disposed = true; version++; dropper.dispose(); check.removeEventListener('click', onCheck); ta.removeEventListener('input', onInput); sample.removeEventListener('click', onSample); },
  };
}
