// Stage "explain": Haiku words each code-found issue as one plain business sentence.
// Numbers come from code (evidence, impact); the model must not change them.
import { callClaude, MODELS } from './claude.js';

const EXPLAIN_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['issues'],
  properties: {
    issues: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'title', 'why'],
        properties: {
          id: { type: 'string' },
          title: { type: 'string', description: 'Max ~8 words, plain business language' },
          why: { type: 'string', description: 'One sentence: why it matters for the money, using only numbers given' },
        },
      },
    },
  },
};

const SYSTEM = `You explain spreadsheet problems to the business owner who relies on the sheet. For each issue write a short title and one sentence on why it matters for the money. Plain words, no jargon (no "formula", "range" or "cell reference" unless unavoidable). Cite the cell address. Use only the numbers present in the evidence and impact; never invent or recalculate numbers. Write in the language of the sheet labels.`;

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
  return { title: FALLBACK_TITLES[issue.kind] || issue.kind, why: `${issue.cell}: ${issue.evidence || ''}`.trim() };
}

export async function explainIssues({ issues, spec, ledger, signal }) {
  if (!issues?.length) return { issues: [], call: null };
  const list = issues.slice(0, 30).map((i) => ({
    id: i.id, kind: i.kind, cell: i.cell, severity: i.severity, evidence: i.evidence,
    fix: i.fix || null, impact: i.impact || null,
  }));
  const prompt = `Sheet: ${spec?.title || ''}\nOutputs: ${(spec?.outputs || []).map((o) => `${o.name} (${o.label})`).join(', ')}\n\nIssues found by code:\n${JSON.stringify(list, null, 1)}`;
  let res = null;
  try {
    res = await callClaude({ stage: 'explain', model: MODELS.explain, system: SYSTEM, prompt, schema: EXPLAIN_SCHEMA, effort: 'low', maxTokens: 8000, timeoutMs: 60000, ledger, signal });
  } catch (err) {
    // Wording is optional: keep code evidence if Haiku fails.
    return { issues: issues.map((i) => ({ ...i, ...fallbackWording(i) })), call: null, error: err.userMessage || err.message };
  }
  const byId = new Map((res.data?.issues || []).map((x) => [String(x.id), x]));
  const out = issues.map((i) => {
    const w = byId.get(String(i.id));
    return w && w.title ? { ...i, title: w.title, why: w.why || '' } : { ...i, ...fallbackWording(i) };
  });
  return { issues: out, call: res };
}
