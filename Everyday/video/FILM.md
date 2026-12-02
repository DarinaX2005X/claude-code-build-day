# Tieout demo film

## Idea

**Every frame is a cell.** The film lives inside one spreadsheet: the camera dives into a column, pulls back until a whole world is one cell, and pushes through a cell into the next world. The actor is the spreadsheet's own selection frame (green border, fill handle): it grabs words, lands on cells, turns red at the error, and in the product passage it points at what each caption talks about, amber when Claude did the step, green when plain code did.

Two sentences: A total in a real Enron spreadsheet skips one row; Tieout turns that sheet into a program, proves it matches the sheet on 10,000 inputs and points at the error nobody saw, at cell I34. The film then shows the real product doing it, each step labelled by who did it: Claude reads, names, writes and judges; plain code computes, compares, finds and counts.

Film most agents would make: a screen tour of the landing and report with captions on a pale field. Not made.
Other ideas considered (one line each, not rendered):
- The equals sign as a balance scale that tips when sheet and program differ (too abstract for the error story).
- A copy of the file passed hand to hand by email, drifting each time (problem only; no room for the proof).

## Motion language

- Signature moves, each used at least three times: (1) a cell becomes a world and a world shrinks back into a cell (I34 opens into the product window; the clicked example row opens into the report; the program frame collapses to one cell that opens into the form; the result panel opens into the versions page; the versions window shrinks into the mark's bar); (2) the selection frame acting: grabs "spreadsheet", rides column I, lands on I34, turns red, then points at each element the product captions name; (3) the flip wave: 10,000 proof cells in the hook, the bar's check in the recap, 52 workbooks flipping red and then green in the breadth passage.
- Type: Instrument Sans (product font, OFL), widths 75–100, weights 450–700; JetBrains Mono only for formulas. Lines rise from behind their baseline and leave upward; never a fade as the main move.
- Colour worlds: deep ledger green (the sheet and the product), red ink (the error), amber (Claude's steps), bright green (code's proof).
- Layout zones, fixed per passage so text never sits on an object: hook text in the empty columns A–F on the left, sheet and field on the right; product window 1600×834 at the top, one caption in the band under it (y 950–1050); recap mark left, text right; breadth text left, 52 cells right; end centred.

## Beat sheet (as built; times in s)

| time | inherits | on screen / action | hands on | sound |
| --- | --- | --- | --- | --- |
| 0.0–3.0 | — | sheet grid with headers; "Every day, / a spreadsheet / holds the money" rise word by word; plate "Everyday track" top left (0.3–12.6); the selection frame starts as one cell and stretches over "spreadsheet" | the sheet | stab per word, click on the grab |
| 3.0–6.0 | sheet | camera dives to column I of the real Southpoint Gas Model (v1 values), rides from I8 down to I34 while marching ants run I9→I33; frame lands on I34, formula =SUM(I9:I33); pull back to the whole column. "One total skips a row / Nobody checks it" | the ants range | whoosh down, ticks along the ants, land |
| 6.0–7.4 | ants range | the 25 cells of the range fly into the three top cells of the Tieout mark; the bar (program) draws. "Tieout turns the sheet into a program" | the bar | swarm, swipe |
| 7.4–9.6 | bar | push into the bar: it becomes the proof field, 10,000 cells flip green from the top-left corner; counter rolls to 10,000. "It proves the program matches the sheet on 10,000 inputs" | the field | riser, impact, tick cloud, chime |
| 9.6–12.6 | field | the field shrinks into cell I34; the sheet returns; I34 turns red ink, I8 marked "I8 is left out"; camera pushes in on I34: "=SUM(I9:I33)", "leaves out I8 = 3,430". "and finds the error nobody saw, at cell I34" | cell I34 | drone, error stab, whoosh in |
| 12.6–13.6 | I34 | push through I34: the cell opens into the browser window of the real product | the window | riser, impact, groove starts |
| 13.6–22.4 | window | home page shown whole; frame on the headline, then on "Or open a real example"; the page travels to the examples; frame lands on the Southpoint row, which opens into the report | report page | groove A, click |
| 22.4–30.4 | report | report shown whole ("The report: the program matches the sheet on 10,000 inputs"), then a move in that keeps the title: Code ran sheet and program on the same 10,000 inputs | issue section | tag pops |
| 30.4–42.4 | report | scroll to "Errors found in the sheet"; closer on the issue card: Code flagged I34; Claude judged it an error and wrote why (amber frame on its text); Code measured the fix, 99.7% of inputs | program | half-time groove under Claude's step |
| 42.4–49.0 | report | scroll to "The program": Claude wrote it, comments point back to cells; the amber frame collapses to one cell | one cell | swipe |
| 49.0–58.0 | cell | the cell opens into the team form, shown whole, then closer: 520 typed for hour 6 (recorded keystrokes, real timing), the total updates and is saved | result panel | key clicks, small chime |
| 58.0–66.0 | result panel | the panel opens into the versions page: version 2 proved again; Code: Total Gas Usage changed for 99.75% of cases | window | |
| 66.0–76.0 | window | the window shrinks into the mark's bar; three amber cells drop in: Claude reads, names, writes, judges; the bar checks itself: Code runs 10,000 inputs, compares, finds, counts | the bar | breakdown: pad and plucks |
| 76.0–87.0 | bar | the bar breaks into 52 cells, one per real Enron workbook; one chat prompt: 13 flip red, "39 of 52 fully right"; Tieout with proof and repair: all flip green, "52 of 52" | 52 cells | build, tick clouds |
| 87.0–96.0 | 52 cells | the cells gather into the mark; the wordmark settles; slogan; "Everyday track"; the selection frame lands once on the mark and the frame holds | — | resolved chord on the logo hit, tail |

## Rules applied (where each one is handled)

The user's feedback on another team's film:
- **Plates fit their text.** Every plate (track, Claude, Code, formulas, "I8 is left out") is drawn by `plate()` in `src/film.js`: width and height come from `measureText` ink bounds of the real font, plus the same padding on all four sides.
- **Text never overlaps objects.** Fixed zones per passage (see Motion language). Hook captions live in the sheet's empty columns A–F, the I34 formula plates sit under the cell in the empty row 35, product captions sit in their own band under the window, never on the page. The opening words leave the frame before the next caption arrives. Checked on contact sheets of every passage.
- **No separator dots, no slop patterns.** No `·` or dashes between facts in any copy; no chip rows; no gradient text; no single highlighted word on a coloured plate inside a sentence (the only plates are the speaker tags and cell labels); no "row of big numbers" (the 39/52 and 52/52 are one comparison told by 52 cells changing colour).
- **No idle drift.** The camera never slides during a hold. Every camera move has a cause: the dive follows the ants, the push-in follows the error, page travel follows a click or a caption naming the next section. Holds are still; motion during a hold is the frame moving to the next thing the caption names.
- **Product footage readable for a stranger.** Each page is first shown whole inside a browser window with its URL, logo, header and title (home 4 s, report 3.6 s, form 3.4 s, versions 3.6 s), then the camera moves in only as far as keeps the section heading in view. One caption at a time says in plain words what the viewer is looking at.
- **Nothing flickers.** Every caption stays 3.4–5.1 s (read twice at about 4 words per second); no strobe; joins are mask reveals that take 0.8–1.0 s.

The vibevideo skill:
- An idea, not a feature tour: every frame is a cell (above); the hook ends on a cell that becomes the product window.
- Something with a personality acts: the selection frame grabs, rides, lands, presses (squash), turns red, changes colour by who acted.
- A scene grows into the next: every row of the beat sheet names what it inherits; no frame is cleared to an empty field.
- Type is a performer in the hook (124–236 px, contrast of width, weight and colour inside a phrase); in the product passage type is a caption on purpose, because the user asked for readable footage.
- Colour worlds with light: radial light in the green field, red ink world for the error, amber for Claude.
- Fades: none as a main move; lines rise from behind the baseline, plates rise in their own box, pages arrive through a growing cell.
- Sound: music in sections (sparse hook, pulse, proof chord, near silence on the error, groove for the product, half-time under Claude's judgement, breakdown for the recap, build for the breadth, resolved chord and tail on the logo); 20 kinds of effects tied to picture events with stable IDs, every repeat varied by a seeded pitch and level.
- Truth: no invented numbers; a typed value is played at its recorded timing; numbers come from CONTEXT.md, `eval/baseline-results.json` and the saved run.

The anti-slop file: no exclamation marks, no hype words, no final full stops in headings, no eyebrows, no AI violet, no neon glow on dark, no decorative grid (the grid is the spreadsheet itself), no invented people or logos.

## Decisions

- Real numbers only (CONTEXT.md, eval/baseline-results.json). The v1 sheet values in the hook come from `runs/saved/southpoint-gas-model-versions/run.json` (rows 8–24: 490 MW × 7, rows 25–31: 505 × 7; I34 = 79,625; with I8 = 83,055).
- Product shots are real screenshots recorded at 1920×1080 in the dark theme (17:03, after the redesign was marked ready); the form keystrokes are three recorded states 0.45 s apart, played at that timing (no speed-up).
- Intended holds (the motion audit flags them below 80 % change): the product passage holds still while a caption is read, at the user's request (no idle drift, footage readable); the recap and breadth results hold for reading; the final mark holds.

## Version 3 (18:40, after the user watched version 2)

- Pacing: the picture is authored on film time and played through a time remap (`WARP_SEG` in `src/film.js`). The hook's dense middle (the column collapsing into the mark, the bar becoming the proof field, the counter) runs 1.4x slower so a first-time viewer can read it; still reading holds in the product passage run at 0.92, the recap and breadth result holds at 0.65 to 0.75; the recorded form typing keeps slope 1 (real speed). Length 91.1 s. The 10,000 counter lands at 10.5 s, the red I34 at 11.4 s (I34 and its formula are already on screen at 5 s).
- Opening copy says why it matters to the viewer: "Your prices live in a spreadsheet nobody checks it", then "One total skips a row" over the real Enron column, labelled as a real Enron workbook.
- Sound: a ledger office instead of stock UI sounds. Words land on adding-machine keys, the proof results print as a ratchet and a printed total (no success chime), the error and the logo are a red-ink stamp, the proof field flips like index cards, camera moves are paper slides. Music at 126 BPM with a sixteenth-note sequence and a sliding bass that follow the picture's section marks: muted pulse under the opening words, full drive under the proof, drop to a drone and heartbeat on the error, groove for the product with a half-time stretch under Claude's judgement, breakdown for the recap, build for the breadth, resolved chord on the mark.
- 2.5D: while the camera travels down a product page (home to the examples, report to the errors, errors to the program), the page leans back in perspective in proportion to the travel speed and is flat again when the camera stops to read (`drawPage` in `src/film.js`, drawn in 72 strips).
