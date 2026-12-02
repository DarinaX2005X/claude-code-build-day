// Dev page logic (no inline script: the server sends a strict CSP). All sheet/model text goes through textContent.
const $ = (s) => document.querySelector(s);
const show = (o) => { $('#out').textContent = JSON.stringify(o, null, 2); };
const el = (tag, text, attrs = {}) => {
  const n = document.createElement(tag);
  if (text !== undefined && text !== null) n.textContent = String(text);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  return n;
};

async function api(path, opts) {
  const r = await fetch(path, opts);
  const j = await r.json();
  if (!r.ok) throw Object.assign(new Error(j.error || String(r.status)), { body: j });
  return j;
}

async function poll(jobId) {
  for (;;) {
    const j = await api(`/api/jobs/${encodeURIComponent(jobId)}`);
    $('#status').textContent = `${j.status} · ${Math.round(j.progress * 100)}% · ${j.message}${j.error ? ` · ${j.error.retryHint}` : ''}`;
    if (j.status !== 'running') return j;
    await new Promise((r) => setTimeout(r, 700));
  }
}

async function openTool(toolId, version) {
  const id = encodeURIComponent(toolId);
  const run = await api(`/api/tools/${id}/versions/${encodeURIComponent(version)}`);
  show(run);
  const form = $('#calc');
  form.replaceChildren(el('h3', run.spec.title), el('p', run.statusLine));
  for (const i of run.spec.inputs) {
    const label = el('label', `${i.label} `);
    const input = el('input', null, { name: i.name });
    input.value = i.value ?? '';
    label.append(input, document.createTextNode(` ${i.unit || ''}`));
    form.append(label);
  }
  const btn = el('button', 'Calculate', { type: 'button' });
  form.append(btn);
  btn.addEventListener('click', async () => {
    const inputs = {};
    form.querySelectorAll('input[name]').forEach((n) => { inputs[n.name] = n.value; });
    try {
      show(await api(`/api/tools/${id}/calculate`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ inputs }) }));
    } catch (e) { show(e.body || String(e)); }
  });
}

$('#up').addEventListener('click', async () => {
  const f = $('#file').files[0];
  if (!f) return;
  try {
    const { toolId, jobId, version } = await api('/api/tools', { method: 'POST', headers: { 'x-file-name': encodeURIComponent(f.name) }, body: f });
    const j = await poll(jobId);
    if (j.status === 'done') await openTool(toolId, version); else show(j);
  } catch (e) { $('#status').textContent = e.message; show(e.body || String(e)); }
});
$('#ex').addEventListener('click', async () => {
  const { examples } = await api('/api/examples');
  show(examples);
  if (examples[0]) {
    const t = await api(`/api/examples/${encodeURIComponent(examples[0].slug)}/open`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    await openTool(t.toolId, t.version);
  }
});
$('#tools').addEventListener('click', async () => show(await api('/api/tools')));
