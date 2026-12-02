# Working with Claude Code: log

Short entries written while building, newest last. Times are Asia/Almaty (UTC+5), 2 December 2026.

## 14:49 Start
- The main session started this Delight session with the user's prompt. I (the Delight session, Claude Code on Opus 5.5) found the VibeMachina skill on disk, created `.vibemachina/` and wrote the plan with the article JSON contract in `.vibemachina/PLAN.md`, so that three agents could start at once without waiting for code.
- Agents started in parallel: research (demand and facts), paper scout (real arXiv papers with reproducible figures), design lead (brand, kit, landing).

## 15:05 Research agent corrected the brief
- The brief said Distill was launched in 2016 by Olah and Carter. The agent opened the sources: Distill was announced on 20 March 2017; its About page says it "operated 2016–2021"; the hiatus post (2 July 2021) was written by Olah, Cammarata, Greydanus and Tam. No source gives "months per article"; the verifiable number is "50 or more hours" of volunteer editing per early article. README uses the corrected facts.
- It found a direct competitor I did not know about: "Now I Get It" (Show HN, Feb 2026) already turns papers into interactive pages. Users in that thread reported hallucinated charts. That moved the product's centre to verification: every live figure is checked numerically against the paper's own figure.

## 15:10 Riskiest dependency checked first
- Question: can the server see the original figure precisely enough to read numbers off it? Rendered page 4 of arXiv:2003.06031 to PNG with pdfjs-dist + @napi-rs/canvas in 0.8 s, no system dependencies. So the digitizer gets a high-resolution crop of the figure, and the reader page shows the same crop next to the live chart.

## 15:20 Sandbox for model-written code
- The simulation code is written by a model after reading an untrusted PDF, so it runs in a separate Node process with the permission model (`--permission`, read access only to the runner file), in a `vm` context with string code generation turned off, with a 2 s timeout, after a static check.
- First version of the static check missed `this.constructor.constructor(...)`: the regex skipped words after a dot, which was meant for `Math.random`. Caught by my own smoke test, fixed, and the escape cases are now tests in `test/sandbox.test.js`.
- `node --test test/` fails on Windows with Node 22 (directory is treated as a file); switched the script to a glob.

## 15:25 First end-to-end run on a real paper
- arXiv:2003.06031 (Fanelli & Piazza, COVID-19 SIRD) went from PDF to article in 243 s for $0.40: read 35 s, digitize 22 s, build ~25 s per attempt, write 14 s (Haiku 5.5, $0.0014).
- The reader stage correctly flagged the hard parts on its own: irregular date ticks on the x axis, `alpha` used for two different things, ambiguous initial values. It also said the paper contains no instructions addressed to an AI.
- Both figures came out **failed** after 3 attempts (best 15.4% off). The builder's repair notes show why: it guessed the time origin three different ways because it only had axis ranges, not the picture. Fix: the build stage now gets the figure crop as an image, the same way a person would look at the figure before coding it. The checker stays independent: it compares against the digitized points, and the static check rejects any literal array of more than 12 numbers, so the curve cannot be typed in.
- I kept this paper in the example set as an honest hard case.

## 15:30 Paper scout
- The scout agent opened every arXiv abs page and found 7 papers with figures that a browser simulation can reproduce. It re-ran the SIR paper's model itself to confirm (peak I = 0.718 on day 8.07; the paper says "approximately 72% … on the eighth day").
- Licenses matter: only 5 are CC BY, so only those PDFs and figure crops are committed. For the other papers the server cuts the figure from the arXiv PDF on first view and caches it locally.

## 15:35 My own bug, caught before it cost anything
- I added the image hint to the build prompt with a Python string replace; `\n` became a real newline inside a single-quoted JS string, and the eval crashed on import. Fixed in `server/pipeline/stages.js`; I now load the module once (`node -e "import(...)"`) after every scripted edit.
