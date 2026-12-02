// Prove a program equals the sheet: same outputs on every case, sheet computed by the oracle.
import { createOracle, isError } from './oracle.js';
import { compileProgram, CalcError } from './sandbox.js';

export const TOLERANCE = { abs: 1e-6, rel: 1e-9 };
const MAX_REPORTED = 20;

const isErrorLike = (v) => isError(v) || (typeof v === 'number' && !Number.isFinite(v)) || v instanceof CalcError;
const isBlank = (v) => v === null || v === undefined || v === '';

/** Excel-ish equality between the sheet's value (expected) and the program's (actual). */
export function sameValue(expected, actual, tol = TOLERANCE) {
  if (isErrorLike(expected) || isErrorLike(actual)) return isErrorLike(expected) && isErrorLike(actual);
  if (isBlank(expected) && (isBlank(actual) || actual === 0)) return true;
  if (isBlank(actual) && expected === 0) return true;
  if (typeof expected === 'number' && typeof actual === 'number') {
    return Math.abs(expected - actual) <= tol.abs + tol.rel * Math.abs(expected);
  }
  if (typeof expected === 'string' && typeof actual === 'string') return expected.trim() === actual.trim();
  if (typeof expected === 'boolean' || typeof actual === 'boolean') return expected === actual;
  return false;
}

function toInputCells(spec, caseInputs) {
  const cells = {};
  for (const i of spec.inputs) if (Object.prototype.hasOwnProperty.call(caseInputs, i.name)) cells[i.cell] = caseInputs[i.name];
  return cells;
}

const CHUNK = 500;

/** Program outputs for a chunk of cases; a thrown error marks every output of that case as an error. */
function runChunk(compiled, chunk, outputs) {
  const asError = (err) => Object.fromEntries(outputs.map((o) => [o.name, err]));
  if (compiled.runMany) {
    return compiled.runMany(chunk.map((c) => c.inputs)).map((r) => (r.error ? asError(r.error) : r.outputs));
  }
  return chunk.map((c) => {
    try { return compiled.run(c.inputs); } catch (err) {
      if (!(err instanceof CalcError)) throw err;
      return asError(err);
    }
  });
}

const show = (v) => (v instanceof CalcError ? { error: v.message } : typeof v === 'number' && !Number.isFinite(v) ? { error: String(v) } : v === undefined ? null : v);

export function prove({ workbook, spec, program, cases, oracle: given, maxReported = MAX_REPORTED }) {
  const started = performance.now();
  const oracle = given || createOracle(workbook);
  const compiled = typeof program === 'string' ? compileProgram(program) : program;
  const outputs = spec.outputs || [];
  const outCells = outputs.map((o) => o.cell);
  const original = oracle.getMany(spec.inputs.map((i) => i.cell));
  const perOutput = Object.fromEntries(outputs.map((o) => [o.name, 0]));
  const hasUnsupported = oracle.unsupported.length > 0;
  const result = { total: 0, matched: 0, mismatched: 0, unsupported: 0, cases: [], tolerance: TOLERANCE, perOutput, byKind: {} };

  const checkCase = (c, values) => {
    result.total++;
    oracle.setInputs(toInputCells(spec, c.inputs));
    const expected = oracle.getMany(outCells);
    // An output the oracle cannot compute (#NAME? from a missing function) proves nothing either way.
    if (hasUnsupported && expected.some((v) => isError(v) && v.error === '#NAME?')) {
      result.unsupported++;
      return;
    }
    const diffs = outputs.filter((o, k) => !sameValue(expected[k], values[o.name]));
    const kind = (result.byKind[c.kind] ||= { total: 0, mismatched: 0 });
    kind.total++;
    if (!diffs.length) { result.matched++; return; }
    result.mismatched++;
    kind.mismatched++;
    for (const o of diffs) perOutput[o.name]++;
    if (result.cases.length < maxReported) {
      result.cases.push({
        inputs: c.inputs,
        kind: c.kind,
        expected: Object.fromEntries(outputs.map((o, k) => [o.name, show(expected[k])])),
        actual: Object.fromEntries(outputs.map((o) => [o.name, show(values[o.name])])),
        differs: diffs.map((o) => o.name),
        trace: oracle.trace(diffs[0].cell),
      });
    }
  };

  try {
    for (let start = 0; start < cases.length; start += CHUNK) {
      const chunk = cases.slice(start, start + CHUNK);
      const actual = runChunk(compiled, chunk, outputs);
      chunk.forEach((c, k) => checkCase(c, actual[k]));
    }
  } finally {
    oracle.setInputs(Object.fromEntries(spec.inputs.map((i, k) => [i.cell, isError(original[k]) ? null : original[k]])));
    if (!given) oracle.close();
  }
  result.unsupportedFunctions = oracle.unsupported;
  result.ms = Math.round(performance.now() - started);
  return result;
}
