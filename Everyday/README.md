<p align="center"><img src="docs/readme/banner.svg" width="100%" alt="Tieout logo: three cells over one bar, an equals sign made of spreadsheet cells. Slogan: Turn the spreadsheet your prices depend on into a form for your team, proved to match it. Beside it a small proof field where every cell is one checked input."></p>

Tieout is for the person who owns a spreadsheet that money depends on (a price quote, a cost estimate, a commission table) and for the colleagues who use it. I upload the file. Claude reads it and writes a readable program from it. Plain code then proves that the program gives the same answers as the sheet on 10,000 inputs, and points at errors in the sheet itself by cell address. The team gets a form and an API instead of a copy of the file, and a new version of the sheet is proved again with one sentence on what changed.

Track: **Everyday**. Team: **Darina Berentayeva**, solo participant. Claude Code Build Day Astana, 2 December 2026.

<p>
<img src="docs/readme/chip-node.svg" alt="Node.js 20 or newer, no database">
<img src="docs/readme/chip-claude.svg" alt="Claude Sonnet 5.5">
<img src="docs/readme/chip-hf.svg" alt="HyperFormula 3.5">
<img src="docs/readme/chip-sheetjs.svg" alt="SheetJS 0.20.3">
<img src="docs/readme/chip-nokey.svg" alt="Saved runs open without an API key">
</p>

<p align="center">
<a href="#demo-film">Film</a>&nbsp;&nbsp;&nbsp;
<a href="#1-who-it-is-for-and-the-problem">Problem</a>&nbsp;&nbsp;&nbsp;
<a href="#2-what-is-built">What is built</a>&nbsp;&nbsp;&nbsp;
<a href="#3-accuracy-on-real-workbooks">Accuracy</a>&nbsp;&nbsp;&nbsp;
<a href="#4-run-it-locally">Run it</a>&nbsp;&nbsp;&nbsp;
<a href="#5-how-i-used-claude-code">Claude Code</a>&nbsp;&nbsp;&nbsp;
<a href="#6-technologies-components-and-data">Licenses</a>
</p>

## Results at a glance

Measured on 2 December 2026 with Claude Sonnet 5.5; each number has its file and the command that re-runs it in [section 3](#3-accuracy-on-real-workbooks).

| Result | Value |
|---|---|
| Real Enron workbooks proved on 10,000 inputs each | **49 of 50** in the full run, the 50th on a rerun |
| Full match on Claude's first draft, then after the repair loop | **34**, then **49** |
| One prompt in a chat, checked with the same proof | fully right on **39 of 52**; Tieout **52 of 52** |
| The published error in the Southpoint Gas Model | found at **I34**: the total skips I8, a row worth 3,430 |

## Demo film

https://github.com/user-attachments/assets/9393ea3b-017d-4f87-bcf0-0e28bce656ee

91 s with sound; the same file is in the repository as [video/tieout-demo.mp4](video/tieout-demo.mp4). The first ten seconds show the problem and the main moment; then the real product, with each step labelled by who did it, Claude or code. The film is drawn and scored in code; how it is made is in [video/README.md](video/README.md).

## Screenshots

Real captures of the running app at 1920×1080, dark theme.

<p>
<img src="docs/readme/shot-home.jpg" width="48%" alt="Home page: the headline Turn the spreadsheet your prices depend on into a form for your team, over a spreadsheet grid, with a drop area for a file and a link to open a real example">
<img src="docs/readme/shot-report.jpg" width="48%" alt="Report for the Southpoint Gas Model, version 1: 10,000 of 10,000 inputs give the same results as the sheet, next to the proof field, and the link to the team form">
</p>
<p>
<img src="docs/readme/shot-issue.jpg" width="32%" alt="Errors found in the sheet: one error card for cell I34. The daily gas total leaves out hour ending 6, Claude's reason, the suggested fix SUM(I8:I33) and the measured impact on 99.7% of inputs">
<img src="docs/readme/shot-form.jpg" width="32%" alt="Team form: input fields labelled in the sheet's own words with their cell addresses; Total MW for hour 6 is set to 520 and the result panel shows Total Gas Usage 86,541, saved with sheet version 2">
<img src="docs/readme/shot-versions.jpg" width="32%" alt="Versions page: Version 1 to version 2. Total Gas Usage changed for 99.75% of cases, average change +2,429, on 2,000 inputs run through both versions">
</p>
<sub>Home page, the report with the proof, the error at I34, the team form after typing a value, the change between two versions of the file.</sub>

## 1. Who it is for and the problem

**Who.** In most companies one spreadsheet holds a calculation the business runs on, and one person understands it. Everyone else asks that person, or edits a copy received by email.

**What goes wrong.** Copies drift apart, someone types a number over a formula, a total stops including a new row, and nobody notices until money is lost. Audits from 1997 on found errors in 91% of 54 real spreadsheets, with 1 to 2.5% of cells wrong ([Panko](https://arxiv.org/pdf/0802.3457)). In the public Enron corpus, 24% of spreadsheets with formulas contain a visible Excel error ([Hermans and Murphy-Hill, ICSE 2015](https://news.ncsu.edu/2015/04/murphy-hill-spreadsheet-2015/)). TransAlta lost $24M through a cut-and-paste error in a bidding sheet ([The Register](https://www.theregister.com/2003/06/19/excel_snafu_costs_firm_24m/)); the JPMorgan "London Whale" risk model divided by a sum instead of an average inside copy-pasted spreadsheets ([Reuters](https://web.archive.org/web/20230329101258/https://www.reuters.com/article/jpmorgan-var-idUSL1E8GBKS920120511)).

**How people handle it today.** None of these says whether the result equals the sheet.

| Approach | Example and price | What is missing |
|---|---|---|
| Keep running the sheet online | SpreadsheetWeb, $30 to $120 a month | The logic stays as opaque as before, nobody checks it |
| Rebuild it by hand | Power Apps ($20 per user a month), Glide, a freelancer | Developers "are less likely to have time to fully understand the business logic" ([HN](https://news.ycombinator.com/item?id=34364393)) |
| Ask a chatbot to convert it | One prompt, plausible code in seconds | Nothing checks it: on 13 of 52 workbooks one prompt silently gave different answers ([section 3](#one-prompt-against-tieout)) |

Sources and prices: [docs/research.md](docs/research.md).

## 2. What is built

### The main path

The model understands and translates. Code does everything that has to be exact.

| Step | Who | What happens |
|---|---|---|
| Upload | me | An .xlsx, .xls, .xlsm, .ods or .csv file, or one of the saved examples with one click |
| Understand | Claude | Names the inputs and the results, explains each block of formulas in business words |
| Translate | Claude | Writes a readable JavaScript program with cell addresses in comments |
| Prove | code | HyperFormula computes the original sheet; 10,000 inputs (random, the sheet's own values, edge cases around thresholds) must give the same answers in the program |
| Repair | Claude, checked by code | Mismatching inputs go back to Claude as counterexamples, up to 3 rounds |
| Audit | code, then Claude | Code finds suspect cells (a sum that misses a row, a number typed over a run of formulas, an inconsistent formula, a reference to a blank cell) and measures how many results change if each were fixed; Claude judges each one as error, check or intentional, with one line of reasoning |

### Form, API and versions

- **Form** at `/t/:id`: only the input cells, labelled in the sheet's own words, and a result panel.
- **API**: `POST /api/tools/:id/calculate`. Each calculation is saved with the sheet version it used; `GET /api/tools/:id/calculations` returns the log. A version that is not fully proved answers with a warning.
- **Versions**: a new upload of the same file is proved again and compared with the previous program on the same inputs. For the real Southpoint pair the answer is "Total Gas Usage changed for 99.75% of cases, average +2,429". Fields are matched by name and by cell address, and Claude is given the previous field names to reuse, so a form or an API client keeps working.

### What Tieout refuses or says it cannot check

| Situation | What Tieout does |
|---|---|
| Macros (.xlsm) | Lists them and says they are not translated; never runs them |
| Links to other files | Lists the links and says those values cannot be recomputed |
| A function the checker does not support | Counts the inputs it could not compute and marks the result partial |
| Damaged or renamed file, password | One plain sentence, for example "This file is damaged or is not really an Excel workbook", and a way to try again |
| File over 8 MB | Rejects it and suggests removing archived data or pictures |
| Formulas saved without their results (files written by a script, such as openpyxl) | Computes them itself; nothing is reported as an error |
| No API key on the server | The saved examples open; uploading your own file says the key is needed and leads to the examples |
| No full match after 3 rounds | Shows how many inputs match and where they differ; the version is marked partial |

## 3. Accuracy on real workbooks

### 50 real Enron workbooks

Picked by code from the 15,929 files of the public Enron corpus, out of 2,538 that look like calculations. Full live run in [eval/results.json](eval/results.json).

| Measure | Value |
|---|---|
| Proved on 10,000 inputs each | 49 of 50 (490,000 checked cases); the 50th hit the time limit while rate limited, and was proved in 55 s on a rerun after the review step got its own time budget |
| Full match on Claude's first draft | 34 |
| Fixed by the repair loop | 15 more |
| Suspect cells found by code | 116 |
| After Claude's triage | 20 errors, 25 to check, 71 intentional |
| Cost and time | $5.94 for the run, typically $0.04 to $0.18 per sheet; median 73 s per sheet |
| Re-run | `node eval/run.js` (`--limit N`, `--only name`, `--concurrency 3`); API key, about $6 and an hour for all 50 |

### One prompt against Tieout

The one-prompt side gets the whole sheet dump in a plain request, no repair, and its program is checked with the same 10,000 input proof ([eval/baseline-results.json](eval/baseline-results.json), 52 workbooks: the 50 plus the version files).

| | One prompt | Tieout |
|---|---|---|
| Workbooks fully matching the sheet | 39 of 52 | 52 of 52 |
| Average share of inputs that match | 80.8% | 100% |
| Knows which sheets are wrong | no | yes, the proof says so |

Every one-prompt program ran without an error. On 10 of the 13 wrong workbooks it differed on nearly every input, on the FP&L operating margin sheet on 383 of 10,000, on two others on 2 of 10,000. Re-run: `node eval/baseline.js` (about $1.90, API key).

### Checking the checker

`eval/mutation.js` breaks each proved program on purpose (a constant changed, an operator swapped, a comparison moved by one) and runs the proof again: **78 of 84** broken programs were rejected. It also checks that results move when inputs move: 70 of 73 do, so the proof is not passing on constant outputs. No API calls, under a minute.

### The sheet's own errors against a published ground truth

The Enron error corpus by Schmitz and Jannach lists real errors with their cells. `eval/errors.js` scores the code-only audit against it, with no model calls.

| Of 35 scored errors | Count |
|---|---|
| Exact cell found | 13 |
| Adjacent cell found | 3 |
| Missed | 19 |

Plain code finds structural mistakes (a range one row short, a constant typed into a run of formulas) and misses errors that look like ordinary formulas, such as a reference to the wrong row. Telling those apart needs knowing what the sheet is for, which is where Claude's triage comes in; I did not score the triage against this corpus. The useful case is the main demo: the corpus documents a range error at I34 of the Southpoint Gas Model, Tieout reported exactly I34, Claude marked it an error, and version 2 of the file is the real fix.

## 4. Run it locally

| Requirement | Value |
|---|---|
| Runtime | Node.js 20 or newer (tested on 22), npm |
| Database, build, container | none |
| API key | optional: saved runs open without it |
| Address | http://localhost:5178 |

```bash
cd Everyday
npm install
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
npm start                   # prints the address when ready
```

| Variable in `.env` | Required | Meaning |
|---|---|---|
| `ANTHROPIC_API_KEY` | only to upload a new sheet | Without it the 53 saved real runs in `runs/saved/` still open, labelled as saved |
| `CLAUDE_MODE` | no, default `live` | `live` calls Claude; `replay` uses recorded responses from `fixtures/claude`, no key |
| `PORT` | no, default `5178` | Port of the local server |

**Main scenario.**

1. On the home page open **Southpoint Gas Model** (no key needed).
2. The report: the program matches the sheet on 10,000 of 10,000 inputs. Under it, the error at **I34** with Claude's reason and the share of results it changes.
3. **Open form**: change the megawatts for one hour and watch the results update.
4. **See versions**: version 2 is the real fix; one sentence says how the total changed.
5. Your own file: drop an .xlsx on the home page. With a key it takes 30 to 100 seconds.

**Tests.** `npm test` runs offline on recorded Claude responses and costs nothing.

**API.**

```bash
ID=$(curl -s -X POST -H "content-type: application/json" -d '{}' \
  http://localhost:5178/api/examples/southpoint-gas-model-versions/open | node -pe "JSON.parse(require('fs').readFileSync(0,'utf8')).toolId")
curl -s -X POST -H "content-type: application/json" -d '{"inputs":{"totalMwHe6":500}}' \
  http://localhost:5178/api/tools/$ID/calculate
```

The answer holds `outputs` (`totalGasUsage`, `totalMwDay`), the `version` and a `calcId`; inputs not listed take the sheet's values. Other routes: `GET /api/tools`, `GET /api/tools/:id`, `GET /api/tools/:id/versions`, `POST /api/tools` and `POST /api/tools/:id/versions` (raw file body, `x-file-name` header), `GET /api/jobs/:id`. For scripts and agents: `GET /api` lists every route as JSON, `/llms.txt` describes the pages and the API in plain text, errors are JSON with a matching status code, and the page without JavaScript says where the JSON is.

## 5. How I used Claude Code

I built Tieout with **VibeMachina**, my own skill for Claude Code: a set of written rules and small scripts that turns one Claude Code session into a studio that takes a product from an idea to delivery. I do not type the code. I decide the product and check what comes back; the agents think and build in parallel.

<p align="center"><img src="docs/readme/pipeline.svg" width="100%" alt="Diagram. Top row: me, the live dashboard and the .vibemachina project memory files; findings go from me through the dashboard into the files, and the dashboard never interrupts the MAIN session. Middle: the MAIN session, one per product. Bottom: the seven-step pipeline MAIN runs: brief, idea, leads, plan, builders, look and fix, deliver, next to the skill's rules and scripts, and a band for long tasks run as headless Claude Code with a spending limit per task."></p>

<sub>Solid boxes are roles and steps; dashed boxes are what every step relies on. The amber note marks what was simplified today.</sub>

### What VibeMachina is made of

| Part | What it holds |
|---|---|
| `SKILL.md` | The goal (a product a stranger understands in seconds and a judge cannot break), the team, the hard rules |
| Product rules | How to find an idea in demand that already exists, turn it into a product with a main moment, and what a complete product owes its users |
| Design rules | Anti-slop bans, taste, craft, UX, motion, copy, art; read in full by whoever decides the look |
| Flow rules | Planning, building, working files, visual checks |
| Delivery rules | This README's structure, the film and deck through the companion skills `vibevideo` and `vibepreza` |
| Scripts | `init` (working files), `dashboard`, `checkpoint` (commit every 15 to 20 minutes), `check-plan` (no two parallel parts own the same file), `feedback` (findings), `textlint`, `style-audit` |
| Project memory | `.vibemachina/` in this repository: BRIEF (my request word for word and my decisions), PROJECT, DESIGN, PLAN, STATE (a recovery cursor), TESTING (findings) |

### The principles it runs on

- **The idea comes from existing demand.** Agents search sources for people already paying or losing time; an idea invented from the brief is rejected.
- **A team, not one agent.** MAIN owns the product and the final say. Leads decide whole areas beside it (the design lead the brand and the kit, the tech lead the contracts and the riskiest dependency). Builders each own one set of files, so they work in parallel without colliding.
- **The plan is a direction.** It fixes what must exist, the contracts between parts and who owns which files, and leaves the how to agents who are as capable as MAIN.
- **Checks run on real data, not on an agent's report.** One check per thing, by one checker: run the real file, open the real screen.
- **Memory is written by agents for agents**, so any session can resume after a context reset.
- **No invented numbers, customers or capabilities**, anywhere, including this README and the film.

### How I follow and steer the work

Each track of the event is its own folder with its own MAIN session (this README is the Everyday one); there is no coordinator session above them, and all of them run on API credits. A dashboard (`dashboard.mjs`) shows every product of the repository on one page and refreshes live from the `.vibemachina/` files: what each session is doing now, its next steps, its agents, the stages of its plan, its services and a countdown to the deadline. When I find a problem I write it there as a tester. The finding is saved to `TESTING.md` with its owner; the builder reads its open findings with `feedback.mjs` before it reports, and answers each one. Nobody is interrupted mid-task, and nothing I write gets lost in a chat.

### What was simplified for a one-day event

Normally the plan is a set of stage files (`.vibemachina/stages/NN-name.md`), one per stage, where every part has its agent, its file paths and its dependencies, `check-plan.mjs` verifies them, and the build waits for my one approval. Today I told the sessions to work without pausing, so the plan was one page of contracts and file ownership in `PLAN.md`, there are no stage files, and there was no approval step. The rest of the pipeline ran as usual.

### The pipeline for Tieout

| Step | What the agents did | What I decided | How it was checked |
|---|---|---|---|
| Brief | Saved my request verbatim | The track, the rules: English UI, numbers only from files | Every later step points back to `.vibemachina/BRIEF.md` |
| Idea | A research agent checked my facts and found user quotes; it corrected two citations and could not verify "88% of spreadsheets have errors", so Panko's 91% of 54 is used | Keep the idea: the demand was real | I opened the sources |
| Leads | Design lead: brand, kit, `DESIGN.md`. MAIN: architecture and contracts in `PLAN.md`. A probe recomputed a real workbook in HyperFormula 10,000 times in about 300 ms | The main moment: upload, a team form, a proof on 10,000 inputs. I rejected the first landing (empty hero, basic selection effect) | The probe ran; `npm audit` showed 0 vulnerabilities after moving to SheetJS 0.20.3 |
| Builders | CORE (parse, graph, oracle, proof, audit), PIPE (Claude calls, repair, server), UI A and UI B, polish, in parallel | Sonnet for the UI builders, to keep the cost down | Contracts in PLAN; real files through the pipeline |
| Look and fix | Tests, the 50 workbook run, the mutation check, the baseline, the error corpus, one browser round per agent; each failure went to the agent that owned the code | I added the mutation check when 8 clean workbooks in a row looked too good | The failing check re-run after each fix |
| Deliver | README, tagline, film | What to cut | Numbers copied from the eval files |

Long tasks (the design rework, the film, the first README draft) ran as separate headless Claude Code runs (`claude -p`), each with its own task file in `.vibemachina/handoff/`, the shared `CONTEXT.md` and a hard spending limit `--max-budget-usd`, so the MAIN session kept its context for decisions. I chose which tasks went out and how much each could spend.

### Three cases where Claude Code helped and had to be corrected

| Case | What happened | What changed |
|---|---|---|
| The noisy audit | The first real cost estimate proved on the first draft in 55 s for $0.13, but most of its 19 audit findings were false alarms (a tax line already in a subtotal, subtotals flagged as inconsistent, one finding repeated nine times) | Precision rules for code, and a new job for Claude: judge each candidate with the cells its evidence mentions. Haiku called correct subtotals errors, Sonnet did not, so triage uses Sonnet ($0.037 against $0.002 per sheet). On the error corpus, reports fell from 458 to 127 while exact hits rose from 10 to 13 |
| The diff that matched nothing | Claude named the same cell `dailyGasUsageTotal` in version 1 and `totalGasUsage` in version 2, so the diff paired nothing | The diff pairs by cell address too, and a new version gets the old names to reuse. The result: "Total Gas Usage changed for 99.75% of cases, average +2,429" |
| Security and a runaway agent | A security review in another session found sheet text inserted with `innerHTML`: a crafted workbook could run script through a cell label. Later a UI builder stopped its test server by killing every node process on the machine | Text goes in with `textContent`, the server sends a strict Content-Security-Policy. Every task file now says: stop only the process you started, by its id |

### What the current model did noticeably better

From this project, not a general claim: it translated real Enron sheets from a text dump of the cells closely enough that 34 of 50 matched on the first draft; it repaired 15 more from counterexamples without my help; with the surrounding cells it told a missing row from a deliberate subtotal, which the cheaper model could not; and the parallel builders delivered from written contracts in the same hour without editing each other's files. It was not reliable everywhere: it renamed fields between versions, wrote an eval script with two bugs, and once labelled an English sheet in German. Each was found by running real data.

The full log with times: [docs/claude-code-log.md](docs/claude-code-log.md).

## 6. Technologies, components and data

| Component | Use | License |
|---|---|---|
| Node.js 20+ | runtime and HTTP server, no framework | MIT |
| [SheetJS](https://sheetjs.com) `xlsx` 0.20.3, from cdn.sheetjs.com | reads .xlsx, .xls, .xlsm, .ods, .csv with formulas | Apache-2.0 |
| [HyperFormula](https://hyperformula.handsontable.com) 3.5.0 | computes the original sheet, `licenseKey: 'gpl-v3'` | GPL-3.0-only |
| [`@anthropic-ai/sdk`](https://github.com/anthropics/anthropic-sdk-typescript) 1.16.0 | Claude API calls | Apache-2.0 |
| Claude Sonnet 5.5, Claude Haiku 5.5 | understand, translate, repair, triage | Anthropic API terms |
| [Playwright](https://playwright.dev) 1.65.2 | browser checks and film footage, in `video/` | Apache-2.0 |
| Instrument Sans, JetBrains Mono | fonts, `web/fonts/` with license texts | SIL OFL 1.1 |

HyperFormula is GPL-3.0, so this repository's source is open under that license. Licenses were checked in `node_modules` and the font folder.

| Data | Source | License and use |
|---|---|---|
| Enron spreadsheet corpus | Hermans and Murphy-Hill, "Enron's Spreadsheets and Related Emails", ICSE 2015, [figshare](https://doi.org/10.6084/m9.figshare.1221767.v2) | CC BY 4.0. The 50 workbooks and 3 version pairs in `data/enron/` and the saved runs come from it; provenance in [data/enron/MANIFEST.md](data/enron/MANIFEST.md) |
| Enron error corpus | Schmitz and Jannach, "Finding errors in the Enron spreadsheet corpus", IEEE VL/HCC 2016, DOI 10.1109/VLHCC.2016.7739679 | Research data, cited; used only to score the audit |

All code in this repository was written on the day of the event; the libraries above are the only code brought in. VibeMachina is a set of instructions and scripts that run from the skill folder; none of it is copied into the repository.
