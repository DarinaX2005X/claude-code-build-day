# Claude Code work log

Short real entries, newest at the bottom. Who did what, where Claude Code helped, what went wrong and how it was found.

- 14:49 MAIN session started from the team's main session with the Everyday track prompt. Found the vibemachina skill in the 2026-12-01 skills backup (not in ~/.claude/skills), ran `init.mjs` to create `.vibemachina/`.
- 14:55 MAIN probed the riskiest technical dependency first: can we compute a real spreadsheet without Excel? `probe/probe.mjs` builds a small pricing workbook with SheetJS, reads it back with formulas, loads it into HyperFormula and recomputes. Result: correct totals, 10,000 re-evaluations in about 300 ms, so a 10,000-input proof is cheap.
- 14:56 First try failed: `XLSX.writeFile` threw "cannot save file" because the ESM build of SheetJS needs `XLSX.set_fs(fs)`. Fixed in one line; noted in PLAN for builders.
- 14:57 `npm audit` flagged the npm copy of `xlsx@0.18.5` (prototype pollution). Since the product parses files uploaded by strangers, MAIN switched to the official patched 0.20.3 build from cdn.sheetjs.com: 0 vulnerabilities.
- 15:00 MAIN wrote the architecture and data contracts into `.vibemachina/PLAN.md` so three builders can work in parallel without touching each other's files, then launched: research lead (facts, user quotes, competitors), data agent (real Enron spreadsheets), CORE builder (parser, dependency graph, formula-engine oracle, proof, sheet audit), PIPE builder (Claude calls, repair loop, server, store), design lead (brand, system, kit).
