// Replays recorded model responses (data/runs/<slug>/trace.json) through the real pipeline:
// the PDF, rendering, sandbox and checker run for real; only the model calls are recorded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { runPipeline } from '../server/pipeline/run.js';

const RUNS = 'data/runs';
const runs = fs.existsSync(RUNS) ? fs.readdirSync(RUNS).filter((d) => fs.existsSync(path.join(RUNS, d, 'trace.json'))) : [];

function pdfFor(article) {
  const id = article.source.arxivId?.replace('/', '_');
  for (const p of [path.join('data/papers', `${id}.pdf`), path.join('data/cache/pdf', `${id}.pdf`)]) if (fs.existsSync(p)) return fs.readFileSync(p);
  return null;
}

for (const slug of runs.slice(0, 3)) {
  const saved = JSON.parse(fs.readFileSync(path.join(RUNS, slug, 'article.json'), 'utf8'));
  const pdf = pdfFor(saved);
  test(`replay ${slug} gives the saved verdicts`, { skip: !pdf && 'PDF not available offline' }, async () => {
    const trace = JSON.parse(fs.readFileSync(path.join(RUNS, slug, 'trace.json'), 'utf8'));
    const queue = [...trace];
    const transport = async ({ stage }) => {
      const i = queue.findIndex((t) => t.stage === stage);
      assert.ok(i >= 0, `no recorded ${stage} response left`);
      const [rec] = queue.splice(i, 1);
      return { data: rec.data, usage: rec.usage, seconds: rec.seconds, usd: rec.usd };
    };
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'thaw-'));
    const events = [];
    const a = await runPipeline({ pdf, source: saved.source, slug, outDir, transport, emit: (e) => events.push(e) });
    assert.equal(a.figures.length, saved.figures.length);
    for (let i = 0; i < a.figures.length; i++) {
      assert.equal(a.figures[i].verification.status, saved.figures[i].verification.status, `${a.figures[i].paperLabel} status`);
    }
    assert.ok(events.some((e) => e.type === 'done'));
    assert.ok(fs.existsSync(path.join(outDir, 'f1.png')) || !a.figures.length);
    fs.rmSync(outDir, { recursive: true, force: true });
  });
}

test('a non-PDF upload is refused with a plain message', async () => {
  await assert.rejects(runPipeline({ pdf: Buffer.from('hello'), outDir: os.tmpdir(), slug: 'x' }), /not a PDF/);
  await assert.rejects(runPipeline({ pdf: Buffer.alloc(0), outDir: os.tmpdir(), slug: 'x' }), /empty/);
  await assert.rejects(runPipeline({ pdf: Buffer.from('%PDF-1.4\n garbage'), outDir: os.tmpdir(), slug: 'x' }), /could not be opened/);
});
