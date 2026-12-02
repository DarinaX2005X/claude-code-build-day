# Working with Claude Code: log

Short entries written while building, newest last. Times are Asia/Almaty (UTC+5), 2 December 2026.

## 14:49 Start
- This Delight session started with the user's prompt, one session per track folder. I (the Delight session, Claude Code on Opus 5.5) found the VibeMachina skill on disk, created `.vibemachina/` and wrote the plan with the article JSON contract in `.vibemachina/PLAN.md`, so that three agents could start at once without waiting for code.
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

## 16:20 A neighbouring session's security review found a real hole
- The Breakthrough session (prompt-injection red team) ran a security review over the repo and flagged `web/js/chart/sim.js`: in the browser, the model-written `simulate()` ran in a Worker built from a Blob on the app's own origin. A malicious paper could get code into a saved article that calls this app's API (for example, starts paid builds). Hiding `fetch` inside the Worker is not a sandbox.
- Fix: the code now runs in `<iframe sandbox="allow-scripts">` without `allow-same-origin`, at `/sandbox.html`, which the server sends with its own CSP `connect-src 'none'`; the Worker is created inside it, and the page talks to it only through `postMessage`. The server side was already isolated: a separate Node process with `--permission`, `vm` without code generation from strings, a timeout and a static check.

## 16:25 Live build through the server
- POST /api/build with `https://arxiv.org/abs/2609.21904` → SSE stream → article in `data/articles/`. 74 s, $0.24, both chosen figures reproduced (0.4% and 2.6% of the y-span). On the eval run of the same paper the reader picked Figures 2 and 4 instead of 2 and 3; both runs passed the check.

## 16:35 Eval on 8 real papers (live API, Sonnet 5.5 + Haiku 5.5)
- 14 figures chosen by the pipeline: 8 reproduced, 2 partial, 4 failed. On the first attempt only 3 were reproduced; the checker → repair loop brought it to 8. Total $2.46, median 189 s per paper. Raw: `data/eval.json`, log of every attempt in each `data/runs/<slug>/article.json`.
- The COVID paper that failed in the first probe (best 15.4%) now reproduces FIG. 4 after the change that lets the builder see the figure image.
- One paper (2511.08202) has only tables; the reader stage said so and the product shows "No figure in this paper could be rebuilt" instead of inventing one.
- Because the reference points are themselves read off the figure by Claude, I checked the saved simulations against numbers stated in the paper text, with no model involved: logistic map λ(0.9) = −0.110 vs −0.1055 in the text, λ(4) = 0.695 vs ln 2 = 0.693; SIR discrete model peak 0.835 on day 11 vs "about 83% … day 11"; Kuramoto analytic order parameter 0.894 at K = 10 = √0.8; money-exchange histogram height at m≈0 is 15.5 vs 15.5 read by the scout.

## 16:55 The sandboxed iframe never answered: found by the build-view agent
- After the sandbox change, the build-view agent reported that no live curves were drawn anywhere. I reproduced it in the built-in browser: the network log showed `net::ERR_BLOCKED_BY_CLIENT` for `<iframe sandbox src="/sandbox.html">` (this browser blocks requests from opaque-origin frames), while a `srcdoc` sandboxed frame worked.
- Fix: the iframe gets the sandbox page through `srcdoc`; the page CSP allows exactly its one inline script by sha256 hash (computed by the server from `web/sandbox.html`), and the sandbox adds its own `connect-src 'none'` meta policy. Defence in depth on the server: POST/PUT with a foreign or `null` Origin get 403, and `/api/build` accepts only `application/json` or `application/pdf`, so a sandboxed frame cannot start a paid build with a "simple" cross-origin request.
- `npm test`: 14 pass, including 3 replays of recorded model answers through the real PDF rendering, sandbox and checker.

## 17:20 Screens done, browser tests green
- Reader (`/a/<slug>`) and build view (`/build/<id>`, with `?replay=<slug>`) are done by their agents. The reader agent found a bug in my server code: the server hashed `sandbox.html` byte for byte, but the browser hashes the inline script after turning CRLF into LF, so on a Windows checkout with CRLF the sandbox script would be blocked and no curve would draw. Fixed by normalising line endings before hashing, plus `.gitattributes` with `eol=lf`.
- Replays now show failed attempts too: new runs save each attempt's code, and `scripts/backfill-attempts.cjs` restored it for the saved runs from their recorded model answers.
- `npm run test:e2e`: 14 passed (7 tests × desktop 1280 and phone 375), with any console error or unhandled rejection failing the test. The first run failed on an expected 400 (no key) that the browser logs as a resource error; the filter now ignores HTTP 400/404 resource lines only.

## 17:45 A near miss with the film's working frames
- The film agent writes thousands of JPEG frames into `video/`. My checkpoint commits the whole folder, and one commit at 17:20 carried 1032 frame files (about 39 MB) into the shared repository before I noticed a later checkpoint hanging on 360 MB. I stopped it, ignored `video/footage`, `video/review`, `video/out` and raw WAVs, and untracked them; only the film source and the final MP4 are committed. The frames already pushed stay in history, because rewriting a branch that two other sessions push to would be worse than 39 MB.

## 18:10 Long tasks moved to headless runs with a spending cap
- Tasks with a clear goal now run as separate headless Claude Code processes: `claude -p --model sonnet --max-budget-usd N` with a self-contained brief file, so the lead session keeps its context for decisions. First: accessibility and speed of the reader and build view ($5 cap). The brief names the files it may touch, the files another agent is restyling at the same moment, and forbids git and killing other node processes (an Everyday agent had killed every node process on the machine at 15:31, including this project's server).

## A new lead session resumes from the logs
- The user started a fresh headless lead (`claude -p`, $25 cap) and told it to read the memory files, the previous lead's log and its subagents' logs and carry on. Before handing off the film it checked with a $0.0003 call that a child `claude -p` really bills the intended API key, because a delegated run started from the desktop app had used a different sign-in without any warning.
- Bugs the user reported, each reproduced in a real browser first: the theme menu opened but could not be clicked, because every `body > *` sits at `z-index: 1` and `<main>` comes after the header, so the article painted over the menu (now `body > .topbar { z-index: 30 }`, plus an e2e test that opens the menu over an article and picks Dark). The slider value bubble was an empty dark pill: inside `.slider`, `--paper` is the paper's numeric value, so `color: var(--paper)` fell back to ink on ink; the same bug had removed the thumb's focus ring. A model-written axis label ("Date (frame-normalised position; tick labels … unevenly spaced)") ran out of its chart; the plot now drops a trailing parenthetical, then truncates, keeping the full text as a tooltip.
- Re-read vibemachina `anti-slop.md` against the landing: "How it works" was four boxed slips with big outlined numerals. They are now one sequence of drawings on a line, with the order carried by the ordered list.
- The film goes to a separate `claude -p` on Sonnet ($8 cap) with the user's notes verbatim and the vibevideo/vibemachina rules; it recaptures the product after these fixes.
- Film v2 and v3 by `claude -p` on Sonnet ($8 and $5 caps), each reviewed by the lead frame by frame before the next round. v2 says what Thaw is in the first 25 s, shows each real page whole in a browser window with its URL before moving in, and drops the separator dots, chip rows and idle drift. The lead's review of v2 found five concrete faults: the pressed Build button lost its label, the READ and WRITE shots were unreadable whole-page views of a narrow column, the closing wordmark assembled as a doubled "TThaw", and two holds where nothing changed. v3 fixed them. The lead then moved the "34% off the print" figure off the frame edge and rendered the final cut (92 s, 44.7 MB, −15 LUFS). Nobody has listened to the sound yet.
- Clean clone check: `git clone`, `npm install`, `npm test` 14/14, server serves `/`, `/a/<slug>`, `/build/replay`. Static text is now gzipped.

## 18:40 Checked the way a judge would
- A paper outside the example set, cond-mat/9910332 (Barabási and Albert), built live through the server: FIG. 2(A) partial at 8.7%, FIG. 2(C) partial at 13.8%, 292 s, $0.44. The third repair of 2(C) produced NaN; the checker kept the best earlier attempt and the article says "Close to FIG. 2(A), off by 8.7%". One visible flaw: the printed crop of 2(A) includes the edge of the neighbouring panel.
- Bad input through the API: nonsense, empty, a non-arXiv URL, a non-existent id (9999.99999), text and random bytes sent as a PDF. Each gets a one-sentence reason; none hangs.
- Every page at 375, 768 and 1280 px in both themes, with a burst of fast navigation: no horizontal overflow and no console errors, except the design kit page, whose two inline scripts the page's own CSP blocked. They now load from files.
- Film v4 and v5 from the user's review (sounds that were the same as in every video, a chime that sounded like a payment, ultra-fast cuts at 5 to 8 s, an opening that did not say what Thaw is or why): headless Claude Code on Opus with $10 and $6 caps and a hard render deadline. The opening now starts on the real arXiv page and lifts the printed figure off it; reading holds follow a rule of about 0.3 s per word plus 0.6 s; the sounds are made from paper, pen and ink; the bass walks and a pencil-grain shaker plays while the product works; browser windows turn in depth as they arrive and settle flat to read. Not done: a match cut from the CHECK curve into the article.

## 19:10 Checked the way a program would

I asked for a pass as a machine: bursts of requests and parsing. Claude probed the server with malformed addresses, path traversal, wrong methods and 500 parallel requests. Found: an address with a broken percent-escape left the connection open forever; an unknown article answered 200 with an empty shell; article pages had no text without JavaScript; the list of examples re-read eight files on every request (300 requests took 4.3 s). Fixed: 400 for a malformed address, 404 for an unknown article, the article text with description and JSON-LD in the HTML, robots.txt, sitemap.xml and llms.txt, ETag with 304, 405 for a wrong method, a cached list. One browser-less test covers all of it. On the article page the slider card now uses its full width on wide screens.
