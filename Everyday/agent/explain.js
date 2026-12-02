// Stage "triage": code finds issue CANDIDATES; Claude judges each one with the cell, its formula,
// its neighbours and labels: 'error' | 'intentional' | 'check', plus a title and one plain sentence why.
// Numbers (evidence, impact) stay from code; the model never changes them.
import { callClaude } from './claude.js';
import { decodeA1, encodeA1, findLabel, getCell, splitAddr } from '../core/index.js';

export const TRIAGE_CAP = 40;
// Sonnet 5.5, not Haiku: on the Enron cost estimate Haiku called correct sub-totals 'error' (see eval notes).
export const TRIAGE_MODEL = 'claude-sonnet-5-5';
export const VERDICT_ORDER = { error: 0, check: 1, intentional: 2 };

const TRIAGE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['issues'],
  properties: {
    issues: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'verdict', 'title', 'why'],
        properties: {
          id: { type: 'string' },
          verdict: { type: 'string', enum: ['error', 'intentional', 'check'] },
          title: { type: 'string', description: 'Max ~8 words, plain business language' },
          why: { type: 'string', description: 'One plain sentence explaining the verdict, citing the cell' },
        },
      },
    },
  },
};

export const TRIAGE_SYSTEM = `You review spreadsheet problems that automated checks flagged in a business sheet (cost estimates, quotes, commissions). The checks are mechanical and over-report: many flags are deliberate layout choices. For each candidate decide:
- "error": the sheet most likely gives a wrong number today or will when inputs change (a total that skips a line item, a row that breaks its column's pattern for no visible reason, a typed number where a calculation belongs).
- "intentional": the difference reads as a deliberate choice (a subtotal row inside a column of line items, an IF that shows a blank instead of 0 for display, a formula row that is a header or section total, empty optional lines that are meant to be 0).
- "check": you cannot tell from what is shown; a person should look.
Judge from the formula, the neighbouring cells, the labels, the evidence and mentionedCells. If a cell a total "skips" is already used by another formula the total includes (e.g. a sub-total that already contains it), adding it again would double count: that is intentional. Write for the business owner: title max ~8 words, "why" is one plain sentence that cites the cell and says what it means for the money. Use only numbers present in the evidence or impact; never invent or recompute numbers. impact.outputsChanged values are shares of tested inputs whose result would change if fixed (0.25 = 25%); if all are 0 or missing, do not mention impact. Write in the language of the sheet labels. Return exactly one entry per candidate id.`;

function show(cell) {
  if (!cell) return 'blank';
  if (cell.f) return `=${cell.f} → ${JSON.stringify(cell.v ?? null)}`;
  return JSON.stringify(cell.v ?? null);
}

/** Cell, label and up to two neighbours on each side (above/below and left/right). */
export function cellContext(workbook, addr) {
  const out = { cell: addr };
  try {
    const { sheet, r, c } = splitAddr(addr);
    const at = (rr, cc) => (rr < 0 || cc < 0 ? null : `${sheet}!${encodeA1(rr, cc)}`);
    out.value = show(getCell(workbook, addr));
    out.label = findLabel(workbook, addr) || '';
    const near = {};
    for (const [dr, dc] of [[-2, 0], [-1, 0], [1, 0], [2, 0], [0, -2], [0, -1], [0, 1], [0, 2]]) {
      const a = at(r + dr, c + dc);
      if (!a) continue;
      const cell = getCell(workbook, a);
      if (cell) near[a.slice(sheet.length + 1)] = show(cell);
    }
    out.neighbours = near;
  } catch { /* context is best effort */ }
  return out;
}

/** Cells the evidence mentions (e.g. the row a SUM skips): value/formula and which formulas already use them. */
export function mentionedCells(issue, workbook, graph) {
  const out = {};
  if (!workbook) return out;
  const sheet = String(issue.cell).slice(0, String(issue.cell).lastIndexOf('!'));
  const refs = new Set();
  const re = /(?<![A-Za-z0-9])([A-Z]{1,3}[0-9]{1,6})(?::([A-Z]{1,3}[0-9]{1,6}))?(?![A-Za-z0-9(])/g;
  for (const m of String(issue.evidence || '').matchAll(re)) {
    if (m[2]) continue; // ranges are already visible in the formula
    refs.add(`${sheet}!${m[1]}`);
  }
  refs.delete(issue.cell);
  const local = (d) => (d.startsWith(`${sheet}!`) ? d.slice(sheet.length + 1) : d);
  for (const a of [...refs].slice(0, 6)) {
    const cell = getCell(workbook, a);
    if (!cell) continue;
    const usedBy = (graph?.dependents?.[a] || []).slice(0, 6).map((d) => {
      const dc = getCell(workbook, d);
      return dc?.f ? `${local(d)} =${dc.f}` : local(d);
    });
    out[local(a)] = { value: show(cell), label: findLabel(workbook, a) || '', usedBy };
  }
  return out;
}

function candidate(issue, workbook, graph) {
  const ctx = workbook ? cellContext(workbook, issue.cell) : { cell: issue.cell };
  const mentioned = mentionedCells(issue, workbook, graph);
  const c = {
    id: String(issue.id),
    kind: issue.kind,
    severity: issue.severity,
    ...ctx,
    evidence: issue.evidence,
  };
  if (Object.keys(mentioned).length) c.mentionedCells = mentioned;
  if (Array.isArray(issue.cells) && issue.cells.length > 1) c.alsoAt = issue.cells.slice(0, 20);
  if (issue.fix) c.suggestedFix = issue.fix;
  if (issue.impact?.outputsChanged) c.impact = issue.impact.outputsChanged;
  return c;
}

const FALLBACK_TITLES = {
  'hardcoded-in-formula-run': 'Number typed over a formula',
  'sum-misses-row': 'Total skips a row',
  'inconsistent-formula': 'One row calculated differently',
  'ref-to-blank': 'Calculation uses an empty cell',
  'error-value': 'Cell shows an error',
  'external-link': 'Depends on another file',
  macro: 'Workbook contains macros',
  'number-as-text': 'Number stored as text',
  circular: 'Circular calculation',
  'unsupported-function': 'Function not yet supported',
};

export function fallbackWording(issue) {
  return { title: issue.title || FALLBACK_TITLES[issue.kind] || issue.kind, why: issue.evidence || issue.cell, verdict: 'check', triaged: false };
}

export function sortIssues(list) {
  const sev = { money: 0, risk: 1, info: 2 };
  return [...list].sort((a, b) => (VERDICT_ORDER[a.verdict] ?? 1) - (VERDICT_ORDER[b.verdict] ?? 1)
    || (sev[a.severity] ?? 3) - (sev[b.severity] ?? 3));
}

/** Split triaged issues: { issues: error+check sorted, intentional: [...] }. */
export function splitByVerdict(list) {
  const sorted = sortIssues(list);
  return { issues: sorted.filter((i) => i.verdict !== 'intentional'), intentional: sorted.filter((i) => i.verdict === 'intentional') };
}

/**
 * triageIssues({ issues, workbook, spec, model?, ledger, signal }) → { issues (all, with verdict/title/why), call, error? }
 */
export async function triageIssues({ issues, workbook, graph, spec, model = TRIAGE_MODEL, ledger, signal }) {
  if (!issues?.length) return { issues: [], call: null };
  const head = issues.slice(0, TRIAGE_CAP);
  const rest = issues.slice(TRIAGE_CAP).map((i) => ({ ...i, ...fallbackWording(i) }));
  const candidates = head.map((i) => candidate(i, workbook, graph));
  const prompt = `Sheet: ${spec?.title || workbook?.fileName || ''}\nWhat it calculates: ${spec?.summary || ''}\nResults people use: ${(spec?.outputs || []).map((o) => `${o.label} (${o.cell})`).join('; ')}\n\nCandidates flagged by code (${candidates.length}):\n${JSON.stringify(candidates, null, 1)}`;
  let res;
  try {
    res = await callClaude({ stage: 'explain', model, system: TRIAGE_SYSTEM, prompt, schema: TRIAGE_SCHEMA, effort: 'low', maxTokens: 16000, timeoutMs: 90000, ledger, signal });
  } catch (err) {
    // Triage is optional: keep the code's evidence and let a person check.
    return { issues: [...head, ...rest].map((i) => ({ ...i, ...fallbackWording(i) })), call: null, error: err.userMessage || err.message };
  }
  const byId = new Map((res.data?.issues || []).map((x) => [String(x.id), x]));
  const judged = head.map((i) => {
    const w = byId.get(String(i.id));
    if (!w || !VERDICT_ORDER.hasOwnProperty(w.verdict)) return { ...i, ...fallbackWording(i) };
    return { ...i, verdict: w.verdict, title: w.title || fallbackWording(i).title, why: w.why || i.evidence, triaged: true, triageModel: res.model };
  });
  return { issues: [...judged, ...rest], call: res };
}

// Back-compat name used by older callers.
export const explainIssues = triageIssues;
