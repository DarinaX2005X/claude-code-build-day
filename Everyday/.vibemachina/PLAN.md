# План
Plan format: 3

## Продукт в двух строках
Owner uploads the spreadsheet money depends on → model maps inputs/outputs/blocks and writes a readable JS program → code proves program == sheet on 10,000 random+edge inputs (HyperFormula computes the original) → team gets a form + API; sheet bugs reported with cell addresses; new version re-proved with behaviour diff. Model understands and translates; code checks and counts.

## Stack (decided)
- Node 20+, ESM, no build step. `npm install && npm start` → http://localhost:5178.
- `xlsx` 0.20.3 from cdn.sheetjs.com (Apache-2.0) to read xls/xlsx/xlsm/ods/csv with formulas. Node ESM needs `XLSX.set_fs(fs)`.
- `hyperformula` 3.x (GPL-3.0, licenseKey 'gpl-v3') = the oracle that computes the original sheet. Probe: 10k evals ≈ 0.3 s.
- `@anthropic-ai/sdk`. Models: `claude-sonnet-5-5` for understand/translate/repair, `claude-haiku-5-5` for issue wording. Key from `.env` `ANTHROPIC_API_KEY`. `CLAUDE_MODE=replay` uses recorded responses (tests, no key).
- Frontend: vanilla HTML/CSS/JS modules in `web/`, served statically by `server/`. Browser tests: Playwright.

## Files and owners
- `core/` (builder CORE): parse.js, graph.js, audit.js, oracle.js, sample.js, prove.js, diff.js, sandbox.js + `test/core.*.test.js`
- `agent/` + `server/` + `store/` (builder PIPE): claude.js (client, cost, record/replay), understand.js, translate.js, repair.js, pipeline.js (jobs + progress events), server/index.js (HTTP API, static), store.js (JSON files under `data/store/`), `test/pipe.*.test.js`, `fixtures/claude/`
- `web/` (design lead makes `web/kit/` + DESIGN.md; UI builder makes pages)
- `eval/` + `data/enron/` + `runs/saved/` (MAIN + data agent)

## Contracts (shapes; extra fields allowed)
```
Workbook  = { fileName, format:'xlsx'|'xls'|'xlsm'|'ods'|'csv', sheets:[{ name, ref, cells:{ 'A1':{ v, f?, t:'n'|'s'|'b'|'e'|'z', w? } }, merges:['A1:B2'] }], names:[{ name, ref }], flags:{ macros:bool, externalLinks:[string], hiddenSheets:[string] }, warnings:[string] }
CellAddr  = "Sheet!A1" (sheet name raw, unquoted, '!' separator; always qualified)
Graph     = { precedents:{ [CellAddr]:[CellAddr] }, dependents:{...}, formulaCells:[CellAddr], constantsUsed:[CellAddr], inputCandidates:[CellAddr], outputCandidates:[CellAddr], labels:{ [CellAddr]: string }, thresholds:{ [CellAddr]:[number] } }
SheetMap  = compact text for the model: per sheet, rows with address, label, value, formula (truncate huge sheets; say so)
Spec      = { title, summary, inputs:[{ cell, name(camelCase), label, unit?, kind:'number'|'integer'|'percent'|'choice'|'text', min?, max?, options?, value }], outputs:[{ cell, name, label, unit? }], blocks:[{ title, cells:[range], explanation }] }
Program   = string: JS source defining `function calculate(input) { ... return { [outputName]: value } }`; may use only Math and the `xl` helpers (core/sandbox.js exports the helper set: round/roundUp/roundDown half-away-from-zero like Excel, sum, min, max, if, lookup/vlookup/hlookup/index/match over literal arrays, etc.)
Case      = { inputs:{ [name]: value }, kind:'observed'|'edge'|'random' }
ProofResult = { total, matched, mismatched, unsupported, cases:[ first 20 mismatches { inputs, expected:{}, actual:{}, trace? } ], tolerance, ms }
Issue     = { id, kind:'hardcoded-in-formula-run'|'sum-misses-row'|'inconsistent-formula'|'ref-to-blank'|'error-value'|'external-link'|'macro'|'number-as-text'|'circular'|'unsupported-function', cell:CellAddr, evidence:string, severity:'money'|'risk'|'info', fix?:{ cell, formula }, impact?:{ outputsChanged:{[name]: share}, example } }
Run (a version) = { toolId, version, createdAt, source:'live'|'saved', models:{}, cost:{ usd, inputTokens, outputTokens }, timing:{ totalMs, stages:{} }, workbookMeta, spec, program, rounds:[{ round, matched, total, note }], proof:ProofResult, issues:[Issue], diff?:Diff, status:'proved'|'partial'|'failed', statusLine }
Diff      = { against:version, total, perOutput:{ [name]:{ changedShare, meanDelta, maxDelta } }, segments:[{ input, range:[a,b], changedShare }], headline }
```

## API (server)
- `POST /api/tools` (raw body, header `x-file-name`) → `{ toolId, jobId }`; `POST /api/tools/:id/versions` same → new version with diff.
- `GET /api/jobs/:id` → `{ status, stage, progress, message, toolId, version, error? }` (poll every 700 ms; never hangs: job errors carry a human sentence + retry hint).
- `GET /api/tools`, `GET /api/tools/:id` (all versions meta), `GET /api/tools/:id/versions/:v` (full Run).
- `POST /api/tools/:id/calculate` `{ inputs, version? }` → `{ outputs, version, calcId }` (runs proven program in sandbox; validates inputs; saved to calc log). `GET /api/tools/:id/calculations`.
- `GET /api/examples` → saved real runs; `POST /api/examples/:slug/open` → registers it as a tool labelled `source:'saved'`.

## Direction
1. Core + pipeline + minimal pages → main path works end to end on one Enron sheet (by ~16:15).
2. Design kit lands → UI builder makes landing/upload, proof report, team form, versions screen.
3. Eval over Enron set: proven share, first-draft (one prompt) vs after repair, issues found, cost/time. Saved runs committed.
4. Verify (tests, browser 3 sizes × 2 themes, bad inputs), README, video by 18:30.
