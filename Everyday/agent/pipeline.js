// The pipeline: parse → graph → understand → translate → prove → repair loop → audit → explain → diff.
// Model understands and translates; code checks and counts.
import { createLedger, ClaudeError, MODELS, claudeMode } from './claude.js';
import { understand } from './understand.js';
import { translate } from './translate.js';
import { repair, MAX_REPAIR_ROUNDS } from './repair.js';
import { triageIssues, splitByVerdict, TRIAGE_MODEL } from './explain.js';

export const PIPELINE_TIMEOUT_MS = 4 * 60 * 1000;
export const CASES = 10000;

export class PipelineError extends Error {
  constructor(message, { userMessage, retryHint, stage, code, cause } = {}) {
    super(message);
    this.name = 'PipelineError';
    this.userMessage = userMessage || message;
    this.retryHint = retryHint || 'Try again.';
    this.stage = stage;
    this.code = code || 'pipeline_error';
    if (cause) this.cause = cause;
  }
}

let coreModule = null;
export async function loadCore() {
  if (!coreModule) coreModule = await import('../core/index.js');
  return coreModule;
}

const STAGES = {
  parse: { at: 0.02, msg: 'Reading the spreadsheet' },
  graph: { at: 0.06, msg: 'Tracing which cells feed which' },
  understand: { at: 0.10, msg: 'Claude is reading the sheet: inputs, results, business steps' },
  prepare: { at: 0.28, msg: 'Preparing 10,000 test inputs from the sheet' },
  translate: { at: 0.30, msg: 'Claude is writing the program' },
  prove: { at: 0.55, msg: 'Checking the program against the sheet on 10,000 inputs' },
  repair: { at: 0.62, msg: 'Showing Claude the inputs where it differs' },
  audit: { at: 0.85, msg: 'Looking for mistakes in the sheet' },
  explain: { at: 0.92, msg: 'Claude is reviewing each suspicious cell: real mistake or on purpose?' },
  diff: { at: 0.96, msg: 'Comparing with the previous version' },
  done: { at: 1, msg: 'Done' },
};

const fmt = (n) => Number(n || 0).toLocaleString('en-US');


/** Normalize what compileProgram returns into a function(input) → outputs. */
function asCalculate(compiled) {
  if (typeof compiled === 'function') return compiled;
  if (compiled && typeof compiled.calculate === 'function') return compiled.calculate;
  if (compiled && typeof compiled.run === 'function') return (i) => compiled.run(i);
  if (compiled && compiled.error) throw new Error(compiled.error);
  throw new Error('compileProgram returned no function');
}

/** Which outputs differ in the listed mismatches, most frequent first. */
function mismatchSummary(proof, spec) {
  const counts = new Map();
  if (proof.perOutput) for (const [k, n] of Object.entries(proof.perOutput)) if (n) counts.set(k, -n); // negative = authoritative, sorted below
  for (const c of proof.cases || []) {
    const exp = c.expected || {}; const act = c.actual || {};
    for (const k of Object.keys(exp)) {
      const a = act[k]; const e = exp[k];
      const same = typeof a === 'number' && typeof e === 'number' ? Math.abs(a - e) <= 1e-9 * Math.max(1, Math.abs(e)) : a === e;
      if (!same && !proof.perOutput) counts.set(k, (counts.get(k) || 0) + 1);
    }
    if (c.error) counts.set('error', (counts.get('error') || 0) + 1);
  }
  const top = [...counts.entries()].sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).map(([k]) => k).filter((k) => k !== 'error');
  const named = top.slice(0, 2).map((k) => {
    const o = spec.outputs.find((x) => x.name === k);
    return o ? `${o.label} (${o.cell})` : k;
  });
  // rounding-only differences?
  let roundingOnly = (proof.cases || []).length > 0;
  for (const c of proof.cases || []) {
    for (const k of Object.keys(c.expected || {})) {
      const a = c.actual?.[k]; const e = c.expected[k];
      if (typeof a !== 'number' || typeof e !== 'number') { if (a !== e) roundingOnly = false; continue; }
      if (Math.abs(a - e) > 0.01 * Math.max(1, Math.abs(e)) && Math.abs(a - e) > 0.51) roundingOnly = false;
    }
  }
  return { named, roundingOnly, hasErrors: counts.has('error') };
}

export function statusFrom(proof, spec, { compileError } = {}) {
  if (!proof || !proof.total) {
    return { status: 'failed', statusLine: compileError ? `The program Claude wrote does not run: ${String(compileError).slice(0, 160)}` : 'Could not check the program against the sheet.' };
  }
  if (proof.matched === proof.total && !proof.unsupported) {
    return { status: 'proved', statusLine: `Proved: matches the sheet on all ${fmt(proof.total)} inputs.` };
  }
  if (proof.matched === 0) {
    return { status: 'failed', statusLine: `The program does not match the sheet on any of ${fmt(proof.total)} inputs.` };
  }
  const diff = proof.total - proof.matched;
  const s = mismatchSummary(proof, spec);
  let where = '';
  if (s.named.length) where = ` in ${s.roundingOnly ? 'rounding of ' : ''}${s.named.join(' and ')}`;
  else if (s.hasErrors) where = ' (the program errors on them)';
  const unsupported = proof.unsupported ? `; ${fmt(proof.unsupported)} could not be computed by the checker` : '';
  return { status: 'partial', statusLine: `Matches the sheet on ${fmt(proof.matched)} of ${fmt(proof.total)} inputs; ${fmt(diff)} differ${where}${unsupported}.` };
}

function workbookMeta(wb, graph) {
  return {
    fileName: wb.fileName,
    format: wb.format,
    sheets: wb.sheets.map((s) => {
      const cells = Object.values(s.cells || {});
      return { name: s.name, ref: s.ref, cells: cells.length, formulas: cells.filter((c) => c.f).length };
    }),
    formulaCells: graph?.formulaCells?.length || 0,
    flags: wb.flags,
    warnings: wb.warnings || [],
  };
}

/**
 * runPipeline({ buffer, fileName, toolId, version?, previous? }, onProgress) → Run
 * onProgress({ stage, progress, message, round? })
 */
export async function runPipeline(opts, onProgress = () => {}, deps = {}) {
  const { buffer, fileName, toolId, previous } = opts;
  const version = opts.version || (previous ? (previous.version || 0) + 1 : 1);
  const timeoutMs = opts.timeoutMs || PIPELINE_TIMEOUT_MS;
  const nCases = opts.cases || CASES;
  const ledger = createLedger();
  const t0 = Date.now();
  const stages = {};
  const ac = new AbortController();
  let currentStage = 'parse';

  const emit = (stage, extra = {}) => {
    currentStage = stage;
    const s = STAGES[stage] || {};
    try { onProgress({ stage, progress: extra.progress ?? s.at, message: extra.message || s.msg, ...extra }); } catch { /* listener errors never break the run */ }
  };
  const timed = async (stage, fn, extra) => {
    emit(stage, extra);
    if (ac.signal.aborted) throw new PipelineError('timeout', { userMessage: `This sheet took longer than ${Math.round(timeoutMs / 60000)} minutes to process.`, retryHint: 'Try again, or try a smaller sheet.', stage, code: 'timeout' });
    const s = Date.now();
    try { return await fn(); } finally { stages[stage] = (stages[stage] || 0) + (Date.now() - s); }
  };

  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      ac.abort();
      reject(new PipelineError('Pipeline timeout', { userMessage: `This sheet took longer than ${Math.round(timeoutMs / 60000)} minutes to process (stopped at: ${STAGES[currentStage]?.msg || currentStage}).`, retryHint: 'Try again, or try a smaller sheet.', stage: currentStage, code: 'timeout' }));
    }, timeoutMs);
    timer.unref?.();
  });

  const work = async () => {
    const core = deps.core || await loadCore();

    // 1. parse
    const workbook = await timed('parse', async () => {
      try { return await core.parseWorkbook(buffer, fileName); } catch (err) {
        throw new PipelineError(`parse: ${err.message}`, { userMessage: err.userMessage || 'This file could not be read as a spreadsheet (xlsx, xls, xlsm, ods or csv).', retryHint: 'Open it in Excel, save as .xlsx and upload again.', stage: 'parse', code: 'parse', cause: err });
      }
    });

    // 2. graph + sheet map
    const { graph, map } = await timed('graph', async () => {
      const g = await core.buildGraph(workbook);
      const m = await core.sheetMap(workbook, g);
      return { graph: g, map: typeof m === 'string' ? m : (m?.text ?? JSON.stringify(m)) };
    });
    if (!graph.formulaCells?.length) {
      throw new PipelineError('no formulas', { userMessage: 'This sheet has no formulas, so there is no calculation to turn into a tool.', retryHint: 'Upload the sheet that does the calculation (with formulas, not pasted values).', stage: 'graph', code: 'no_formulas' });
    }

    // 3. understand
    const u = await timed('understand', () => understand({ workbook, graph, sheetMap: map, previousSpec: previous?.spec, ledger, signal: ac.signal }));
    const spec = u.spec;
    if (!spec.outputs.length) throw new PipelineError('no outputs', { userMessage: 'Could not find any result cells (formulas) to turn into a tool.', retryHint: 'Check that the sheet computes its totals with formulas.', stage: 'understand', code: 'no_outputs' });

    // 4. oracle + cases (code)
    const { oracle, cases } = await timed('prepare', async () => {
      const o = await core.createOracle(workbook, { graph });
      const c = await core.makeCases(spec, graph, { n: nCases });
      return { oracle: o, cases: c };
    });

    const proveProgram = async (program) => {
      let compiled;
      try { compiled = await core.compileProgram(program); asCalculate(compiled); } catch (err) {
        return { proof: null, compileError: err.userMessage || err.message || String(err) };
      }
      try {
        let proof = await core.prove({ workbook, spec, program: compiled, cases, oracle });
        // The sandbox has a tiny per-call time limit; a GC pause can fail a case with "timeout".
        // If every reported mismatch is such a timeout, check once more before blaming the program.
        const isTimeout = (v) => v && typeof v === 'object' && /timeout/i.test(String(v.error || ''));
        const onlyTimeouts = proof.mismatched > 0 && proof.mismatched <= (proof.cases || []).length
          && proof.cases.every((c) => Object.values(c.actual || {}).some(isTimeout));
        if (onlyTimeouts) {
          const again = await core.prove({ workbook, spec, program: compiled, cases, oracle });
          if (again.matched >= proof.matched) proof = { ...again, retriedTimeouts: proof.mismatched };
        }
        return { proof };
      } catch (err) {
        return { proof: null, compileError: err.message || String(err) };
      }
    };

    // 5. translate (round 0 = first draft = what a single prompt gives)
    const tr = await timed('translate', () => translate({ spec, graph, workbook, xlHelpersDoc: core.xlHelpersDoc, ledger, signal: ac.signal }));
    let program = tr.program;
    let notes = tr.notes;
    let res = await timed('prove', () => proveProgram(program));
    const rounds = [{ round: 0, matched: res.proof?.matched || 0, total: res.proof?.total || cases.length, note: res.compileError ? `First draft did not run: ${res.compileError.slice(0, 160)}` : 'First draft (one prompt)' }];
    const firstDraftProgram = program;
    let best = { program, proof: res.proof, compileError: res.compileError, notes };

    // 6. repair loop
    for (let r = 1; r <= MAX_REPAIR_ROUNDS; r++) {
      const done = best.proof && best.proof.matched === best.proof.total && !best.proof.unsupported;
      if (done) break;
      if (ac.signal.aborted) break;
      if (Date.now() - t0 > timeoutMs - 45000) { rounds.push({ round: r, matched: best.proof?.matched || 0, total: best.proof?.total || cases.length, note: 'Stopped: out of time' }); break; }
      let rp;
      try {
        rp = await timed('repair', () => repair({
          spec, graph, workbook, xlHelpersDoc: core.xlHelpersDoc,
          program, proof: res.proof, compileError: res.compileError,
          round: r, ledger, signal: ac.signal,
        }), { message: `Repair round ${r} of ${MAX_REPAIR_ROUNDS}: showing Claude ${res.compileError ? 'the error' : `${fmt(res.proof?.mismatched)} inputs where it differs`}`, round: r, progress: STAGES.repair.at + (r - 1) * 0.07 });
      } catch (err) {
        // A failed repair call keeps the best program so far (honest partial status) instead of losing the run.
        if (ac.signal.aborted) throw err;
        rounds.push({ round: r, matched: best.proof?.matched || 0, total: best.proof?.total || cases.length, note: `Repair stopped: ${err.userMessage || err.message}` });
        break;
      }
      program = rp.program;
      res = await timed('prove', () => proveProgram(program), { message: `Re-checking repaired program (round ${r})`, round: r });
      rounds.push({ round: r, matched: res.proof?.matched || 0, total: res.proof?.total || cases.length, note: res.compileError ? `Did not run: ${res.compileError.slice(0, 160)}` : (rp.notes || 'Repaired').slice(0, 240) });
      const better = res.proof && (!best.proof || res.proof.matched >= best.proof.matched);
      if (better) best = { program, proof: res.proof, compileError: null, notes: rp.notes || notes };
    }

    const { status, statusLine } = statusFrom(best.proof, spec, { compileError: best.compileError });

    // 7. audit + fix impact (code)
    let issues = await timed('audit', async () => {
      let list = [];
      try { list = (await core.auditWorkbook(workbook, graph, oracle)) || []; } catch (err) { console.warn('[pipeline] audit failed:', err.message); return []; }
      let measured = 0;
      for (const issue of list) {
        if (!issue.fix || ac.signal.aborted || measured >= 10) continue;
        measured++;
        try {
          const impact = await core.measureFixImpact(workbook, spec, issue, cases.slice(0, 1000));
          if (impact) issue.impact = impact;
        } catch (err) { console.warn('[pipeline] measureFixImpact failed:', issue.id, err.message); }
      }
      return list;
    });

    // 8. triage (model judges each candidate: error / check / intentional; numbers stay from code)
    let intentional = [];
    let triageNote = null;
    if (issues.length) {
      // Triage gets its own budget: a slow review must never throw away a finished proof.
      const triageBudget = Math.max(5000, Math.min(90000, timeoutMs - (Date.now() - t0) - 20000));
      const triageSignal = AbortSignal.any([ac.signal, AbortSignal.timeout(triageBudget)]);
      const ex = await timed('explain', () => triageIssues({ issues, workbook, graph, spec, ledger, signal: triageSignal }));
      ({ issues, intentional } = splitByVerdict(ex.issues));
      if (ex.error) triageNote = `Issues were not reviewed by Claude (${ex.error}); showing what the checks found.`;
    }

    const run = {
      toolId,
      version,
      createdAt: new Date().toISOString(),
      source: 'live',
      claudeMode: claudeMode(),
      models: { understand: MODELS.understand, translate: MODELS.translate, repair: MODELS.repair, triage: TRIAGE_MODEL },
      cost: null,
      timing: null,
      workbookMeta: workbookMeta(workbook, graph),
      spec,
      specWarnings: u.warnings,
      program: best.program,
      programNotes: best.notes,
      firstDraftProgram,
      rounds,
      proof: best.proof || { total: 0, matched: 0, mismatched: 0, unsupported: 0, cases: [], tolerance: null, ms: 0 },
      issues,
      intentional,
      ...(triageNote ? { triageNote } : {}),
      status,
      statusLine,
    };

    // 9. diff vs previous version
    if (previous && previous.spec && opts.previousBuffer) {
      try {
        run.diff = await timed('diff', async () => {
          const prevWorkbook = await core.parseWorkbook(opts.previousBuffer, opts.previousFileName || previous.workbookMeta?.fileName || 'previous.xlsx');
          return core.diffVersions({ a: { workbook: prevWorkbook, spec: previous.spec }, b: { workbook, spec }, n: 2000, against: previous.version });
        });
      } catch (err) { console.warn('[pipeline] diff failed:', err.message); }
    }
    try { oracle.close?.(); } catch { /* ignore */ }
    return run;
  };

  try {
    const run = await Promise.race([work(), timeout]);
    const totals = ledger.totals();
    run.cost = { usd: totals.usd, inputTokens: totals.inputTokens, outputTokens: totals.outputTokens, cacheReadTokens: totals.cacheReadTokens, cacheWriteTokens: totals.cacheWriteTokens, calls: totals.calls };
    run.timing = { totalMs: Date.now() - t0, stages, claudeMs: totals.ms };
    run.calls = ledger.calls.map((c) => ({ stage: c.stage, model: c.model, ms: c.ms, usd: c.usd, inputTokens: c.usage?.input_tokens, outputTokens: c.usage?.output_tokens, replayed: !!c.replayed }));
    emit('done', { progress: 1, message: run.statusLine });
    return run;
  } catch (err) {
    ac.abort();
    const e = err instanceof PipelineError ? err
      : err instanceof ClaudeError ? new PipelineError(err.message, { userMessage: err.userMessage, retryHint: err.retryHint, stage: currentStage, code: err.code, cause: err })
        : new PipelineError(err?.message || String(err), { userMessage: `Something went wrong while ${(STAGES[currentStage]?.msg || currentStage).toLowerCase()}.`, retryHint: 'Try again; if it repeats, try another sheet.', stage: currentStage, code: 'internal', cause: err });
    e.cost = ledger.totals();
    e.timing = { totalMs: Date.now() - t0, stages };
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

