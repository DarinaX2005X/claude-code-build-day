// Baseline: what one prompt to a chat model gives, checked by the same checker.
// For each saved run, Sonnet 5.5 gets the whole PDF and one request to write simulate() for the same
// figure (no digitizing, no figure crop, no repair loop). Its code runs in the same sandbox and is
// compared with the same digitized points. Writes data/baseline.json. Needs ANTHROPIC_API_KEY.
import fs from 'node:fs/promises';
import path from 'node:path';
import { askJson, pdfBlock } from '../server/pipeline/claude.js';
import { SIM_CONTRACT } from '../server/pipeline/stages.js';
import { staticCheck, runSandboxed } from '../server/pipeline/sandbox.js';
import { checkShape, compare } from '../server/pipeline/compare.js';
import { fetchArxivPdf } from '../server/arxiv.js';

const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['code', 'params'],
  properties: {
    code: { type: 'string' },
    params: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['key', 'value'], properties: { key: { type: 'string' }, value: { type: 'number' } } } },
  },
};

const slugs = (await fs.readdir('data/runs', { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name);
const out = [];
await Promise.all(slugs.map(async (slug) => {
  const a = JSON.parse(await fs.readFile(path.join('data/runs', slug, 'article.json'), 'utf8'));
  const id = a.source.arxivId.replace('/', '_');
  let pdf;
  for (const p of [`data/papers/${id}.pdf`, `data/cache/pdf/${id}.pdf`]) { try { pdf = await fs.readFile(p); break; } catch {} }
  pdf ??= (await fetchArxivPdf(a.source.arxivId)).pdf;
  for (const f of a.figures) {
    const keys = f.series.filter((s) => s.source === 'model').map((s) => s.key);
    const text = `Build an interactive JavaScript simulation that reproduces ${f.paperLabel} of this paper, with the paper's parameters as defaults.\n\n${SIM_CONTRACT}\n\nUse exactly these keys for the curves: ${keys.join(', ')}. Return the code and the default parameter values.`;
    const row = { slug, figure: f.paperLabel, thaw: f.verification.status, thawNrmse: f.verification.worstNrmse };
    try {
      const rec = await askJson({ stage: 'build', system: 'You are a helpful assistant.', content: [pdfBlock(pdf), { type: 'text', text }], schema: SCHEMA, maxTokens: 32000 });
      row.usd = rec.usd;
      const problems = staticCheck(rec.data.code);
      if (problems.length) { row.baseline = 'failed'; row.note = problems.join(' '); }
      else {
        const params = Object.fromEntries(rec.data.params.map((p) => [p.key, p.value]));
        const [run] = await runSandboxed(rec.data.code, [params]);
        const shape = run.ok ? checkShape(run.result, keys) : [run.error];
        if (shape.length) { row.baseline = 'failed'; row.note = shape.join(' '); }
        else {
          const digitized = { axes: f.axes, series: Object.entries(f.digitized).map(([key, points]) => ({ key, points })) };
          const c = compare(run.result, digitized, keys);
          row.baseline = c.status; row.baselineNrmse = c.worstNrmse;
        }
      }
    } catch (e) { row.baseline = 'failed'; row.note = e.message; }
    console.log(`${slug} ${f.paperLabel}: one prompt ${row.baseline}${row.baselineNrmse != null ? ` (${(row.baselineNrmse * 100).toFixed(1)}%)` : ''} vs Thaw ${row.thaw}`);
    out.push(row);
  }
}));
const count = (k, s) => out.filter((r) => r[k] === s).length;
const summary = { runAt: new Date().toISOString(), model: 'claude-sonnet-5-5', figures: out.length, onePrompt: { reproduced: count('baseline', 'reproduced'), partial: count('baseline', 'partial'), failed: count('baseline', 'failed') }, thaw: { reproduced: count('thaw', 'reproduced'), partial: count('thaw', 'partial'), failed: count('thaw', 'failed') } };
await fs.writeFile('data/baseline.json', JSON.stringify({ summary, figures: out }, null, 2));
console.log(summary);
