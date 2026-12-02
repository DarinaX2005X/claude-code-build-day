// The whole pipeline: PDF in, living article out. Every step reports what it found through `emit`.
import fs from 'node:fs/promises';
import path from 'node:path';
import { readPaper, digitizeFigure, buildSimulation, writeArticle } from './stages.js';
import { MODELS } from './claude.js';
import { assertPdf, pageCount, renderPage, cropPng, MAX_PAGES, InputError } from './pdf.js';
import { staticCheck, runSandboxed } from './sandbox.js';
import { checkShape, compare, feedbackText, describe, round, THRESHOLDS } from './compare.js';

const MAX_REPAIRS = 2;

export function slugify(s) {
  return String(s).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 60) || 'paper';
}

// options: {pdf: Buffer, source: {arxivId?, absUrl?, pdfUrl?, license?, fileName?}, outDir, slug, emit, transport, signal, maxFigures}
export async function runPipeline(options) {
  const { pdf, source = {}, outDir, emit = () => {}, transport, signal, maxFigures = 2 } = options;
  const t0 = Date.now();
  const stages = [];
  const log = [];
  const say = (stage, kind, text, extra = {}) => {
    const entry = { t: (Date.now() - t0) / 1000, stage, kind, text, ...extra };
    log.push(entry);
    emit({ type: 'log', ...entry });
  };
  const stageStart = (stage, text) => emit({ type: 'stage', stage, state: 'start', model: MODELS[stage] ?? null, text });
  const stageDone = (stage, rec) => {
    if (rec) stages.push({ stage, model: rec.model, seconds: round(rec.seconds), inputTokens: rec.usage?.input_tokens ?? 0, outputTokens: rec.usage?.output_tokens ?? 0, usd: Number(rec.usd.toFixed(5)) });
    emit({ type: 'stage', stage, state: 'done', seconds: rec?.seconds, usd: rec?.usd });
  };
  const traces = [];
  const keep = (stage, rec, extra = {}) => traces.push({ stage, ...extra, data: rec.data, usage: rec.usage, seconds: rec.seconds, usd: rec.usd });

  // ---- 0. Open the PDF ----
  stageStart('open', 'Opening the PDF');
  assertPdf(pdf);
  const pages = await pageCount(pdf);
  if (pages > MAX_PAGES) throw new InputError(`The PDF has ${pages} pages; Thaw reads papers up to ${MAX_PAGES} pages.`, 'too_long');
  say('open', 'found', `${pages} pages, ${(pdf.length / 1048576).toFixed(1)} MB`);
  stageDone('open');

  // ---- 1. Read ----
  stageStart('read', 'Reading the paper and its figures');
  const readRec = await readPaper({ pdf, transport, signal });
  keep('read', readRec);
  const read = readRec.data;
  stageDone('read', readRec);
  say('read', 'found', `“${read.title}” — ${read.authors.slice(0, 3).join(', ')}${read.authors.length > 3 ? ' et al.' : ''}, ${read.year}`);
  say('read', 'found', `Mechanism: ${read.mechanism.name}`);
  for (const eq of read.mechanism.equations.slice(0, 4)) say('read', 'equation', eq);
  for (const f of read.figures) say('read', f.reproducible === 'no' ? 'skip' : 'found', `${f.label} [p. ${f.page}]: ${f.reproducible === 'no' ? 'not rebuildable — ' + f.reason : f.reason}`);
  for (const w of read.warnings) say('read', 'warn', w);

  const chosen = read.chosen.map((label) => read.figures.find((f) => f.label === label)).filter(Boolean).filter((f) => f.reproducible !== 'no').slice(0, maxFigures);
  if (!chosen.length) {
    say('read', 'warn', 'No figure in this paper can be rebuilt from its own equations and parameters.');
  }

  await fs.mkdir(outDir, { recursive: true });
  const figures = [];
  let figIndex = 0;
  for (const fig of chosen) {
    figIndex += 1;
    const id = `f${figIndex}`;
    const modelKeys = fig.curves.filter((c) => c.source === 'model').map((c) => c.key);

    // ---- 2. Digitize ----
    stageStart('digitize', `Reading numbers off ${fig.label}`);
    const rendered = await renderPage(pdf, fig.page, 3);
    let cropBox = fig.bbox, cropPad = 0.02;
    let crop = cropPng(rendered, cropBox, cropPad);
    let digRec = await digitizeFigure({ image: crop, figure: fig, transport, signal });
    if (!digRec.data.figureVisible) {
      say('digitize', 'warn', `The crop of ${fig.label} missed the plot; reading the whole page instead.`);
      cropBox = [0, 0, 1, 1]; cropPad = 0;
      crop = cropPng(rendered, cropBox, cropPad);
      digRec = await digitizeFigure({ image: crop, figure: fig, transport, signal });
    }
    keep('digitize', digRec, { figure: id });
    const dig = digRec.data;
    await fs.writeFile(path.join(outDir, `${id}.png`), crop);
    stageDone('digitize', digRec);
    const nPts = dig.series.reduce((a, s) => a + s.points.length, 0);
    say('digitize', 'found', `${fig.label}: ${dig.series.length} curves, ${nPts} points; x ${dig.axes.x.min}–${dig.axes.x.max}${dig.axes.x.scale === 'log' ? ' (log)' : ''}, y ${dig.axes.y.min}–${dig.axes.y.max}${dig.axes.y.scale === 'log' ? ' (log)' : ''}`, { figure: id, image: `${id}.png` });
    if (dig.readingNotes) say('digitize', 'note', dig.readingNotes, { figure: id });
    emit({ type: 'digitized', figure: id, label: fig.label, axes: dig.axes, series: dig.series.map((s) => ({ ...s, source: fig.curves.find((c) => c.key === s.key)?.source ?? 'model' })), image: `${id}.png` });

    // ---- 3. Build + 4. Verify, with repairs ----
    const attempts = [];
    let best = null;
    let feedback = null;
    let previousCode = null;
    for (let n = 1; n <= 1 + MAX_REPAIRS; n++) {
      stageStart('build', n === 1 ? `Writing a simulation of ${fig.label}` : `Repairing the simulation (attempt ${n})`);
      const buildRec = await buildSimulation({ read, figure: fig, digitized: dig, image: crop, feedback, previousCode, transport, signal });
      keep('build', buildRec, { figure: id, attempt: n });
      stageDone('build', buildRec);
      const b = buildRec.data;
      // Sliders keep the paper's value exactly as quoted, whatever the builder wrote.
      for (const p of b.params) {
        const stated = fig.params.find((q) => q.key === p.key);
        if (stated) { p.paperValue = stated.value; p.source = { page: stated.page, quote: stated.quote }; }
        if (!(p.min <= p.paperValue)) p.min = Math.min(p.paperValue, p.min || 0);
        if (!(p.max >= p.paperValue)) p.max = Math.max(p.paperValue * 2 || 1, p.max || 1);
        if (!(p.step > 0)) p.step = (p.max - p.min) / 200 || 0.01;
      }
      say('build', 'found', `simulate() — ${b.code.split('\n').length} lines, ${b.params.length} sliders`, { figure: id, attempt: n });
      for (const a of b.assumptions.slice(0, 3)) say('build', 'assume', a, { figure: id });

      stageStart('verify', `Checking against ${fig.label}`);
      const paperP = Object.fromEntries(b.params.map((p) => [p.key, p.paperValue]));
      const exploreP = { ...paperP, ...Object.fromEntries(b.explore.params.map((q) => [q.key, q.value])) };
      const problems = staticCheck(b.code);
      let attempt;
      let liveResult = null;
      if (problems.length) {
        attempt = { n, status: 'failed', note: problems.join(' ') };
        feedback = problems.join('\n');
      } else {
        let runs;
        try { runs = await runSandboxed(b.code, [paperP, exploreP]); } catch (e) { runs = [{ ok: false, error: e.message }]; }
        const [atPaper, atExplore] = runs;
        if (atPaper.ok) liveResult = atPaper.result;
        if (!atPaper.ok) {
          attempt = { n, status: 'failed', note: `simulate() failed: ${atPaper.error}` };
          feedback = attempt.note;
        } else {
          const shape = checkShape(atPaper.result, modelKeys);
          if (shape.length) {
            attempt = { n, status: 'failed', note: shape.join(' ') };
            feedback = shape.join('\n');
          } else {
            const cmp = compare(atPaper.result, dig, modelKeys);
            attempt = {
              n, status: cmp.status, worstNrmse: cmp.worstNrmse, coverage: cmp.coverage, ms: Math.round(atPaper.ms),
              nrmse: Object.fromEntries(Object.entries(cmp.perSeries).map(([k, s]) => [k, s.nrmse])),
              note: feedbackText(cmp),
            };
            feedback = feedbackText(cmp);
            if (!best || (cmp.worstNrmse ?? 9) < (best.cmp.worstNrmse ?? 9)) best = { cmp, build: b, atPaper: atPaper.result, atExplore: atExplore?.ok ? atExplore.result : null, n };
          }
        }
      }
      attempt.code = b.code;
      attempt.params = b.params.map((p) => ({ key: p.key, paperValue: p.paperValue }));
      attempts.push(attempt);
      previousCode = b.code;
      if (!best && n === 1 + MAX_REPAIRS) best = { cmp: null, build: b, atPaper: null, atExplore: null, n };
      const pct = attempt.worstNrmse != null ? `${(attempt.worstNrmse * 100).toFixed(1)}% off` : attempt.note;
      say('verify', attempt.status === 'reproduced' ? 'check' : attempt.status === 'partial' ? 'warn' : 'fail', `Attempt ${n}: ${attempt.status} — ${pct}`, { figure: id, attempt: n });
      emit({ type: 'attempt', figure: id, attempt, code: b.code, params: b.params, live: liveResult });
      stageDone('verify');
      if (attempt.status === 'reproduced') break;
    }

    const b = best.build;
    const status = best.cmp?.status ?? 'failed';
    const worst = best.cmp?.worstNrmse;
    const note = status === 'reproduced'
      ? `At the paper's parameters the live figure matches ${fig.label} within ${(worst * 100).toFixed(1)}% of the y-axis span.`
      : status === 'partial'
        ? `The live figure follows ${fig.label} but differs by up to ${(worst * 100).toFixed(1)}% of the y-axis span; treat exact values with care.`
        : `Thaw could not reproduce ${fig.label}${worst != null ? ` (closest attempt is ${(worst * 100).toFixed(0)}% off)` : ''}. The sliders still run the model as written, but it does not match the paper.`;
    const dataCurves = fig.curves.filter((c) => c.source === 'data').map((c) => c.key);
    figures.push({
      id,
      paperLabel: fig.label,
      page: fig.page,
      caption: fig.caption,
      image: `${id}.png`,
      crop: { bbox: cropBox, pad: cropPad, scale: 3 },
      axes: dig.axes,
      params: b.params.map((p) => ({ key: p.key, label: p.label, unit: p.unit, min: p.min, max: p.max, step: p.step, paperValue: p.paperValue, source: p.source ?? null })),
      series: fig.curves.map((c) => ({ key: c.key, label: c.label, source: c.source })),
      code: b.code,
      digitized: Object.fromEntries(dig.series.map((s) => [s.key, s.points])),
      dataSeries: dataCurves,
      assumptions: b.assumptions,
      verification: { status, worstNrmse: worst ?? null, nrmse: best.cmp ? Object.fromEntries(Object.entries(best.cmp.perSeries).map(([k, s]) => [k, s.nrmse])) : {}, thresholds: THRESHOLDS, attempts, firstAttemptStatus: attempts[0].status, note, readingNotes: dig.readingNotes },
      explore: { label: b.explore.label, params: Object.fromEntries(b.explore.params.map((q) => [q.key, q.value])), why: b.explore.why, measured: describe(best.atExplore, modelKeys), md: '' },
      measured: describe(best.atPaper, modelKeys),
    });
    emit({ type: 'figure', figure: id, status, note });
  }

  // ---- 5. Write ----
  stageStart('write', 'Writing the article');
  let written;
  if (figures.length) {
    const writeRec = await writeArticle({ read, figures, transport, signal });
    keep('write', writeRec);
    stageDone('write', writeRec);
    written = writeRec.data;
    for (const e of written.exploreText) { const f = figures.find((x) => x.id === e.figureId); if (f) f.explore.md = e.md; }
    const ids = new Set(figures.map((f) => f.id));
    written.blocks = written.blocks.filter((bl) => bl.type === 'text' ? bl.md.trim() : ids.has(bl.figureId));
    for (const f of figures) if (!written.blocks.some((bl) => bl.type === 'figure' && bl.figureId === f.id)) written.blocks.push({ type: 'figure', figureId: f.id, heading: '', md: '' });
  } else {
    stageDone('write');
    written = { title: read.title, dek: 'No figure in this paper could be rebuilt as a simulation.', blocks: [{ type: 'text', heading: 'What the paper is about', md: read.plainSummary, figureId: '' }] };
  }
  say('write', 'done', `${written.blocks.filter((b) => b.type === 'text').length} text blocks, ${figures.length} live figures`);

  const totalUsd = stages.reduce((a, s) => a + s.usd, 0);
  const article = {
    slug: options.slug,
    saved: false,
    createdAt: new Date().toISOString(),
    source: { arxivId: source.arxivId ?? null, title: read.title, authors: read.authors, year: read.year, field: read.field, absUrl: source.absUrl ?? null, pdfUrl: source.pdfUrl ?? null, license: source.license ?? null, fileName: source.fileName ?? null, pages },
    summary: read.plainSummary,
    mechanism: read.mechanism,
    warnings: read.warnings,
    otherFigures: read.figures.filter((f) => !chosen.includes(f)).map((f) => ({ label: f.label, page: f.page, reproducible: f.reproducible, reason: f.reason })),
    article: { title: written.title, dek: written.dek, blocks: written.blocks.map((bl) => bl.type === 'figure' ? { type: 'figure', figureId: bl.figureId } : { type: 'text', heading: bl.heading || '', md: bl.md }) },
    figures,
    run: { models: MODELS, stages, totalUsd: Number(totalUsd.toFixed(4)), totalSeconds: round((Date.now() - t0) / 1000) },
    log,
  };
  await fs.writeFile(path.join(outDir, 'article.json'), JSON.stringify(article, null, 2));
  await fs.writeFile(path.join(outDir, 'trace.json'), JSON.stringify(traces, null, 2));
  emit({ type: 'done', slug: options.slug, totalUsd: article.run.totalUsd, totalSeconds: article.run.totalSeconds });
  return article;
}
