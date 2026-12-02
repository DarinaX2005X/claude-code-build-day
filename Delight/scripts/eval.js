// Live eval over the paper catalog: builds every paper into data/runs/<slug> and writes data/eval.json.
// Uses the real API (needs ANTHROPIC_API_KEY). Usage: npm run eval [-- --only <id,id>] [--parallel 3]
import fs from 'node:fs/promises';
import path from 'node:path';
import { runPipeline, slugify } from '../server/pipeline/run.js';
import { fetchArxivPdf } from '../server/arxiv.js';

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };
const only = opt('only', '') ? opt('only', '').split(',') : null;
const parallel = Number(opt('parallel', 3));

const catalog = JSON.parse(await fs.readFile('data/papers/catalog.json', 'utf8'));
const todo = catalog.filter((p) => !only || only.includes(p.id));
const results = [];

async function one(p) {
  const slug = p.slug ?? slugify(`${p.authors?.[0]?.split(' ').pop() ?? 'paper'}-${p.year}-${p.field ?? ''}`);
  const local = path.join('data/papers', `${p.id.replace('/', '_')}.pdf`);
  let pdf;
  try { pdf = await fs.readFile(local); } catch { pdf = (await fetchArxivPdf(p.id)).pdf; }
  const started = Date.now();
  try {
    const a = await runPipeline({
      pdf, slug, outDir: path.join('data/runs', slug),
      source: { arxivId: p.id, absUrl: p.absUrl, pdfUrl: p.pdfUrl, license: p.license },
      emit: (e) => { if (e.type === 'log' && ['check', 'fail', 'warn'].includes(e.kind)) console.log(`[${p.id}] ${e.text}`); },
    });
    const r = {
      id: p.id, slug, title: a.source.title, field: a.source.field, license: p.license,
      scoutFigure: p.figure?.label ?? null,
      figures: a.figures.map((f) => ({ label: f.paperLabel, status: f.verification.status, worstNrmse: f.verification.worstNrmse, firstAttempt: f.verification.firstAttemptStatus, attempts: f.verification.attempts.length })),
      usd: a.run.totalUsd, seconds: a.run.totalSeconds,
    };
    console.log(`[${p.id}] done: ${r.figures.map((f) => `${f.label} ${f.status}`).join(', ') || 'no figure'} — $${r.usd}, ${r.seconds}s`);
    return r;
  } catch (e) {
    console.log(`[${p.id}] error: ${e.message}`);
    return { id: p.id, slug, title: p.title, error: e.message, seconds: (Date.now() - started) / 1000 };
  }
}

const queue = [...todo];
await Promise.all(Array.from({ length: parallel }, async () => { while (queue.length) results.push(await one(queue.shift())); }));

let prev = [];
try { prev = JSON.parse(await fs.readFile('data/eval.json', 'utf8')).papers; } catch {}
const merged = [...prev.filter((r) => !results.some((x) => x.id === r.id)), ...results];
const figs = merged.flatMap((r) => r.figures ?? []);
const count = (k, s) => figs.filter((f) => f[k] === s).length;
const summary = {
  runAt: new Date().toISOString(),
  models: { read: 'claude-sonnet-5-5', digitize: 'claude-sonnet-5-5', build: 'claude-sonnet-5-5', write: 'claude-haiku-5-5' },
  papers: merged.length,
  figures: figs.length,
  reproduced: count('status', 'reproduced'), partial: count('status', 'partial'), failed: count('status', 'failed'),
  firstAttempt: { reproduced: count('firstAttempt', 'reproduced'), partial: count('firstAttempt', 'partial'), failed: count('firstAttempt', 'failed') },
  totalUsd: Number(merged.reduce((a, r) => a + (r.usd ?? 0), 0).toFixed(3)),
  medianSeconds: merged.map((r) => r.seconds).sort((a, b) => a - b)[Math.floor(merged.length / 2)],
};
await fs.writeFile('data/eval.json', JSON.stringify({ summary, papers: merged }, null, 2));
console.log('\n', summary);
