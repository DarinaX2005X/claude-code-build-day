# Tieout

**Turn the spreadsheet your prices depend on into a form for your team, proved to match it.**

Track: **Everyday** (Claude Code Build Day Astana, 2 December 2026). Demo video: [video/tieout-demo.mp4](video/tieout-demo.mp4).

The three numbers that matter most:

| | |
|---|---|
| **49 of 50** | real Enron workbooks translated into a program that matches the sheet on 10,000 inputs each, 490,000 checked cases in total. The 50th hit a time limit in the full run and was proved on a rerun. |
| **34 → 49** | Claude's first draft matched completely on 34 workbooks, which is what one prompt gives. The repair loop with counterexamples brought 15 more to a full match. |
| **I34** | in the Southpoint Gas Model, Tieout found the one cell that a published error study lists as wrong: the total skips a row worth 3,430. |

I upload the spreadsheet that money depends on, such as a price quote, a cost estimate or a commission table. Claude reads it and writes a readable program from it. Then plain code proves that the program gives the same answers as the spreadsheet on 10,000 inputs. To do that, a real formula engine computes the original spreadsheet, and the program is compared with it. Along the way Tieout points to errors in the spreadsheet itself by cell address. The team gets a simple form and an API instead of a copy of the file. When the owner uploads a new version, Tieout proves it again and says in one sentence how the numbers changed.

[1. Who it is for](#1-who-it-is-for-and-what-problem-it-solves) · [2. What is built](#2-what-is-built-and-how-accurate-it-is) · [3. Run it](#3-how-to-run-it-locally) · [4. Claude Code](#4-how-i-used-claude-code) · [5. Technologies](#5-technologies-components-and-data)

## 1. Who it is for and what problem it solves

**Who.** The person who owns the spreadsheet that a business runs on, and the colleagues who depend on it. In most companies there is a quote calculator, an estimate or a commission sheet that one person understands. Everyone else asks that person to run the numbers, or gets a copy by email and edits it on their own machine.

**The problem.** Copies drift apart, someone types a number over a formula, a total stops including a new row, and nobody notices until the money is gone. This is common. In Ray Panko's review of field audits, the audits from 1997 on found errors in 91% of 54 real spreadsheets, and careful audits found 1 to 2.5% of cells wrong ([Panko, "Spreadsheet Errors: What We Know"](https://arxiv.org/pdf/0802.3457)). In the public Enron corpus, 24% of spreadsheets with formulas contain a visible Excel error ([NCSU, Hermans & Murphy-Hill, ICSE 2015](https://news.ncsu.edu/2015/04/murphy-hill-spreadsheet-2015/)). Known cases cost real money. TransAlta lost $24M through a cut-and-paste error in a bidding sheet ([The Register](https://www.theregister.com/2003/06/19/excel_snafu_costs_firm_24m/)). In the JPMorgan "London Whale" case, the risk model ran through spreadsheets filled by copy-paste and divided by a sum instead of an average ([Reuters](https://web.archive.org/web/20230329101258/https://www.reuters.com/article/jpmorgan-var-idUSL1E8GBKS920120511)).

**How it is done today.**
- **Keep running the sheet.** Tools like SpreadsheetWeb ($30 to $120 a month) run the workbook on their own clone of Excel. The logic stays as opaque as before, and nobody checks it.
- **Rebuild by hand.** Power Apps ($20 per user a month), Glide, or a freelancer who rewrites the calculator, which people pay for on Fiverr. A developer on Hacker News described the catch: developers "are less likely to have time to fully understand the business logic in order to translate them accurately into code" ([HN](https://news.ycombinator.com/item?id=34364393)). Another wrote that a spreadsheet tool usually outlives "the one person that understood what the original was doing" ([HN](https://news.ycombinator.com/item?id=7804885)).
- **Ask a chatbot.** A single prompt like "convert this Excel to Python" gives plausible code in seconds, but nothing checks it against the sheet. I measured this twice. Inside the product, Claude's first draft is exactly what one prompt gives, and it matched the sheet completely on 34 of the 50 workbooks. Outside the product, I gave the same model the whole sheet in one plain request and no repair step (`eval/baseline.js`, 52 workbooks): it matched fully on 39 of 52, and on the other 13 it silently gave different answers, on 10 of them for nearly every input. The code looked fine and nobody would have known. The model translates well most of the time. What was missing is a way to know which time.

None of the tools I found proves that the result equals the spreadsheet, reports the spreadsheet's own errors by cell, or shows how behaviour changed between versions. Sources and prices are in [docs/research.md](docs/research.md).

## 2. What is built and how accurate it is

### The main path

1. **Upload.** I drop an .xlsx, .xls, .xlsm, .ods or .csv file, or open one of the saved examples with one click.
2. **Understand.** Claude (Sonnet 5.5) reads the cells, names the inputs and the results, and explains each block of formulas in business words.
3. **Translate.** Claude writes a readable JavaScript program, with the cell addresses in comments.
4. **Prove.** HyperFormula, a formula engine that works like Excel, computes the original sheet. Code generates 10,000 inputs (random ones, the values already in the sheet, and edge cases around thresholds such as an IF that switches at 500). The program and the sheet must give the same answers on every one.
5. **Repair.** If some inputs disagree, they go back to Claude as counterexamples, with the sheet's answer next to the program's. This runs up to 3 rounds.
6. **Audit.** Plain code looks for suspicious cells: a sum that misses a row, a number typed over a formula in the middle of a run of formulas, an inconsistent formula, a reference to a blank cell. For each one code measures how many results change if the cell were fixed. Then Claude reads each candidate with its surrounding cells and decides: error, check, or intentional, with one line of reasoning.

The model understands and translates. Code does everything that has to be exact: the sampling, the comparison, the counting and the impact numbers.

### The team form and the API

Every proved sheet gets a form at `/t/:id` with only the input cells, labelled in the sheet's own words, and a result panel. The same calculation is available as an API, `POST /api/tools/:id/calculate`, for other programs. Each calculation is saved with the version of the sheet it was made from, and `GET /api/tools/:id/calculations` returns the log. If a version could not be fully proved, the form and the API say so with a warning instead of showing the answer as certain.

### Versions and behaviour diff

When the owner uploads a new version of the same file, Tieout proves it again and compares the two programs on the same inputs. The answer is one sentence, for example for the real Southpoint pair: "Total Gas Usage changed for 99.75% of cases, average +2,429". Claude receives the previous version's field names and is told to reuse them, so a form or an API client keeps working across versions. Fields are also matched by cell address, because two names for the same cell would otherwise look like two different results.

### What Tieout refuses or says it cannot check

| Situation | What Tieout does |
|---|---|
| Macros (.xlsm) | Lists that macros exist and says they are not translated. It never runs them. |
| Formulas that link to other files | Lists the links and says those values cannot be recomputed. |
| A function the checker does not support | Counts the inputs it could not compute and reports the status as partial, not proved. |
| Damaged or renamed file, or a password | Stops with one plain sentence, for example "This file is damaged or is not really an Excel workbook", and a way to try again. |
| File over 8 MB | Rejects it with a sentence that suggests removing archived data or pictures. |
| Program that does not fully match after 3 rounds | Shows how many inputs match, where the differences are, and marks the version as partial. |

### Results on 50 real Enron workbooks

The workbooks were picked by code from the 15,929 files of the public Enron corpus, out of 2,538 files that look like calculations. This is the full live run in [eval/results.json](eval/results.json), made on 2 December 2026 with Claude Sonnet 5.5.

| | |
|---|---|
| Workbooks | 50 |
| Proved on 10,000 inputs each | 49 (490,000 checked cases) |
| Matched fully on Claude's first draft | 34 |
| Fixed by the repair loop | 15 more |
| Not finished in the run | 1: rate limiting made the review step run past the 4 minute limit. I gave the review its own time budget, and the rerun proved it in 55 seconds. |
| Suspicious cells found by code | 116 candidates |
| After Claude's triage | 20 errors, 25 to check, 71 intentional |
| Cost of the full run | $5.94 in total, typically $0.04 to $0.18 per sheet |
| Median time per sheet | 73 seconds |

To run it again: `node eval/run.js` (options `--limit N`, `--only name`, `--concurrency 3`). It needs an API key and costs about $6 and about an hour for all 50. Use `--limit 3` for a cheap try.

### One prompt in a chat against Tieout

[eval/baseline-results.json](eval/baseline-results.json) covers all 52 workbooks with a saved Tieout run (the 50 Enron workbooks plus the version files). The one-prompt side gets the whole sheet dump and a plain request, with no dependency hints, no Excel helper functions and no repair. Its answer is then checked with the same 10,000 input proof.

| | One prompt | Tieout |
|---|---|---|
| Workbooks fully matching the sheet | 39 of 52 | 52 of 52 |
| Average share of inputs that match | 80.8% | 100% |
| Knows which sheets are wrong | No | Yes, the proof says so |

Every one-prompt program ran without an error, so nothing looked wrong. On 13 workbooks it silently gave different answers: on 10 of them for nearly every input, on the FP&L operating margin sheet for 383 of 10,000 inputs, on two others for 2 of 10,000. Re-run: `node eval/baseline.js` (about $1.90 for all 52, API key needed).

### Checking the checker

A proof that passes everything proves nothing. In `eval/mutation.js` I break each proven program on purpose, by changing a constant, swapping an operator or moving a comparison by one, and run the proof again. Of 84 broken programs the proof rejected 78. It also checks that the results really move when the inputs move: 70 of 73 results do, so the proof is not passing on constant outputs. Re-run: `node eval/mutation.js` (no API calls, no cost, under a minute on the saved runs).

### Finding the sheet's own errors

The Enron error corpus by Schmitz and Jannach lists real errors with their cell addresses, which makes it a ground truth. `eval/errors.js` runs the code only audit against it, with no model calls. Of 35 scored errors the audit reported:

| Result | Count |
|---|---|
| Exact cell found | 13 |
| An adjacent cell found | 3 |
| Missed | 19 |

It looked at 29 files and reported 127 issues in total. I will not call this a high recall. Plain code finds the structural mistakes: a range that stops one row short, a constant typed into a run of formulas. It misses the errors that look like ordinary formulas, such as a reference that points at the wrong row, or a wrong value that sits in a normal looking formula. Telling those apart needs knowing what the sheet is for, which is the part where I use Claude. I did not score Claude's triage against this corpus. Re-run: `node eval/errors.js` (no API calls, no cost).

The main demo shows the useful side of it. The corpus documents a range error in the Southpoint Gas Model at I34: the total adds I9:I33 and leaves out I8 (3,430). Tieout reported exactly I34, Claude marked it an error, and the fix `SUM(I8:I33)` would change the total for 99.7% of cases. Version 2 of the same file is the real fix, and the version diff shows it as a behaviour change.

## 3. How to run it locally

You need Node.js 20 or newer (tested on 22) and npm. There is no database, no build step and no container.

```bash
cd Everyday
npm install
cp .env.example .env        # on Windows PowerShell: Copy-Item .env.example .env
```

Open `.env` and paste an Anthropic API key after `ANTHROPIC_API_KEY=`. You can leave it empty: the 53 saved real runs in `runs/saved/` still open, labelled as saved, and only uploading a new sheet needs the key. The other two settings are `CLAUDE_MODE` (`live` calls Claude, `replay` uses recorded responses from `fixtures/claude`, no key needed) and `PORT` (default 5178).

```bash
npm start
```

The server prints its address. Open http://localhost:5178.

**The main scenario, step by step.**

1. On the first screen open the **Southpoint Gas Model** example. It opens without a key.
2. Read the proof: the program matches the sheet on 10,000 of 10,000 inputs. Below it is the list of suspicious cells. Find **I34**: Claude marked it an error, with the cell, the reason and how many results change.
3. Click **Open form**. This is the team form: input cells with labels, and the results.
4. Change an input, for example the megawatts for one hour, and see the results change.
5. Click **Versions**. Version 2 is the real fix of the file. The behaviour sentence says how the total changed.
6. To try your own file, drop an .xlsx onto the upload area. With a key it takes 30 to 100 seconds.

**Tests.** `npm test` runs the tests with recorded Claude responses, so it is offline and costs nothing.

**The API.** With the server running:

```bash
# open the saved example and keep its id
ID=$(curl -s -X POST -H "content-type: application/json" -d '{}' \
  http://localhost:5178/api/examples/southpoint-gas-model-versions/open | node -pe "JSON.parse(require('fs').readFileSync(0,'utf8')).toolId")

# calculate: inputs not listed fall back to the values in the sheet
curl -s -X POST -H "content-type: application/json" \
  -d '{"inputs":{"totalMwHe6":500}}' \
  http://localhost:5178/api/tools/$ID/calculate
```

The answer holds `outputs` (`totalGasUsage`, `totalMwDay`), the `version` used and a `calcId`. Other routes: `GET /api/tools`, `GET /api/tools/:id`, `GET /api/tools/:id/versions`, `POST /api/tools` and `POST /api/tools/:id/versions` (raw file body with an `x-file-name` header), `GET /api/jobs/:id` for progress.

## 4. How I used Claude Code

I did not write this product by typing code. I ran a pipeline of Claude Code sessions and agents, decided what mattered at each step, and checked every result with something other than the agent's own word.

![The pipeline: a main session starts one session per track; each session goes through idea check, decisions, leads, a risk probe, skeleton, parallel builders, checks, fixes and texts; heavy tasks move to headless runs with a budget](docs/pipeline.svg)

The main session started one session per track, three tracks in one repository. This README is about the Everyday track. Inside it the work went through these stages.

**1. Idea and demand check.** A research agent checked the facts in my idea against sources and looked for real user quotes. It corrected two details I had remembered wrongly: the Enron corpus paper is ICSE 2015, and the error corpus is by Schmitz and Jannach, not Schmitz and Hermans. It could not verify the often quoted "88% of spreadsheets have errors", so the README uses Panko's 91% of 54 sheets. Reddit blocked every fetch, so all user quotes come from Hacker News. I decided to keep the idea because the demand was real. I checked it by opening the sources.

**2. Decisions and brief.** I decided the angle and the main moment: upload, a form for the team, and a proof on 10,000 inputs. I also set the rules, such as English text on screen and that numbers must come from files. The brief is in `.vibemachina/BRIEF.md`. The check is that every later step points back to it.

**3. Leads.** A design lead made the brand, the component kit and the design rules (`.vibemachina/DESIGN.md`). The main session wrote the architecture itself, with the data shapes and the API in `.vibemachina/PLAN.md`, so that several builders could work at once without touching the same files. I looked at the first landing and said the hero background was empty and the selection effect looked basic. The design lead rebuilt both.

**4. The riskiest dependency.** Before building, the main session tested whether a real spreadsheet can be computed without Excel. A small probe built a pricing workbook, loaded it into HyperFormula and recomputed it 10,000 times in about 300 ms. The probe also showed two problems at once: the ESM build of SheetJS needs `XLSX.set_fs(fs)` to save files, and the npm copy of `xlsx` 0.18.5 had a known prototype pollution issue. I moved to the patched 0.20.3 build, with 0 vulnerabilities in `npm audit`.

**5. Skeleton.** Folders, the API shape and recorded Claude responses, so that tests never spend API money. It was checked with `npm test`, which runs offline.

**6. Builders in parallel.** Each builder owned one set of files and worked from the contracts in PLAN: CORE (parsing, dependency graph, oracle, proof, audit), PIPE (Claude calls, repair loop, server, store), UI A and UI B (the screens), and a polish builder. For the UI builders I chose Sonnet, to save my usage limits. They were checked against the contracts and by running real files through the pipeline.

**7. Checks.** Tests, the 50 workbook run, the mutation check, the one prompt baseline, the error corpus, and one browser round per agent. I added the mutation check because a clean result on 8 workbooks in a row looked too good and needed a check of the checker.

**8. Fixes.** Every failure went back to the agent that owned that code, with the evidence. Examples are below.

**9. Texts and film.** The README, the tagline and the demo video. The numbers in the text were copied from the eval result files. I reviewed every text and chose what to cut.

**Heavy tasks on API credits.** When my subscription limit got close, I moved the design rework, the film and this README to headless Claude Code runs on API credits (`claude -p`), each with its own task file, shared context and a hard budget per task (`--max-budget-usd`). I decided which tasks moved and how much each could spend. The main session checks what comes back and commits.

### Three examples where Claude Code helped and had to be corrected

**The noisy audit.** The first real workbook, a cost estimate, proved on 10,000 inputs on the first draft in 55 seconds for $0.13. But the audit reported 19 issues, and reading them showed that most were false alarms: a total "leaving out" a tax line that the subtotal above already includes, subtotal rows flagged as inconsistent, and the same finding repeated nine times. I sent precision rules to the CORE builder, and gave Claude a new job: judge each candidate as error, check or intentional with a one line reason, while code keeps the numbers. Then I compared two models on the same workbook. Haiku called correct subtotals errors. Sonnet called them intentional once each candidate came with the cells its evidence mentions and the formulas that already use them. I kept Sonnet for triage ($0.037 against $0.002 per sheet), because the cheaper answer was wrong. On the error corpus the precision rules cut the code's output from 458 reported issues to 127 while the exact hits went from 10 to 13.

**The version diff that matched nothing.** For the Southpoint pair the diff said "No outputs could be matched between the two versions". Claude had named the same cell `dailyGasUsageTotal` in version 1 and `totalGasUsage` in version 2, and `core/diff.js` paired fields only by name or label. I fixed it two ways: the diff now also pairs by cell address, and a new version gets the previous field names to reuse. The re-run gave "Total Gas Usage changed for 99.75% of cases, average +2,429", which is the published fix of I34 showing up as behaviour. The lesson for me was that a model's output has to be stable across runs before anything is built on its names.

**The security review and the agent that stopped everything.** The automated security review in the Breakthrough session read my placeholder page and found that sheet and model text were inserted with `innerHTML`: a crafted workbook could run script through a cell label. I passed this to every builder as a rule: text goes in with `textContent`, and the server sends `Content-Security-Policy: default-src 'self'` and `nosniff`. Later one UI builder stopped its test server by killing every node process on the machine, which took down the servers of the other two sessions. I warned the other sessions, and since then every task file says to stop only the process you started, by its id.

### What the current model did noticeably better

Facts from this project, not a general claim. It wrote translations that matched real Enron sheets: 49 of 50 workbooks reached a full match on 10,000 inputs, 34 of them on the first draft, from a text dump of the cells. It made judgements with context: with the cells around a candidate it separated a missing row from a deliberate subtotal, which the cheaper model could not do. It repaired its own programs from counterexamples: 15 workbooks went from a mismatch to a full match with no help from me. And the parallel builders worked from written contracts: CORE, PIPE and the UI builders delivered in the same hour without editing each other's files, and the pieces fitted when the first real file went through. It was not reliable at everything: it renamed fields between versions, it wrote an eval script with two bugs (a size cap that guarded only the outer loop, and matching only one field of grouped findings), and the first live call labelled an English sheet in German. Each of these was found by running real data, not by reading the code.

The full log, with times, is in [docs/claude-code-log.md](docs/claude-code-log.md).

## 5. Technologies, components and data

| Component | Use | License |
|---|---|---|
| Node.js 20+ | runtime and the HTTP server, no framework | MIT |
| [SheetJS](https://sheetjs.com) `xlsx` 0.20.3, from cdn.sheetjs.com | reads .xlsx, .xls, .xlsm, .ods and .csv with formulas | Apache-2.0 |
| [HyperFormula](https://hyperformula.handsontable.com) 3.5.0 | the formula engine that computes the original sheet, used with `licenseKey: 'gpl-v3'` | GPL-3.0-only |
| [`@anthropic-ai/sdk`](https://github.com/anthropics/anthropic-sdk-typescript) 1.16.0 | Claude API calls | Apache-2.0 |
| Claude Sonnet 5.5, Claude Haiku 5.5 | understand, translate, repair, triage | Anthropic API terms |
| [Playwright](https://playwright.dev) 1.65.2 | browser checks and the film footage (installed in `video/`) | Apache-2.0 |
| Instrument Sans, JetBrains Mono | fonts, files in `web/fonts` with their license texts | SIL OFL 1.1 |

HyperFormula is GPL-3.0, so I use it under that license with the `gpl-v3` key, and this repository's source is open for that reason. I checked each license in `node_modules` and in the font folder. The SDK is Apache-2.0 according to its own `package.json`.

**Data.**
- The Enron spreadsheet corpus: Felienne Hermans and Emerson Murphy-Hill, "Enron's Spreadsheets and Related Emails: A Dataset and Analysis", ICSE 2015, data on [figshare](https://doi.org/10.6084/m9.figshare.1221767.v2), license CC BY 4.0. The 50 example workbooks and 3 version pairs in `data/enron/` come from it, and the saved runs in `runs/saved/` are made from them. Provenance is in [data/enron/MANIFEST.md](data/enron/MANIFEST.md).
- The Enron error corpus: Thomas Schmitz and Dietmar Jannach, "Finding errors in the Enron spreadsheet corpus", IEEE VL/HCC 2016, pp. 157 to 161, DOI 10.1109/VLHCC.2016.7739679. It is research data, so I cite the paper. I use it only to score the audit.

All code in this repository was written on the day of the event. No code was brought in, apart from the libraries above.
