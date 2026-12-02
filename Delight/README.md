<p align="center"><img src="docs/readme/banner.svg" width="100%" alt="Thaw logo and name, with the line: arXiv figures you can move, checked against the printed ones. Beside it a small figure: open circles read off a printed plot, a faint curve through them, and a strong teal curve that a slider below has moved away from the paper."></p>

Thaw turns an arXiv paper into a living article. Claude reads the PDF with its figures and rebuilds the figure that shows the paper's mechanism as a simulation that runs in the browser. Plain code then checks the simulation point by point against numbers read off the printed figure. The reader sees the original figure beside its live version, with the paper's points sitting on the live curve, and moves a slider to see what the paper never showed. When a figure cannot be reproduced, Thaw says so and gives the number.

It is for a researcher who wants a paper understood beyond the few people who read the PDF closely, a lecturer who wants to show a mechanism instead of describing it, and a reader from another field.

Track: **Delight**. Claude Code Build Day Astana, 2 December 2026. Team: Darina Berentayeva, solo.

<p>
<img src="docs/readme/chip-node.svg" alt="Node.js 22.9+, no build step">
<img src="docs/readme/chip-models.svg" alt="Claude Sonnet 5.5 and Haiku 5.5">
<img src="docs/readme/chip-pdfjs.svg" alt="PDF.js 6.5">
<img src="docs/readme/chip-nokey.svg" alt="Saved articles open without a key">
<img src="docs/readme/chip-sandbox.svg" alt="Model code runs in a sandbox">
</p>

<p align="center">
<a href="#demo-film">Film</a>&nbsp;&nbsp;&nbsp;
<a href="#1-who-it-is-for-and-the-problem">Problem</a>&nbsp;&nbsp;&nbsp;
<a href="#2-what-is-built">What is built</a>&nbsp;&nbsp;&nbsp;
<a href="#3-accuracy-on-real-papers">Accuracy</a>&nbsp;&nbsp;&nbsp;
<a href="#4-run-it-locally">Run it</a>&nbsp;&nbsp;&nbsp;
<a href="#5-how-i-used-claude-code">Claude Code</a>&nbsp;&nbsp;&nbsp;
<a href="#6-technologies-components-and-data">Licenses</a>
</p>

## Results at a glance

Measured on 2 December 2026 on 8 real arXiv papers, with Claude Sonnet 5.5 for reading, digitizing and building and Claude Haiku 5.5 for writing. The pipeline chose the figures itself. Details, files and the commands that re-run them are in [section 3](#3-accuracy-on-real-papers).

| Result | Value |
| --- | --- |
| Figures reproduced within 6% of the y-axis span | **8 of 14**, plus 2 partial and 4 failed, each marked as such |
| Reproduced on the first attempt, then after the repair loop | **3**, then **8** |
| One prompt to the same model, checked by the same code | **4 of 14** reproduced, 10 failed with nothing telling the reader |
| Saved simulations against numbers the papers state in their text | **4 of 4** agree within a few percent, no model involved |
| Cost and time | **$2.46** for all 8 papers, median **189 s** per paper |

## Demo film

https://github.com/user-attachments/assets/eb20b2df-34c9-40c5-bf8c-d18be7ecf0ef

98 s with sound, also in the repository as [video/thaw-demo.mp4](video/thaw-demo.mp4). The film is drawn and scored in code. The product screens in it are real captures, and the build shown is a replay of a saved run, labelled as such on screen. Its source and the re-render command are in [video/](video/).

## Screenshots

<p align="center"><img src="docs/readme/shot-article.jpg" width="100%" alt="Article page for arXiv:2102.02916: the verdict 'Matches Figure 4(a) within 1.0%', Figure 4(a) as printed in the PDF on the left, and the live rebuild on the right, where the paper's points as open circles sit on the live curves."></p>

<p align="center">
<img src="docs/readme/shot-landing.jpg" width="40%" alt="Landing page: the headline 'Papers whose figures you can move', an input for an arXiv link and a Build article button, and below it a printed SIR figure next to its live version.">
<img src="docs/readme/shot-build.jpg" width="40%" alt="Build page in dark theme replaying a saved run of the Kuramoto paper: each step on the left with the model, time and cost, and on the right the printed figure beside its rebuild with the points read off it.">
<img src="docs/readme/shot-phone.jpg" width="15%" alt="The SIR article on a 390 px phone in dark theme: the printed figure, the sliders with the paper's values marked, and an Explore button.">
</p>
<p align="center"><sub>Captured from the running app with <code>scripts/readme-media.mjs</code>: an article, the landing page, a build replay, and an article on a phone.</sub></p>

## 1. Who it is for and the problem

The best way to explain a model is to let people move its parameters and watch the result change. Distill, the interactive journal edited by Chris Olah and Shan Carter, showed that, and then paused in July 2021. Its editors wrote that "the primary bottleneck is the amount of effort it takes to produce these articles and the unusual combination of scientific and design expertise required" ([Distill Hiatus](https://distill.pub/2021/distill-hiatus/)). Volunteer editors "would often spend 50 or more hours improving articles", and about 48 articles came out in four to five years. In 2025 alone arXiv received 284,486 new submissions ([arXiv stats](https://info.arxiv.org/about/reports/submission_category_by_year.html)).

How people do it today:

| Approach | What it gives | What is missing |
| --- | --- | --- |
| By hand: Idyll, Observable, Jupyter widgets, D3 | A good interactive figure | Days to weeks per figure, and someone who can both model and design |
| Chat with the PDF: ChatGPT, alphaXiv | An explanation in words | The model never runs |
| Generate a page: Now I Get It ([Show HN, Feb 2026](https://news.ycombinator.com/item?id=47195123)), about $0.65 per paper | An interactive page | Nothing checks it against the paper |

In the Now I Get It thread one reader wrote "It hallucinates like crazy" ([link](https://news.ycombinator.com/item?id=47200115)), and another said they would test it on papers they know well, "and if it passes that test it's a product I'd totally pay for" ([link](https://news.ycombinator.com/item?id=47195837)). So the check is the centre of Thaw: every live figure is compared with the paper's own printed figure, and the result is shown to the reader. The research with all sources is in [docs/research.md](docs/research.md).

## 2. What is built

The main path, end to end, with no hidden manual steps. Each step says who does the work: Claude or plain code.

| Step | Who | What happens |
| --- | --- | --- |
| Input | code | An arXiv link or id (`2003.06031` and old `cond-mat/0001432` styles), or a PDF dropped on the page. Wrong links, non-PDF, empty, broken, huge and very long files get a one-sentence explanation |
| Read | Claude Sonnet 5.5 | Reads the whole PDF as a document: the mechanism and its equations, every plotted figure with its page and bounding box, which curves are model and which are data, every parameter with a verbatim quote and page, and whether the figure can be rebuilt. The paper is treated as untrusted data |
| Digitize | Claude Sonnet 5.5 | The server renders the page with PDF.js at 3× and crops the figure. Claude reads the axis ranges and 15 to 40 points per curve, like a person with WebPlotDigitizer |
| Build | Claude Sonnet 5.5 | Writes `simulate(params, rng)` in plain JavaScript and the sliders. It sees the figure image, the axis ranges and the parameters, never the digitized numbers |
| Verify | code | A static check rejects network access, globals, `eval`, timers and any literal array of more than 12 numbers, so a curve cannot be typed in. The code runs in a separate Node process with the permission model on, in a `vm` context with a timeout. At the paper's parameters its curves are compared with the digitized points |
| Repair | Claude Sonnet 5.5 | When the check fails, its report (which curve, where the largest gap is) goes back to the builder, up to two times |
| Write | Claude Haiku 5.5 | A short plain-language article around the live figures, citing pages and using only measured numbers |
| Read and share | code | The article at `/a/<slug>`: the printed figure beside the live one, sliders with the paper's value marked, an Explore preset that shows what the paper does not, and a second layer with the check, every attempt, the assumptions, the quotes and the code |

The error is the RMSE between the simulation and the points read off the figure, as a share of the y-axis span (log axes in decades): under 6% is **reproduced**, under 15% **partial**, otherwise **failed**. A paper with no plotted figure says so instead of inventing one.

In the browser, model-written code runs in a sandboxed `srcdoc` iframe with no network access; the page's Content-Security-Policy allows only its one script by hash, and the server refuses writes from other origins.

## 3. Accuracy on real papers

<!-- eval -->
I ran the whole pipeline live on 8 real arXiv papers from different fields (`npm run eval`, results in [data/eval.json](data/eval.json), every attempt in each saved run under [data/runs/](data/runs/)).

| Paper | Field | Figure | Result | Error | Attempts |
| --- | --- | --- | --- | --- | --- |
| [2609.21904](https://arxiv.org/abs/2609.21904) | epidemiology | Figure 4 | reproduced | 3.2% | 1 |
| [2609.21904](https://arxiv.org/abs/2609.21904) | epidemiology | Figure 2 | reproduced | 0.2% | 1 |
| [2102.02916](https://arxiv.org/abs/2102.02916) | nonlinear dynamics | Figure 4(a) | reproduced | 1.0% | 2 |
| [2102.02916](https://arxiv.org/abs/2102.02916) | nonlinear dynamics | Figure 2(b) | reproduced | 4.9% | 1 |
| [2511.08202](https://arxiv.org/abs/2511.08202) | econophysics | none | no plotted figure, said so | | |
| [cond-mat/0001432](https://arxiv.org/abs/cond-mat/0001432) | econophysics | FIG. 3 | reproduced | 2.5% | 3 |
| [cond-mat/0001432](https://arxiv.org/abs/cond-mat/0001432) | econophysics | FIG. 1 | reproduced | 5.8% | 2 |
| [cond-mat/0111494](https://arxiv.org/abs/cond-mat/0111494) | opinion dynamics | Figure 2 | failed | 34.5% | 3 |
| [cond-mat/0111494](https://arxiv.org/abs/cond-mat/0111494) | opinion dynamics | Figure 1 | failed | 25.4% | 3 |
| [2407.07919](https://arxiv.org/abs/2407.07919) | dynamical systems | Figure 5 | reproduced | 4.0% | 2 |
| [2407.07919](https://arxiv.org/abs/2407.07919) | dynamical systems | Figure 6 | failed | 27.4% | 3 |
| [2411.17925](https://arxiv.org/abs/2411.17925) | nonlinear dynamics | Figure 4 | failed | 15.8% | 3 |
| [2411.17925](https://arxiv.org/abs/2411.17925) | nonlinear dynamics | Figure 5 | partial | 10.9% | 3 |
| [2003.06031](https://arxiv.org/abs/2003.06031) | epidemiology | FIG. 4 (top) | reproduced | 2.9% | 2 |
| [2003.06031](https://arxiv.org/abs/2003.06031) | epidemiology | FIG. 2 (top, Italy) | partial | 8.6% | 3 |

The failures have reasons a reader can check: the opinion-dynamics paper plots single random runs that another seed cannot match point by point, and the Kuramoto stability paper does not state its frequency distribution or seed.

**Checking the checker.** The reference points are themselves read off the figure by Claude, so a misreading could let a wrong figure pass. I compared the saved simulations with numbers the papers state in their text, with no model involved:

| Paper | Stated in the paper | The saved simulation gives |
| --- | --- | --- |
| 2407.07919, logistic map | λ(0.9) = −0.1055, λ(4) = 0.6932 | −0.110, 0.695 |
| 2609.21904, SIR | discrete model peak about 83% on day 11 | 0.835 on day 11 |
| 2102.02916, Kuramoto | analytic order parameter √(1−2/K) | 0.894 at K = 10 (√0.8 = 0.894) |
| cond-mat/0001432, money | histogram height ≈ 15.5 at m ≈ 0 | 15.5 |
<!-- /eval -->

**A paper outside the set.** To check that nothing is tuned to the examples, I built [cond-mat/9910332](https://arxiv.org/abs/cond-mat/9910332) (Barabási and Albert, scale-free networks), which the pipeline had never seen, through the server like any user. It chose FIG. 2(A) and 2(C), and both came out **partial**, off by 8.7% and 13.8% of the axis span, and the article says so. The build took 292 s and cost $0.44.

<!-- baseline -->
**One prompt against Thaw.** For each of the same 14 figures I gave Claude Sonnet 5.5 the whole PDF and one request: "Build an interactive JavaScript simulation that reproduces Figure N of this paper, with the paper's parameters as defaults", with the same code contract. Its code ran in the same sandbox and was compared with the same points ([scripts/baseline.js](scripts/baseline.js), [data/baseline.json](data/baseline.json)).

| | Reproduced | Partial | Failed |
| --- | --- | --- | --- |
| One prompt | 4 | 0 | 10 |
| Thaw | 8 | 2 | 4 |

The bigger difference is what the reader learns: one prompt gives 14 confident interactive figures and nothing says that 10 of them do not match the paper.
<!-- /baseline -->

## 4. Run it locally

Tested on Windows 10 with Node.js 22.13.0, from a clean clone. You need Node.js 22.9 or newer. There is no database, no build step and no system library: PDF rendering uses PDF.js with the prebuilt `@napi-rs/canvas`.

```bash
git clone <this repository>
cd <repository>/Delight
npm install
npm start
```

The server prints `Thaw is running at http://127.0.0.1:5317`. Open that address. The saved articles open without any key.

To build new papers, add an Anthropic API key. Restart the server after editing `.env`.

```bash
cp .env.example .env          # PowerShell: Copy-Item .env.example .env
# open .env and paste your key after ANTHROPIC_API_KEY=
npm start
```

| Variable | Required | What happens without it |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | only for new builds | Saved articles and replays work; the Build button explains how to add a key |
| `PORT` | no | 5317 |

**Main scenario.**

1. On the landing page open an example under "Open a finished article", for example the SIR epidemic. Move the infection-rate slider: the live curve leaves the paper's points and a faint curve stays where the paper is. Press Explore for the preset the paper does not show, and open "How this was checked" for the numbers.
2. With a key, paste `2609.21904` or any arXiv link and press Build article. The build page shows each step as it happens, including failed attempts and repairs, with cost and time. A paper takes 1 to 4 minutes and costs about $0.25 to $0.45.
3. Without a key, open http://127.0.0.1:5317/build/replay?replay=kuramoto-3d-2021 to watch a saved build, labelled as a replay.

**Checks.**

| Command | What it runs | API calls |
| --- | --- | --- |
| `npm test` | Unit tests and replays of recorded model answers in `data/runs/*/trace.json` through the real PDF rendering, sandbox and checker; passes only if the verdicts match the saved runs | none |
| `npm run test:e2e` | Browser tests on desktop and phone; any console error fails a test (first time: `npx playwright install chromium`) | none |
| `npm run eval` | Rebuilds every paper in `data/papers/catalog.json` | live, about $3 |

**For programs.** A script, a crawler or a language model gets the same content as a person, without running JavaScript.

| Address | What it returns |
| --- | --- |
| `/a/{slug}` | The article with its full text, description, Open Graph tags and schema.org JSON-LD already in the HTML; 404 for an unknown article |
| `/api/articles/{slug}` | The same article as JSON: text blocks and, per figure, axes, parameters, digitized points, simulation code and the check results |
| `/api/examples` | List of saved articles with the check status and error per figure |
| `/llms.txt`, `/sitemap.xml`, `/robots.txt` | Site map for language models and crawlers; build pages and the paid build API are disallowed |

Errors are JSON with a matching status (`{"error": {"code", "message"}}`). Static files send an ETag and answer 304 to a repeat request; a wrong method gets 405; a malformed address gets 400. A burst of 500 parallel requests to the first page is answered in under 2 s on a laptop.

## 5. How I used Claude Code

I built Thaw with **VibeMachina**, my own skill for Claude Code: written rules, small scripts and a project memory that turn one Claude Code session into a small studio that takes a product from an idea to delivery. I do not type the code. I decide the product and check what comes back; agents research, design and build in parallel.

<p align="center"><img src="docs/readme/pipeline.svg" width="100%" alt="VibeMachina pipeline. Top: me, the live dashboard and the project memory files. My findings go through the dashboard; the dashboard reads the memory. Middle: the MAIN session, one per product folder. Bottom: seven steps: brief, idea, leads in parallel, plan, builders in parallel, look and fix, deliver; an amber note says what was simplified today. Below: the rules and scripts every step relies on, and a band for long tasks run as headless Claude Code with a spending cap."></p>

<sub>Solid boxes are roles and steps; dashed boxes are what every step relies on. The amber box is what was simplified for a one-day event.</sub>

### What VibeMachina is made of

| Part | What it holds |
| --- | --- |
| `SKILL.md` | The goal (a product a stranger understands in seconds and a judge cannot break with their own input), the team, the hard rules |
| Product rules | How to find an idea in demand that already exists, turn it into a product with one main moment, and what a complete product owes its users |
| Design rules | Anti-slop bans, taste, craft, UX, motion, copy and art, read in full by whoever decides the look, plus a reference gallery |
| Flow rules | Planning, building, working files, visual checks |
| Delivery rules | The README structure; a film and a deck through the companion skills `vibevideo` and `vibepreza` |
| Scripts | `init` (working files), `dashboard`, `checkpoint` (a commit every 15 to 20 minutes), `check-plan` (no two parallel parts own the same file), `feedback` (findings), `textlint`, `style-audit` (how consistently a page keeps its design system) |
| Project memory | [.vibemachina/](.vibemachina/) in this folder: BRIEF (my request word for word and my decisions), REQUIREMENTS, PROJECT, DESIGN, PLAN, STATE (a recovery cursor), TESTING (findings) |

### The principles it runs on

- **The idea comes from existing demand.** Agents open sources and quote them; a fact recalled from memory does not count.
- **A team, not one agent.** MAIN owns the product and the final say. Leads decide whole areas beside it: the design lead the brand, the system and the kit, the tech lead the contracts and the riskiest dependency. Builders each own one set of files, so they work in parallel without colliding.
- **The plan is a direction.** It fixes what must exist, the contracts between parts and who owns which files. The how is left to agents who are as capable as MAIN.
- **Checks run on real inputs, not on an agent's report.** One check per thing, by something other than the agent that made it: run the real file, open the real screen.
- **Memory is written by agents for agents**, so any session can resume after a context reset or be replaced by a fresh one.
- **No invented numbers, customers or capabilities**, including in this README and the film.

### How I follow and steer the work

Each track of the event has its own folder and its own MAIN session. The dashboard (`dashboard.mjs`) shows every product in the repository on one page and refreshes live from the `.vibemachina/` files: what each session is doing now, its key decisions, next steps, agents, plan stages, services and a countdown to the deadline. When I find a problem I write it there as a tester. The finding is saved to `TESTING.md` with its owner, and the builder reads its open findings with `feedback.mjs` before it reports and answers each one. Nobody is interrupted mid-task, and nothing I write gets lost in a chat.

### What was simplified for a one-day event

Normally the plan is a set of stage files (`.vibemachina/stages/NN-name.md`), one per stage, where every task has its agent, its files and its dependencies, `check-plan.mjs` verifies them, and building waits for my one approval. Today I told the session to work without pausing, so the plan was one page of contracts and file ownership in `PLAN.md`, with no stage files and no approval step. The rest of the pipeline ran as usual.

### The pipeline for Thaw

| Step | What the agents did | What I decided | How it was checked |
| --- | --- | --- | --- |
| Brief | Saved my request verbatim in `BRIEF.md` | The track and the idea; English interface; Haiku or Sonnet per task in the product, never Opus; the key only in a local `.env` | Every later step points back to the brief |
| Idea | A research agent opened every source and quoted it. It corrected two facts I had from memory (Distill was announced in 2017; the hiatus post had four authors) and found a competitor I did not know, Now I Get It, with users asking for exactly this check | Keep the idea; put the check against the printed figure at the centre | Quotes compared with the raw page text |
| Leads | Design lead: read the design rules in full, chose the brand (science print and living ink, open fonts) and built the kit before any screen. MAIN: one JSON contract for an article and for the build event stream. Probe: render a real arXiv page to PNG (0.8 s with PDF.js). Paper scout: 7 papers with reproducible figures, every parameter with a quote and page | Which papers go into the example set | The scout re-ran one model itself: peak 0.718 on day 8.07 against "approximately 72% … on the eighth day" |
| Builders | The article reader with the shared chart and simulator, the live build view with its replay, a landing hero rebuilt by a Sonnet agent | An animated background and a more interesting first screen | The main path ran end to end on a real paper about an hour after the start |
| Look and fix | Unit tests with replays of recorded answers, browser tests on desktop and phone, a pass per screen at 375, 768 and 1280 in both themes, the live eval, the one-prompt baseline, the check against numbers in the papers' text | My findings as a tester: the film was unclear to a newcomer, text overlapped objects, the theme switch did not respond | Each finding reproduced in a real browser before the fix, then a test added |
| Deliver | README from the log and the eval files; the film in code with `vibevideo`, revised twice after my review | What a newcomer must understand in the first 25 s of the film | Frames checked at every changed moment; a clean clone install and test run |

Long tasks with a clear goal (an accessibility and speed pass, the film revisions) ran as separate headless Claude Code processes, `claude -p --max-budget-usd N`, each with a self-contained brief, a hard spending cap of $5 to $8, the files it may touch and the files it must not. The lead session kept its context for decisions and reviewed each result itself before the next round. When the lead session had to be replaced in the afternoon, a fresh session read the memory files and the earlier logs and continued from where it stopped.

### Three cases where Claude Code helped and had to be corrected

| Case | What happened | What changed |
| --- | --- | --- |
| The first real paper failed | On the COVID-19 paper every attempt missed (best 15.4%). The builder's notes showed it guessing the time origin three different ways, because it saw axis ranges but not the figure | The build step now sees the figure image, as a person looks at a figure before coding it. On the eval run the same paper reproduced FIG. 4. The builder still never sees the digitized numbers |
| A security hole found by another session | The Breakthrough session, which red-teams agents for prompt injection, flagged that model-written code ran on the app's own origin, so a malicious paper could make a saved article call the API. After the move to a sandboxed iframe the build-view agent noticed that no curves were drawn anymore: the built-in browser blocked sandboxed frames loaded by URL | A `srcdoc` sandbox with a CSP hash and no network, and the server refuses writes from other origins. Both steps are in the log |
| My review of the screens and the film | I reported that the theme switch did not respond, a dark empty pill sat over a slider, and the film was hard to follow for someone new to the product. The agent reproduced each problem first: the menu opened under the article because of a stacking rule, and inside the slider `--paper` holds a number, so the bubble text was ink on ink and the keyboard focus ring was gone | Two CSS fixes and a browser test. The film was rebuilt around what Thaw is, with each real page shown whole before the camera moves in; the next review found five more faults in frames, and the following round fixed them |

### What the current model did noticeably better

From this project, not a general claim: it read whole PDFs with their figures and caught what a careful reader would, such as a caption that says N = 1000 when the text says N = 10000, a figure that reuses `alpha` for two different things, and a paper whose only results are tables. It read numbers off plots precisely enough that 4 independent checks against numbers in the text agree within a few percent. And it used a checker's report to repair its own code instead of starting over, which took the reproduced figures from 3 to 8.

**What I would do next.** Show readers which points of the original were read and how, so they can correct a misread point in place; support heatmaps and phase portraits; let authors publish a living article at a stable link next to the arXiv listing.

The full working log with times and mistakes: [docs/claude-code-log.md](docs/claude-code-log.md).

## 6. Technologies, components and data

| What | Version | License | Used for |
| --- | --- | --- | --- |
| Node.js | 22 | MIT | server, sandbox |
| @anthropic-ai/sdk | 1.16 | MIT | Claude API calls |
| pdfjs-dist | 6.5 | Apache-2.0 | rendering PDF pages to crop figures |
| @napi-rs/canvas | via pdfjs-dist | MIT | canvas for PDF.js in Node |
| pdf-lib | 1.17 | MIT | page counting, PDF validation |
| Playwright | 1.65 | Apache-2.0 | browser tests, README screenshots, film footage |
| Schibsted Grotesk | variable | SIL OFL 1.1 ([OFL.txt](web/fonts/schibsted-grotesk/OFL.txt)) | interface type |
| Source Serif 4 | variable | SIL OFL 1.1 ([OFL.txt](web/fonts/source-serif-4/OFL.txt)) | article type |

**Models.** Claude Sonnet 5.5 for reading, digitizing and building; Claude Haiku 5.5 for writing. The cost shown in the product uses Sonnet 5.5 at $2 / $10 and Haiku 5.5 at $0.10 / $0.50 per million input / output tokens.

**Papers.** [data/papers/README.md](data/papers/README.md) lists every paper with its arXiv license. PDFs and figure crops are committed only for papers under CC BY 4.0. For papers under arXiv's default license, the PDF is downloaded from arXiv when needed and the figure crop is cached locally in `data/cache/`, which is not committed. Saved runs contain text and numbers derived from the papers, with the source, page and quote for every parameter.

**Guidance and code.** VibeMachina, `vibevideo` and the design references are instructions and small helper scripts; they contain no product code. The code in this folder was written on 2 December 2026 and is MIT licensed.
