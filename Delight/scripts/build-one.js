// Build one paper from the command line: node --env-file=.env scripts/build-one.js <pdf-path|arxiv-id> [slug] [--out data/runs]
import fs from 'node:fs/promises';
import path from 'node:path';
import { runPipeline, slugify } from '../server/pipeline/run.js';
import { fetchArxivPdf, parseArxiv } from '../server/arxiv.js';

const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const outRoot = outIdx >= 0 ? args.splice(outIdx, 2)[1] : 'data/runs';
const [input, slugArg] = args;
let pdf, source = {};
if (input.toLowerCase().endsWith('.pdf')) {
  pdf = await fs.readFile(input);
  source.fileName = path.basename(input);
  const id = path.basename(input, '.pdf').replace('_', '/');
  if (/^\d{4}\.\d{4,5}/.test(id) || id.includes('/')) Object.assign(source, { arxivId: id, absUrl: `https://arxiv.org/abs/${id}`, pdfUrl: `https://arxiv.org/pdf/${id}` });
} else {
  const id = parseArxiv(input);
  Object.assign(source, { arxivId: id }, await fetchArxivPdf(id));
  pdf = source.pdf; delete source.pdf;
}
const slug = slugArg || slugify(source.arxivId || source.fileName);
const outDir = path.join(outRoot, slug);
const article = await runPipeline({
  pdf, source, outDir, slug,
  emit: (e) => {
    if (e.type === 'log') console.log(`[${e.t.toFixed(1)}s] ${e.stage.padEnd(8)} ${e.kind.padEnd(8)} ${e.text}`);
    if (e.type === 'stage' && e.state === 'done' && e.usd) console.log(`           ${e.stage} done in ${e.seconds.toFixed(1)}s, $${e.usd.toFixed(4)}`);
  },
});
console.log(`\n${article.figures.map((f) => `${f.paperLabel}: ${f.verification.status} (${f.verification.worstNrmse != null ? (f.verification.worstNrmse * 100).toFixed(1) + '%' : '-'}), attempts ${f.verification.attempts.map((a) => a.status).join(' → ')}`).join('\n')}`);
console.log(`Total $${article.run.totalUsd}, ${article.run.totalSeconds}s → ${outDir}`);
