// Runs the full pipeline over the example set and records honest numbers.
// Usage: node eval/run.js [--limit N] [--only name-substring] [--concurrency 3]
// Live Claude calls (CLAUDE_MODE=live in .env). Each finished run is saved to
// runs/saved/<slug>/ so the product can open it without a key.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runPipeline } from '../agent/pipeline.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const limit = Number(opt('limit', 1000));
const only = opt('only', '');
const concurrency = Number(opt('concurrency', 3));
const featured = Number(opt('featured', 0));

const exts = new Set(['.xls', '.xlsx', '.xlsm', '.ods', '.csv']);
const setDir = path.resolve(root, opt('dir', path.join('data', 'enron', 'models')));
const files = fs.readdirSync(setDir)
  .filter((f) => exts.has(path.extname(f).toLowerCase()))
  .filter((f) => !only || f.includes(only))
  .sort()
  .slice(0, limit);

export const slugOf = (f) => f.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function one(file) {
  const started = Date.now();
  const buffer = fs.readFileSync(path.join(setDir, file));
  const slug = slugOf(file);
  try {
    const run = await runPipeline({ buffer, fileName: file, toolId: slug }, () => {});
    const dir = path.join(root, 'runs', 'saved', slug);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'run.json'), JSON.stringify({ ...run, source: 'saved', savedAt: new Date().toISOString(), ...(featured ? { featured } : {}) }, null, 1));
    fs.copyFileSync(path.join(setDir, file), path.join(dir, file));
    const first = run.rounds?.[0];
    return {
      file, slug, status: run.status, statusLine: run.statusLine,
      matched: run.proof?.matched ?? 0, total: run.proof?.total ?? 0,
      firstDraftMatched: first?.matched ?? null, firstDraftTotal: first?.total ?? null,
      rounds: run.rounds?.length ?? 0,
      inputs: run.spec?.inputs?.length ?? 0, outputs: run.spec?.outputs?.length ?? 0,
      issues: run.issues?.length ?? 0,
      errorsFound: (run.issues || []).filter((i) => i.verdict === 'error').length,
      toCheck: (run.issues || []).filter((i) => i.verdict === 'check').length,
      intentional: run.intentional?.length ?? 0,
      moneyIssues: (run.issues || []).filter((i) => i.severity === 'money').length,
      usd: run.cost?.usd ?? 0, ms: Date.now() - started,
    };
  } catch (err) {
    return { file, slug, status: 'error', statusLine: err.userMessage || err.message, ms: Date.now() - started, usd: err.usd ?? 0 };
  }
}

async function main() {
  console.log(`Running ${files.length} workbooks, concurrency ${concurrency}`);
  const results = [];
  let next = 0;
  async function worker() {
    while (next < files.length) {
      const file = files[next++];
      const r = await one(file);
      results.push(r);
      console.log(`${r.status.padEnd(8)} ${file}  ${r.matched ?? ''}/${r.total ?? ''}  first ${r.firstDraftMatched ?? '-'}  errors ${r.errorsFound ?? '-'} check ${r.toCheck ?? '-'} intentional ${r.intentional ?? '-'}  $${(r.usd || 0).toFixed(3)}  ${(r.ms / 1000).toFixed(0)}s  ${r.status === 'error' ? r.statusLine : ''}`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, files.length) }, worker));
  results.sort((a, b) => a.file.localeCompare(b.file));

  const ok = results.filter((r) => r.status !== 'error');
  const proved = results.filter((r) => r.status === 'proved');
  const firstDraftProved = ok.filter((r) => r.firstDraftMatched != null && r.firstDraftMatched === r.firstDraftTotal && r.firstDraftTotal > 0);
  const summary = {
    ranAt: new Date().toISOString(),
    workbooks: results.length,
    proved: proved.length,
    partial: results.filter((r) => r.status === 'partial').length,
    failed: results.filter((r) => r.status === 'failed').length,
    errors: results.filter((r) => r.status === 'error').length,
    firstDraftProved: firstDraftProved.length,
    casesChecked: ok.reduce((s, r) => s + (r.total || 0), 0),
    issuesFound: ok.reduce((s, r) => s + (r.issues || 0), 0),
    moneyIssues: ok.reduce((s, r) => s + (r.moneyIssues || 0), 0),
    errorsFound: ok.reduce((s, r) => s + (r.errorsFound || 0), 0),
    toCheck: ok.reduce((s, r) => s + (r.toCheck || 0), 0),
    intentional: ok.reduce((s, r) => s + (r.intentional || 0), 0),
    usd: +results.reduce((s, r) => s + (r.usd || 0), 0).toFixed(3),
    medianSeconds: median(ok.map((r) => r.ms / 1000)),
  };
  if (opt('dir', null)) return; // ad-hoc runs on other folders do not overwrite the example-set results
  fs.writeFileSync(path.join(root, 'eval', 'results.json'), JSON.stringify({ summary, results }, null, 1));
  console.log(JSON.stringify(summary, null, 1));
}

const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return +s[Math.floor(s.length / 2)].toFixed(1);
};

main().catch((e) => { console.error(e); process.exit(1); });
