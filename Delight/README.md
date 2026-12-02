# Thaw: arXiv figures you can move

Thaw turns an arXiv paper into a living article. Claude reads the PDF with its figures, rebuilds the figure that shows the paper's core mechanism as a simulation that runs in the browser, and plain code checks the simulation point by point against numbers read off the printed figure. The reader sees the original figure next to its live version, the paper's points sitting on the live curve, and then moves a slider to see what the paper never showed. When a figure cannot be reproduced, Thaw says so.

Built in one day at Claude Code Build Day Astana, Delight track, with Claude Code.

**Demo film (1.5 min):** [video/thaw-demo.mp4](video/thaw-demo.mp4). It was made in code; the product screens in it are real captures, and the build shown is a replay of a saved run, labelled as such on screen.

<p align="center"><img src="docs/readme/article.png" width="830" alt="Thaw article page for arXiv:2102.02916: Figure 4(a) as printed in the PDF on the left, the live rebuild on the right with the paper's points as open circles sitting on the live curve, and the pill 'Matches Figure 4(a) within 1.0%'."></p>

<p align="center">
<img src="docs/readme/landing.png" width="32%" alt="Landing page: headline 'Papers whose figures you can move', an arXiv input, and a printed SIR figure next to its live version.">
<img src="docs/readme/build.png" width="32%" alt="Build view in dark theme replaying a saved run: the agents' log on the left with page references and equations, the printed figure and the rebuilt curves on the right.">
<img src="docs/readme/phone.png" width="16%" alt="The article on a 375 px phone in dark theme: the live figure first, then the printed one.">
</p>
<p align="center"><sub>Captured from the running app: the landing page, a replay of a build, and an article on a phone.</sub></p>

[What it is for](#who-it-is-for-and-the-problem) · [What works and how accurate it is](#what-is-implemented-and-how-accurate-it-is) · [Run it](#run-it-locally) · [How I used Claude Code](#how-i-used-claude-code) · [Licenses](#technology-components-and-data)

## Who it is for and the problem

Thaw is for three people: a researcher who wants a paper understood beyond the few people who read the PDF closely, a lecturer who wants to show students a mechanism instead of describing it, and a curious reader from another field.

The best way to explain a model is to let people move its parameters and watch the result change. Distill, the interactive journal edited by Chris Olah and Shan Carter, proved that, and then paused in July 2021. Its editors wrote that "the primary bottleneck is the amount of effort it takes to produce these articles and the unusual combination of scientific and design expertise required" ([Distill Hiatus](https://distill.pub/2021/distill-hiatus/)). Volunteer editors "would often spend 50 or more hours improving articles". About 48 articles came out in four to five years. Meanwhile arXiv received 284,486 new submissions in 2025 alone ([arXiv stats](https://info.arxiv.org/about/reports/submission_category_by_year.html)).

How people do it today:

- **By hand.** Idyll, Observable, Jupyter with widgets, or custom D3. It takes days to weeks per figure and needs someone who can both model and design.
- **Chat with the PDF.** ChatGPT, alphaXiv and similar tools explain a paper in words. They do not run the model.
- **Generate a page.** Now I Get It ([Show HN, Feb 2026](https://news.ycombinator.com/item?id=47195123)) turns a paper into an interactive page for about $0.65. Nothing checks the page against the paper. In that thread one reader wrote "It hallucinates like crazy" ([link](https://news.ycombinator.com/item?id=47200115)), another "LLMs can be overly credulous with the authors' claims" ([link](https://news.ycombinator.com/item?id=47196029)), and another said they would test it on papers they know well, "and if it passes that test it's a product I'd totally pay for" ([link](https://news.ycombinator.com/item?id=47195837)).

So I put the check at the centre. Generating an interactive page is easy now. Knowing that the page still says what the paper says is the part people asked for. The full research with all sources is in [docs/research.md](docs/research.md).

## What is implemented and how accurate it is

The main path, end to end, with no hidden manual steps:

1. **Input.** An arXiv link or id (new `2003.06031` and old `cond-mat/0001432` styles), or a PDF dropped on the page. Wrong links, non-PDF files, empty, broken, huge and very long files get a one-sentence explanation.
2. **Read** (Claude Sonnet 5.5, whole PDF as a document). It returns the mechanism and its equations, every plotted figure with its page, a bounding box, which curves come from the model and which are measured data, every parameter with a short verbatim quote and page, and a verdict on whether the figure can be rebuilt. The prompt treats the paper as untrusted data.
3. **Digitize** (Sonnet 5.5). The server renders the page with PDF.js at 3× and crops the figure. Claude reads axis ranges and 15–40 points per curve, like a person with WebPlotDigitizer.
4. **Build** (Sonnet 5.5). Claude writes `simulate(params, rng)` in plain JavaScript and the sliders. It sees the figure image, axis ranges and the paper's parameters, never the digitized numbers.
5. **Verify** (plain code, no model). A static check rejects network, globals, `eval`, timers and any literal array of more than 12 numbers, so a curve cannot be typed in. The code runs in a separate Node process with the permission model on, in a `vm` context without string code generation, with a timeout. At the paper's parameters its curves are compared with the digitized points. The error is RMSE as a share of the y-axis span (log axes in decades): under 6% is **reproduced**, under 15% **partial**, otherwise **failed**. If it fails, the checker's report (which curve, where the largest gap is) goes back to the builder for up to two repairs.
6. **Write** (Claude Haiku 5.5). A short plain-language article around the live figures, citing pages, using only numbers that were measured.
7. **Read and share.** The article opens at `/a/<slug>`: the original figure beside the live one, sliders with the paper's value marked, an "explore" preset showing something the paper does not, and a second layer with the check, every attempt, assumptions, quotes and the code. The person who built it can edit the text and the default slider values and copy the link.

### Accuracy on real papers

<!-- eval -->
I ran the whole pipeline live on 8 real arXiv papers from different fields (2026-12-02, Sonnet 5.5 for reading, digitizing and building, Haiku 5.5 for writing). The pipeline chose the figures itself. Error is the RMSE between the simulation at the paper's parameters and the points read off the printed figure, as a share of the y-axis span.

| Paper | Field | Figure | Result | Error | Attempts |
| --- | --- | --- | --- | --- | --- |
| [2609.21904](https://arxiv.org/abs/2609.21904) | epidemiology | Figure 4 | reproduced | 3.2% | 1 |
| [2609.21904](https://arxiv.org/abs/2609.21904) | epidemiology | Figure 2 | reproduced | 0.2% | 1 |
| [2102.02916](https://arxiv.org/abs/2102.02916) | nonlinear dynamics | Figure 4(a) | reproduced | 1.0% | 2 |
| [2102.02916](https://arxiv.org/abs/2102.02916) | nonlinear dynamics | Figure 2(b) | reproduced | 4.9% | 1 |
| [2511.08202](https://arxiv.org/abs/2511.08202) | econophysics | none | no plotted figure, said so | – | – |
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

**8 of 14 figures reproduced, 2 partial, 4 failed.** On the first attempt only 3 were reproduced; the rest came from the repair loop. The whole set cost $2.463; the median paper took 189 s. The failures are honest: the opinion-dynamics paper shows single random runs that another seed cannot match point by point, and the Kuramoto stability paper does not state its frequency distribution or seed. The results are in [data/eval.json](data/eval.json), and every attempt is in each saved run.

The reference points are themselves read off the figure by Claude, so a misreading could let a wrong figure pass. I checked the saved simulations against numbers that the papers state in their text, with no model involved:

| Paper | Stated in the paper | The saved simulation gives |
| --- | --- | --- |
| 2407.07919, logistic map | λ(0.9) = −0.1055, λ(4) = 0.6932 | −0.110, 0.695 |
| 2609.21904, SIR | discrete model peak about 83% on day 11 | 0.835 on day 11 |
| 2102.02916, Kuramoto | analytic order parameter √(1−2/K) | 0.894 at K = 10 (√0.8 = 0.894) |
| cond-mat/0001432, money | histogram height ≈ 15.5 at m ≈ 0 | 15.5 |
<!-- /eval -->

### Compared with one prompt to a chat model

<!-- baseline -->
Could a single prompt do the same? For each of the same 14 figures I gave Claude Sonnet 5.5 the whole PDF and one request: "Build an interactive JavaScript simulation that reproduces Figure N of this paper, with the paper's parameters as defaults", with the same code contract. Its code ran in the same sandbox and was compared with the same points ([scripts/baseline.js](scripts/baseline.js), [data/baseline.json](data/baseline.json)).

| | Reproduced | Partial | Failed |
| --- | --- | --- | --- |
| One prompt | 4 | 0 | 10 |
| Thaw | 8 | 2 | 4 |

The bigger difference is what the reader learns. A single prompt gives 14 confident interactive figures, and nothing tells you that 10 of them do not match the paper. Thaw marks every figure as reproduced, partial or failed, with the number.
<!-- /baseline -->

## Run it locally

You need Node.js 22.9 or newer (I tested on 22.13.0, Windows 10, and on a clean clone). No database, no build step, no system libraries: PDF rendering uses PDF.js with the prebuilt `@napi-rs/canvas`.

```bash
git clone <this repository>
cd <repository>/Delight
npm install
npm start
```

Open http://127.0.0.1:5317. The saved examples open without any key.

To build new papers, add an Anthropic API key:

```bash
cp .env.example .env
# open .env and paste your key after ANTHROPIC_API_KEY=
npm start
```

On Windows PowerShell use `Copy-Item .env.example .env`. Restart the server after editing `.env`.

What to click for the main scenario:

1. On the landing page, open any example under "Open a finished article", for example the SIR epidemic. Move the infection-rate slider: the live curve leaves the paper's points, and the faint curve stays where the paper is. Press "Explore" to see the preset the paper does not show. Open "How this was checked" for the numbers.
2. With a key: paste `2609.21904` (or any arXiv link) and press "Build article". The build page shows each step as it happens, including failed attempts and repairs, with cost and time. It takes 1–4 minutes and costs about $0.25–0.45 per paper.
3. To see a build without a key, open http://127.0.0.1:5317/build/replay?replay=kuramoto-3d-2021. It replays a saved run and says so on screen.

Checks:

```bash
npm test            # unit tests + replays of recorded model responses; no API calls
npm run test:e2e    # browser tests (first time: npx playwright install chromium)
npm run eval        # live: rebuilds every paper in data/papers/catalog.json, needs a key, about $3
```

The tests replay the recorded model answers in `data/runs/*/trace.json` through the real pipeline: PDF rendering, the sandbox and the checker run for real, and the test passes only if they give the same verdicts as the saved run.

## How I used Claude Code

I built Thaw in one afternoon with Claude Code (Opus 5.5 for the lead session and most agents, Sonnet 5.5 for later agents once I asked to save limits). I wrote the brief and made the decisions; agents did the research, design and code, and every claim they made was checked by something other than the agent that made it. The full working log, with times and the mistakes, is in [docs/claude-code-log.md](docs/claude-code-log.md). The working files that agents used to coordinate are in [.vibemachina/](.vibemachina/).

<p align="center"><img src="docs/pipeline.svg" width="830" alt="How Thaw was built: the main session starts three track sessions; in the Delight session research, paper scout and design lead run in parallel while the lead writes the plan and probes the riskiest step; builders make the screens on a shared contract; a live eval and a one-prompt baseline measure accuracy; checks and fixes; README and film."></p>

**The pipeline, stage by stage.**

1. **Start.** A main Claude Code session started three sessions, one per track, in the same repository, each with my prompt and its own folder. I chose the track and the idea; the Delight session decided the angle: verification against the paper's own figure is the centre of the product.
2. **Idea and demand check.** A research agent opened every source and quoted it word for word. It corrected two facts I had from memory: Distill was announced in 2017 (its About page says it operated 2016–2021), and the hiatus post was drafted by Olah, Cammarata, Greydanus and Tam. It also found a competitor I did not know, Now I Get It, and the users in that thread asking for exactly the check Thaw does. How it was checked: links to pages it opened, quotes checked against the raw page text.
3. **Real inputs first.** The riskiest question was whether the server can see a figure well enough to read numbers off it, so the lead session rendered a real arXiv page to PNG before anything else (0.8 s with PDF.js, no system dependencies). A paper scout agent found 7 papers with figures a browser simulation can reproduce, recorded every parameter with a quote and page, checked licenses, and re-ran one model itself to confirm (peak 0.718 on day 8.07 against "approximately 72% … on the eighth day").
4. **Leads and contract.** The lead session wrote one JSON contract for an article and the event stream of a build, so the design lead, the reader builder and the build-view builder could start at once without waiting for each other. The design lead read the design references in full, chose the brand (science print and living ink, open-licensed fonts) and built the kit before anyone built a screen.
5. **Main path early.** The pipeline, sandbox and checker worked end to end on a real paper about an hour after the start, and stayed working while the screens were built on top.
6. **Builders.** One agent per set of files: the article reader with the shared chart and simulator, the live build view with its replay, and a Sonnet agent that rebuilt the landing hero after I asked for an animated background and a more interesting first screen.
7. **Checks.** Unit tests and replays of recorded model answers through the real pipeline (`npm test`), browser tests (`npm run test:e2e`), one browser pass per finished screen at 375, 768 and 1280 in both themes, a live eval on 8 papers, a one-prompt baseline with the same checker, and an independent comparison with numbers the papers state in their text.
8. **Fixes, texts and film.** Every problem went back to the agent that owned the file. The README is assembled from the log and the eval files; the film was made in code by a separate agent with real product footage.

**Where Claude Code helped, and what had to be fixed.**

- **The repair loop is where the accuracy comes from.** On the first attempt only 3 of 14 figures matched the paper. The checker's report (which curve, where the largest gap is) went back to Claude, and after up to two repairs 8 matched. In the Kuramoto paper the first attempt produced `NaN`; the repair fixed the integration and matched within 1.0%. I did not tune anything by hand per paper.
- **The first real run failed, and the logs said why.** On the COVID-19 paper every attempt missed (best 15.4%). The builder's own notes showed it guessing the time origin three different ways, because it saw axis ranges but not the figure. I gave the build step the figure image, as a person would look at a figure before coding it; on the eval run the same paper reproduced FIG. 4. The checker stayed independent: the builder never sees the digitized numbers, and code with a literal array of more than 12 numbers is rejected.
- **A neighbouring session found a security hole in my code.** The Breakthrough session runs prompt-injection red teaming, and its security review flagged that model-written code ran in the browser on the app's own origin, so a malicious paper could make a saved article call the API. I moved the code into a sandboxed iframe with no network access; then the build-view agent noticed that no curves were drawn anymore, and the network log showed the built-in browser blocking sandboxed frames loaded by URL. The final version uses `srcdoc` with a CSP hash, and the server refuses writes from other origins. Both steps are in the log.
- **The subscription ran out two hours before the deadline.** I started a new Claude Code session on API credits and told it to read the memory files and the logs of the lead session and its subagents. It reproduced each bug I had reported in a real browser before changing anything. The theme menu opened under the article because of a stacking rule. The slider's value bubble was an empty dark pill because inside the slider `--paper` holds a number, not a colour, so the text came out ink on ink. The same bug had also removed the keyboard focus ring. Each fix comes with a browser test. Earlier, delegation started from inside the desktop app had billed the subscription without any warning. A $0.0003 test call confirmed the credits were really used before the film went to a separate Sonnet process with a spend cap.
- **My own mistakes, caught by tests.** A scripted prompt edit put a real newline inside a JavaScript string and crashed the first eval on import; the first sandbox filter let `this.constructor.constructor` through. Both were caught before they cost anything and are now covered by tests.

**What the current model did noticeably better than earlier ones.** It read whole PDFs with their figures and caught problems a careful reader would: a caption that says N = 1000 when the text says N = 10000, a figure that reuses `alpha` for two different things, a paper whose only results are tables. It read numbers off plots precisely enough that 4 independent checks against numbers in the text agree within a few percent. And it used a checker's report to repair its own code instead of starting over, which took the reproduced figures from 3 to 8.

**What I would do next.** Show readers which points of the original were read and how, so they can correct a misread point in place; support heatmaps and phase portraits; let authors publish a living article at a stable public link next to the arXiv listing.

## Technology, components and data

| What | Version | License | Used for |
| --- | --- | --- | --- |
| Node.js | 22 | MIT | server, sandbox |
| @anthropic-ai/sdk | 1.16 | MIT | Claude API calls |
| pdfjs-dist | 6.5 | Apache-2.0 | rendering PDF pages to crop figures |
| @napi-rs/canvas | (via pdfjs-dist) | MIT | canvas for PDF.js in Node |
| pdf-lib | 1.17 | MIT | page counting, PDF validation |
| Playwright | 1.65 | Apache-2.0 | browser tests |
| Schibsted Grotesk | variable | SIL OFL 1.1 ([web/fonts/schibsted-grotesk/OFL.txt](web/fonts/schibsted-grotesk/OFL.txt)) | interface type |
| Source Serif 4 | variable | SIL OFL 1.1 ([web/fonts/source-serif-4/OFL.txt](web/fonts/source-serif-4/OFL.txt)) | article type |

Models: Claude Sonnet 5.5 for reading, digitizing and building; Claude Haiku 5.5 for writing. Prices used for the cost shown in the product: Sonnet 5.5 $2 / $10 and Haiku 5.5 $0.10 / $0.50 per million input / output tokens.

Papers: [data/papers/README.md](data/papers/README.md) lists every paper with its arXiv license. PDFs and figure crops are committed only for papers under CC BY 4.0. For papers under arXiv's default license, the PDF is downloaded from arXiv when needed and the figure is cut from it on first view and cached locally (`data/cache/`, not committed). Saved runs contain text and numbers derived from the papers, with the source, page and quote for every parameter.

The code in this folder was written on 2 December 2026 and is MIT licensed.
