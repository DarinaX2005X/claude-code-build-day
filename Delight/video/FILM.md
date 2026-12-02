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

## Handoff (first full render done, 2 Dec, ~11:00 UTC)

**Done.** `video/thaw-demo.mp4`: 1920×1080, 60 fps, H.264 + AAC 48 kHz, 92.0 s, 45.1 MB. Built, ran, seen in frames (contact sheets in `video/review/`); motion audit run on a 30 fps preview (`review/audit_full.json`); the mix was never listened to by a human. Source: `src/film.html` + `src/film.js` (canvas, pure `renderAt(t)`), `src/data.js` (generated from `data/runs/*.json`), `src/foot.js` (footage index, generated), `src/sound.py` (music + SFX from `audio/events.json`), `src/render.mjs` (stills / frames / events), `src/capture.mjs` (Playwright footage), `src/sheet.py` (contact sheets). Footage in `video/footage/{landing,build,article,fail}` (gitignored).

**Edits made after the first render started (in source, NOT yet in the MP4):** whip joins (content leaves left / next arrives from right) at 41.0, 51.4, 55.4, 68.0, 75.0 with whooshes; hook problem line "Bringing one to life by hand is slow, rare work." under the plot (3.25 s); track tag plate width fixed; hallucinated chart keeps wobbling; C4 dolly origin moved so the sheet does not cover the left text. Re-render to include them.

**Recapture after the landing/shared-style restyle (~18:55 Almaty = 12:55 UTC)**, from `Delight/` with the Thaw server on 5317 (saved runs and replay only, no API calls):
```
node video/src/capture.mjs landing
node video/src/capture.mjs build --max 60
node video/src/capture.mjs article
node video/src/capture.mjs fail
node video/src/mkfoot.mjs
node video/src/render.mjs stills 26 28.5 31 35 39 50.5 53 57 61 70 --out video/review/check
python video/src/sheet.py video/review/check video/review/check.jpg 4 480
```
Then look at `video/review/check.jpg`: the crops are page-pixel rectangles and must still frame the right things if the layout moved: landing input/button (`map(1201, 425)` = button centre, crop keys in scene C2), build page (`BUILD_CROP`, `cropKeys` in C3/C5, real attempts panel `[880, 0, 685, 800]` at replay 21 s in C4), article pair (`cropPair`/`cropLive` in D1; slider row was y≈700), failure (D2 crops). Fix numbers in `src/film.js` if needed.

**Re-render (≈13 min):** `video\render.cmd` (Windows; from any folder). It runs mkfoot, events, sound.py, loudnorm to -15 LUFS, 60 fps frames with 6 browsers into `video/out/frames60` (--force), and muxes `video/thaw-demo.mp4` with h264_nvenc at 3.8 Mbit/s (≈45 MB; lower `-b:v` if it goes over 50 MB). Audit: `python C:\Users\user\.codex\skills\vibevideo\scripts\motion_audit.py video/thaw-demo.mp4 --sheet video/review/final --joins video/review/final_joins.jpg --json video/review/final.json`.

**Weakest, in order, and what I would change:**
1. Footage passages 28–42 s and 52–68 s are low in visible change (audit 10–55 %): the real pages are quiet text. Keep the crop-camera keys but add one acted overlay per stage (e.g. the digitized dots lifting off the "As printed" crop in DIGITIZE, code lines streaming in BUILD), and cut each stage to ~2.5 s.
2. Joins into footage scenes were hard cuts to an empty field (fixed in source with whips, unrendered). Better still: a match cut from the C3 "Rebuild" plot crop into the C4 drawn plot at the same size and place.
3. 16–22 s (generated chart, HN quote) and 78–84 s (cost) hold too long; tighten by ~1.5 s each or add an acted event.
4. Sound unheard: check that word pops are not too loud vs music, and the 43.3–44.4 s drop-out (shatter) reads as intended.
5. The hook states the problem only as "frozen in print" + one line; the Distill and HN evidence comes at 10–22 s.

## Change note (2 Dec, usage-limit stop)
- Fixed in src/film.js (C5 WRITE): footage now shows the log's real "Write the article · Haiku 5.5" step (footage 31.2–35.4 s, crop zooms to it) instead of the Sonnet "Write the simulation" step. Not yet previewed or rendered.
- NOT done: tightening 16–22 s / 78–84 s (needs a global time cut or acted events; music is on absolute times), camera moves on real screens (planned: ruler crop ~[880,440,690,200] in C3 at 37.6–40.4 s; slider/curve zoom in D1 59.6–65 s), recapture after the 18:55 restyle, new render, audit. thaw-demo.mp4 is untouched.
- Clock note: the machine clock read 11:04 UTC at start (not 18:20 as briefed), so the recapture window was still ~2 h away.

## v2 (2 Dec, after the user's verdict on v1)

User verdict: the track plate overflowed, headlines ran over objects, dots and chip rows were slop, slides while a shot holds were idle motion, and a stranger could not read the cropped product shots. v2 keeps the idea (frozen print thaws into live ink and must refreeze through the printed points) and the 92 s grid (music sections in `sound.py` are on absolute times), and changes:

| time | what is on screen | change from v1 |
| --- | --- | --- |
| 0–10 | hook: sheet with a header band (headline) above the plot, plot below, slider under it | one fitted two-line tag plate ("Claude Code Build Day Astana" / "Delight track"); headline moved off the curves; match chip moved into the header band; camera push reduced to the thaw, plus short camera kicks on thaw, refreeze and release |
| 10–22 | problem: Distill sheet (text left, sheet right), editors' quote in three static lines, generated chart card (narrower, text column clear), "test" plate fills the frame | quote no longer rides across the frame; no tilted "hallucinated?" pill; the chart carries a plain line "No printed points to check it against"; no dash or dot separators |
| 22–26.8 | what Thaw is: "Thaw turns an arXiv paper into a living article. Every figure is rebuilt as a simulation you can drag, and checked against the printed one." with printed points and a live line below | new sentence (rule: learn what Thaw is within 25 s) |
| 26.6–30.2 | real landing page whole inside a browser window (URL `localhost:5317`), then in to the input and button, link typed, Build pressed, button fills the frame | whole page first, plain caption 58 px |
| 30–41.2 | real build page (`localhost:5317/build/replay`): whole page, then READ, DIGITIZE, BUILD crops; one caption per stage naming who does it | footage moments chosen where the cards are drawn; chips gone |
| 41–51.6 | CHECK / REPAIR / CHECK drawn from the saved Kuramoto run: plain code compares, attempt 1 failed (NaN, shake), report flies back to Claude, attempt 2 matches within 1.0% | verdict plates in the sheet header band, level; no tilted pills; no dolly or slide while holding |
| 51.4–55.6 | WRITE: Haiku step in the real build page | browser window, one caption |
| 55.4–68.2 | finished article: whole page, then the figure pair and slider, the drag recorded from the real page | one 56 px caption at a time |
| 68–75 | "When it misses, it says so." on the real failing article (34% off) | whole page, then in |
| 75–84 | 69 s and $0.24 from the saved run, one plain sentence, typical range | chip row removed |
| 84–92 | the curve folds into the mark, "Thaw", line, track | dot separator removed |

Removed on purpose: decorative motes, slow pushes and drifts, crop-camera creep inside holds, field light that wandered, all `·` separators, tilted pills, the replay tag dot. Not done: a global time cut of the problem passage (music is on absolute times).

## v3 (2 Dec, one revision round from the lead's frame review)

Changed in `src/film.js`: (1) landing: the pressed Build button overlay now carries the label "Build article" until it fills the frame; (2) READ: whole page only 30.0 to 30.9 s, then in on the log alone (BC1 = 500 px wide crop, about 38 px text, no empty right panel); (3) WRITE: whole page 51.4 to 52.1 s, then in on the "Write the article" result (about 37 px text); (4) end mark: print-line assembly no longer smears lines sideways (that made the doubled "TThaw"); lines fade in and thicken, one word only; (5) holds: 72.0 to 73.3 s the error figure counts up to 34% beside the failing page ("off the print", sound: counter then stamp_fail); 80.5 s the 69 s and $0.24 pop and a line "Numbers from the run record saved with the article." lands (stamp); (6) busiest-frame check on the contact sheet found no new text over objects or unfitted plates.
Verified: stills before and after the render (review/v3b), frames pulled from the final mp4 at 29.8, 31.5, 53.6, 72.6, 86.0, 86.2 s, contact sheet review/v3_sheet.jpg. Not listened to. v2 kept at review/thaw-demo-v2.mp4. Result 92.0 s, 44.7 MB, one full render.
Not fixed: the replay page stays small in its window during whole-page beats by design.

## v4 (2 Dec, last time-boxed revision from the user's notes)

- **Pacing (notes 3, 6):** `film.js` now has a time warp (`WARP`, `w2s`/`s2w`). The scenes keep their source times. The hook plays at quarter to half speed at its reading holds: after "A paper's figure is frozen in print." (+1.3 s), the refreeze (+0.95 s), "and checks it against the print." with the match plate (+2.15 s), and "Now move it where the paper never went." (+1.6 s). Everything after it is shifted by +6.0 s, exactly 3 bars, so the music grid still lines up. `ev()` warps event times and durations. Film is 98.0 s.
- **Opening (note 4):** the real printed Figure 2 (`data/runs/sir-epidemic-2026/f2.png`, the arXiv crop) sits on the "arXiv 2609.21904, page 20" sheet, then lifts toward the camera (growing shadow, scale, blur) and dissolves into the redrawn plot whose points the live curve then threads. A page-lift sound plays at the lift.
- **Sound (notes 1, 2):** new material sounds in `sound.py`: `pen` (nib tick), `ink` (warm low bloom, no bell partials) and `page` (sheet lift flutter). `chime_ok` is now pen + ink bloom; the logo hit is thump + pen + long ink bloom; the end bells are removed. Word pops are pen ticks, refreeze ticks are pen + soft drops, and whooshes carry page flutter. Music: `SH` shifts the sections. In drop/reader/cost the bass walks on eighths (root, 5th, octave, 7th) and a 16th pencil-grain shaker plays; check gets an off-beat shaker and a busier kick. Problem and hook stay sparse.
- **Not done:** a true perspective (2.5D) tilt of sheet and browser window, match-cut transitions between later scenes, and tightening footage holds after 28 s (e.g. the empty teal beat near 36 s, the cost hold 84 to 90 s). Not listened to.
- Verified: stills of 0 to 16 s before the render (review/v4), contact sheet of the final mp4 every 2 s to 20 s and every 4 s after (review/v4_sheet.jpg). 98.0 s, 47.6 MB, one full render (18:41 to 18:47).

## v5 (2 Dec, last short round)

- **Holds:** `WARP` gains four knots: the button-fill/teal beat (src 29.6 to 31.0) plays in 0.8 s instead of 1.4 s, and the saved 0.6 s goes to the READ caption hold (src 31.7 to 33.5), which was under its reading time. Total length and the offset after 33.5 s stay as in v4 (+6.0 s), so the music grid is unchanged. The cost hold (output 84 to 90 s) was left: its three lines need that time by the 0.3 s/word rule and the scene already leaves at src 82.
- **2.5D:** `winCrop` takes `tilt`; `winTilt()` gives each browser window (landing, build, write, reader, failure) a turn in depth while it arrives and while it leaves. The window is drawn once to an offscreen canvas and blitted in 64 vertical strips, each scaled by its perspective depth (focal 1500 px), with a blurred shadow that grows with the lift. Settled windows take the old flat path. The landing cursor appears only after the window settles.
- **Not done:** the match-cut transition (CHECK curve into the article curve) and other hold trims; DIGITIZE and BUILD captions still hold a little under their reading time.
- Verified: stills at every changed moment (review/v5b.jpg) before one full render.
- Rendered once (18:52 to 18:59): 98.0 s, 47.6 MB; contact sheet every 4 s of the final mp4 in review/v5_sheet.jpg (tilted window caught arriving at 36 s, settled windows flat). Not listened to.
