# Project

## Product

Thaw: arXiv paper (link or PDF) → living article. Claude reads the paper with its figures, picks the figure that shows the core mechanism, digitizes it, writes `simulate(p)`, a checker compares the simulation at the paper's parameters with the digitized points (NRMSE vs y-span: <6% reproduced, <15% partial, else failed; up to 2 repairs), Haiku writes the plain-language text. The article has the original figure next to its live version, sliders with the paper's value marked, an "explore" preset the paper doesn't show, and a second layer "How this was checked".

## Users and evidence (docs/research.md)

- Researchers who want their paper understood; lecturers showing a mechanism; curious readers. Distill paused in 2021: "the primary bottleneck is the amount of effort it takes to produce these articles" (distill.pub/2021/distill-hiatus). ~48 Distill articles in ~4–5 years.
- Competitor "Now I Get It" (Show HN Feb 2026) makes interactive pages from papers; users reported hallucinated charts and said they would pay only if output is proven correct → Thaw's centre is verification against the paper's own figure.
- arXiv: 284,486 submissions in 2025.

## Main moment

Original figure | live figure, paper points sit on the live curve, pill «Matches Figure 3 within 2.8%»; slider moves → live curve leaves the printed one (ghost stays) → explore preset shows what the paper didn't.

## Main path

Landing → click a saved example (no key) → article with live figure. Or paste arXiv id → /build/<job> live spectacle (stages, digitized points landing, attempt 1 fails → repair → reproduced, cost/time) → article → share link / edit.

## Scope

- In: arXiv id/URL, PDF drop, up to 2 figures per paper, line/scatter/histogram plots, saved runs for 8 papers with eval table, author edits, honest failure.
- Out: heatmaps/3D, papers needing datasets or training runs, hosting/sharing beyond local link.

## Data

- `data/papers/` inputs (CC BY PDFs committed; others fetched from arXiv). `data/runs/<slug>/` saved runs (article.json, trace.json = recorded model responses for tests, f1.png crops for CC papers). `data/eval.json` eval summary. `data/articles/` user builds (gitignored).
