# Thaw — demo film

Product: Thaw turns an arXiv paper into a living article whose key figure is rebuilt as a simulation and checked against the printed figure. Occasion: Claude Code Build Day Astana, Delight track, judges' demo, under 2 minutes, English on screen.

## Idea

The film most agents would make: a tour of landing → build page → article with captions on pale paper. Not this.

**Rule: everything printed is frozen; when Thaw touches it, it thaws into live teal ink, moves, and must refreeze back through the printed points.** The performer is one ink curve: the infected curve I(t) of the SIR paper's Figure 2 (arXiv 2609.21904, CC BY 4.0), drawn from Thaw's real digitized points and its real simulation code. It carries across every section: it is the grid in the hook, the thing Distill could not make cheaply, the line that runs through the build, the thing the checker measures, the curve the reader drags, and finally the mark. The open-circle "printed points" are the second performer: they are the truth the curve must come back to.

Rejected: (1) screen tour with captions; (2) a paper sheet character walking through a lab; (3) side-by-side "paper | live" split (user rejects split screens; the overlay "points on the live curve" is truer anyway).

## Motion language

- Signature 1, **thaw**: paper-ink line → teal ink runs along it from the left, it lifts and bends, then refreezes back through the dots (each dot pops on contact, rising ticks).
- Signature 2, **print lines**: words and fields engraved in horizontal print lines (the brand's thaw-word) that thicken into solid.
- Signature 3, **the dot as a window**: the camera dives through an open-circle marker into the next world.
- Colour worlds: A hook deep ink #11161d with a lamp-lit paper sheet; B problem rust (#7a2a12 → #b4501c light); C run deep ink + teal; D reader warm paper sheet on deep teal #08434e; E end deep ink, teal mark.
- Type: Schibsted Grotesk 800–900 for heavy words, Source Serif 4 italic for the light words (OFL, Delight/web/fonts).
- Sound world: paper and ink: dry paper slaps, pen ticks, felt thumps, glassy teal "thaw" swells; 120 BPM, D minor → F major at the end.

## Beat sheet (120 BPM, bar = 2 s)

| time | inherits | on screen / action | hands on | sound |
| --- | --- | --- | --- | --- |
| 0.0–1.6 | — | DELIGHT, huge, engraved in print lines, cut by frame; track tag forms | its print lines | kick + paper slam |
| 1.6–4.0 | print lines | lines slide into gridlines of a paper sheet; SIR Fig 2 prints in paper ink with dots; "A paper's figure is frozen in print." | frozen curve | stabs per word |
| 4.0–6.5 | frozen curve | teal runs along I, lifts, bends, refreezes through dots; chip "Matches Figure 2 within 0.2%" | live curve | swell, rising ticks |
| 6.5–10.0 | live curve | slider grows from axis, β drags 1.50→0.55, curves peel off the dots; "Move it where the paper never went." | dots left behind | drag whir, drop |
| 10–22 | a dot | dive through a dot → rust world: Distill paused July 2021 + editors' quote; generated chart without dots draws, HN "hallucinated"; "if it passes that test…" → "test" plate fills | teal plate | breakdown, then riser |
| 22–25 | teal plate | "So Thaw checks every live figure against the printed one." | the word "checks" | drop |
| 25–52 | — | real screens: landing (arXiv id), build replay (saved run, labelled), stage words + model chips: Sonnet 5.5 reads / digitizes / builds; plain code checks; repair loop (Kuramoto run: attempt 1 failed NaN → report back → attempt 2 1.0%); Haiku 5.5 writes | the article | groove |
| 52–80 | article | real article: points on the live curve, slider drag, failure stated plainly (34% off) | cost receipt | groove B |
| 80–88 | receipt | this run 69 s · $0.24; typical 1–4 min, about $0.25–0.45 | the curve | build |
| 88–102 | curve | curve becomes the mark, "Thaw" in print lines, line + track | — | resolve |

## Decisions and checks

- Engine: `src/film.html` (canvas 2D, pure `renderAt(t)`), render `node src/render.mjs`, sound `python src/sound.py`, mux in `render.cmd`.
- Footage: Playwright captures of the real product on localhost (saved runs, replay labelled on screen).
- Verified status is written in README.md after each render.
