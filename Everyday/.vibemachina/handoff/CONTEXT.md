# Shared context for headless Claude Code runs (claude-api, Console credits)

You are one of several agents finishing **Tieout**, the Everyday-track project of Claude Code Build Day Astana. Hard deadline: the repository closes at **19:30 today (2026-12-02)**. Project folder (your working directory): `C:\Users\user\Desktop\claude-code-build-day\Everyday`. The repository root is shared with two other teams' folders (`Breakthrough/`, `Delight/`): never touch anything outside `Everyday/`.

## The product
In every company a spreadsheet holds the money: a price quote, a cost estimate, a commission table. One person understands it; others get copies by email, someone types a number over a formula, a total stops one row short, and nobody notices until money is lost. Tieout: the owner uploads the sheet → Claude (Sonnet 5.5) reads it, names inputs and results, explains each formula block in business words and writes a readable JavaScript program → plain code PROVES the program gives the same answers as the sheet on 10,000 inputs (HyperFormula computes the original sheet as the oracle; random, observed and edge cases incl. thresholds) → mismatches go back to Claude with counterexamples (repair loop, up to 3 rounds) → the code audit finds suspicious cells (sum that misses a row, number typed over a formula run, inconsistent formula…), measures each one's impact on the results, and Claude triages each as error / check / intentional → the team gets a clean form (`/t/:id`) and an API (`POST /api/tools/:id/calculate`), each calculation saved with the sheet version → a new version is re-proved and the behaviour change is stated in one sentence. The model understands and translates; code checks and counts.

Main demo (real data): the Enron **Southpoint Gas Model** (public Enron corpus, CC BY 4.0). The published Enron error corpus (Schmitz & Jannach, VL/HCC 2016) documents a range error at **I34**: the total adds I9:I33 and leaves out I8 (3,430). Tieout found exactly I34, Claude marked it an error, the fix SUM(I8:I33) changes the total in 99.7% of cases. Version 2 of the same file (the real fix) re-proved: "Total Gas Usage changed for 99.75% of cases, average +2,429". Saved example slug: `southpoint-gas-model-versions`.

## Real numbers (only these; never invent)
- Example set: 50 real Enron calculation workbooks (`data/enron/models/`, picked by code from 15,929 corpus files). Full live run (`eval/results.json`): 49 proved on 10,000 inputs each (490,000 checked cases), 1 hit the time limit and has since been fixed and proved on rerun; Claude's first draft already matched fully on 34, the repair loop fixed 15 more; total API cost $5.94, median 73 s per sheet. Audit: 116 candidates, Claude triage → 20 errors, 25 to check, 71 intentional.
- One prompt in an ordinary chat (`eval/baseline.js`, same model, whole sheet dump, no proof/repair): first 10 sheets → fully right on 9; on one it silently differed on 333 of 10,000 inputs. Full 49-sheet baseline: see `eval/baseline-results.json` when present.
- Checker of the checker (`eval/mutation.js`): of 84 deliberately broken programs the proof rejected 78.
- Error finding vs published ground truth (`eval/errors.js`): 13 of 35 known Enron errors found at the exact cell + 3 adjacent, by plain code.
- Typical sheet: 30–100 s, $0.04–0.18 with Sonnet 5.5.

## Files
- `core/` parse, graph, oracle (HyperFormula), sample, sandbox, prove, audit, diff. `agent/` Claude calls (understand, translate, repair, explain=triage, pipeline). `server/` node:http API + static `web/`. `web/` vanilla JS UI on a kit (`web/kit/`), brand in `.vibemachina/DESIGN.md`. `eval/` evaluations. `runs/saved/` saved real runs (opened without an API key). `docs/claude-code-log.md` real work log. `docs/research.md` sourced facts. `.vibemachina/` project memory (PLAN, DESIGN, TESTING, BRIEF with the user's original request and taste rules).
- Run: `npm install && npm start` → http://localhost:5178 (port from `.env`). For your own checks use a spare port: `PORT=51xx node server/index.js`.

## Rules for every agent
- Write only the files your task names. Never use git (the main session commits). Never print or log the API key (`.env`).
- Stop only the processes YOU started, by PID. Never kill all node processes: other sessions run servers on this machine.
- Strict CSP: no inline scripts or inline event handlers. Never put sheet or model text into innerHTML (textContent only).
- English UI and English on-screen text. Plain words; no hype words; no invented numbers, customers or quotes.
- Spend economically: few browser checks (one round at the end, scaled screenshots), no repeated full re-runs.
- The user's design taste rules are in `.vibemachina/BRIEF.md` section «Впечатление, подача и опыт пользователя» and in `C:\Users\user\Desktop\claude-temp\skills-backup-2026-12-01\vibemachina\references\design\anti-slop.md` (a key file; the user checks it).
- Finish with a short report (what changed, what you verified, what is still weak) printed as your final message.
