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

/** Program output as a plain JSON-friendly value; thrown errors become { error }. */
function runProgram(compiled, inputs, outputs) {
  try {
    return { values: compiled.run(inputs), thrown: null };
  } catch (err) {
    if (!(err instanceof CalcError)) throw err;
    return { values: Object.fromEntries(outputs.map((o) => [o.name, { error: err.message }])), thrown: err.message };
  }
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
  const unsupportedCells = new Set(oracle.unsupported.map((u) => u.cell));
  const result = { total: 0, matched: 0, mismatched: 0, unsupported: 0, cases: [], tolerance: TOLERANCE, perOutput, byKind: {} };

  try {
    for (const c of cases) {
      result.total++;
      oracle.setInputs(toInputCells(spec, c.inputs));
      const expectedList = oracle.getMany(outCells);
      // An output the oracle cannot compute (#NAME? from a missing function) proves nothing either way.
      if (unsupportedCells.size && expectedList.some((v) => isError(v) && v.error === '#NAME?')) {
        result.unsupported++;
        continue;
      }
      const { values } = runProgram(compiled, c.inputs, outputs);
      const diffs = outputs.filter((o, k) => !sameValue(expectedList[k], values[o.name]));
      const kind = (result.byKind[c.kind] ||= { total: 0, mismatched: 0 });
      kind.total++;
      if (!diffs.length) { result.matched++; continue; }
      result.mismatched++;
      kind.mismatched++;
      for (const o of diffs) perOutput[o.name]++;
      if (result.cases.length < maxReported) {
        result.cases.push({
          inputs: c.inputs,
          kind: c.kind,
          expected: Object.fromEntries(outputs.map((o, k) => [o.name, show(expectedList[k])])),
          actual: Object.fromEntries(outputs.map((o) => [o.name, show(values[o.name])])),
          differs: diffs.map((o) => o.name),
          trace: oracle.trace(diffs[0].cell),
        });
      }
    }
  } finally {
    oracle.setInputs(Object.fromEntries(spec.inputs.map((i, k) => [i.cell, isError(original[k]) ? null : original[k]])));
    if (!given) oracle.close();
  }
  result.unsupportedFunctions = oracle.unsupported;
  result.ms = Math.round(performance.now() - started);
  return result;
}
