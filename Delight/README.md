# Thaw: arXiv figures you can move

Thaw turns an arXiv paper into a living article. Claude reads the PDF with its figures, rebuilds the figure that shows the paper's core mechanism as a simulation that runs in the browser, and plain code checks the simulation point by point against numbers read off the printed figure. The reader sees the original figure next to its live version, the paper's points sitting on the live curve, and then moves a slider to see what the paper never showed. When a figure cannot be reproduced, Thaw says so.

Built in one day at Claude Code Build Day Astana, Delight track, with Claude Code.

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

EVAL_TABLE

### Compared with one prompt to a chat model

BASELINE_TABLE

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
3. To see a build without a key, open `/build/replay?replay=kuramoto-3d-2021`. It replays a saved run and says so on screen.

Checks:

```bash
npm test            # unit tests + replays of recorded model responses; no API calls
npm run test:e2e    # browser tests (first time: npx playwright install chromium)
npm run eval        # live: rebuilds every paper in data/papers/catalog.json, needs a key, about $3
```

The tests replay the recorded model answers in `data/runs/*/trace.json` through the real pipeline: PDF rendering, the sandbox and the checker run for real, and the test passes only if they give the same verdicts as the saved run.

## How I used Claude Code

HOW_SECTION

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
