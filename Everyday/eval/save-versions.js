// Runs v1 then v2 of real version pairs through the pipeline (v2 with `previous` so it carries a Diff)
// and saves runs/saved/<slug>/run.json = latest run + versions:[run1, run2], plus both source files.
// Usage: node eval/save-versions.js [--only slug-substring]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runPipeline } from '../agent/pipeline.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const i = process.argv.indexOf('--only');
const only = i >= 0 ? process.argv[i + 1] : '';
const E = path.join(root, 'data', 'enron');
const PAIRS = [
  { slug: 'southpoint-gas-model-versions', featured: 5, v1: path.join(E, 'errors', '2', '1_Southpoint Gas Model.xls'), v2: path.join(E, 'errors', '2', '2_Southpoint Gas Model.xls') },
  { slug: 'bankone-proforma-versions', featured: 2, v1: path.join(E, 'versions', 'bankone-proforma', 'v1.xlsx'), v2: path.join(E, 'versions', 'bankone-proforma', 'v2.xlsx') },
  { slug: 'dollar-calculator-versions', featured: 2, v1: path.join(E, 'versions', 'dollar-calculator', 'v1.xlsx'), v2: path.join(E, 'versions', 'dollar-calculator', 'v2.xlsx') },
].filter((p) => !only || p.slug.includes(only));

for (const p of PAIRS) {
  const t0 = Date.now();
  const toolId = `saved-${p.slug}`.slice(0, 80);
  const b1 = fs.readFileSync(p.v1), b2 = fs.readFileSync(p.v2);
  const n1 = path.basename(p.v1), n2 = path.basename(p.v2);
  try {
    const r1 = await runPipeline({ buffer: b1, fileName: n1, toolId, version: 1 }, () => {});
    const r2 = await runPipeline({ buffer: b2, fileName: n2, toolId, version: 2, previous: r1, previousBuffer: b1, previousFileName: n1 }, () => {});
    const runs = [{ ...r1, version: 1, source: 'saved' }, { ...r2, version: 2, source: 'saved' }];
    const dir = path.join(root, 'runs', 'saved', p.slug);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'run.json'), JSON.stringify({ ...runs[1], versions: runs, source: 'saved', savedAt: new Date().toISOString(), featured: p.featured }, null, 1), 'utf8');
    fs.writeFileSync(path.join(dir, `v1${path.extname(n1).toLowerCase()}`), b1);
    fs.writeFileSync(path.join(dir, `v2${path.extname(n2).toLowerCase()}`), b2);
    const usd = (r1.cost?.usd || 0) + (r2.cost?.usd || 0);
    console.log(`${p.slug}: v1 ${r1.status} ${r1.proof?.matched}/${r1.proof?.total} issues ${r1.issues?.length}; v2 ${r2.status} ${r2.proof?.matched}/${r2.proof?.total}; diff: ${r2.diff?.headline ?? 'NONE'}; $${usd.toFixed(3)} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
  } catch (err) {
    console.log(`${p.slug}: FAILED ${err.userMessage || err.message}`);
  }
}
