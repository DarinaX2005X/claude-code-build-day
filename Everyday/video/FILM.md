# Tieout demo film

## Idea

**Every frame is a cell.** The film lives inside one spreadsheet: the camera dives into a column, pulls back until a whole world is one cell, and pushes through a cell into the next world. The actor is the spreadsheet's own selection frame (green border, fill handle, address tag): it lands on words, grabs ranges, turns red at the error, and in the live run its tag says who acted: **Claude** (amber) or **Code** (green).

Two sentences: A total in a real Enron spreadsheet skips one row; Tieout turns that sheet into a program, proves it matches the sheet on 10,000 inputs and points at the error nobody saw, at cell I34. The film then shows the real product doing it, with every step tagged by who did it: Claude reads, names, writes and judges; plain code computes, compares, finds and counts.

Film most agents would make: a screen tour of the landing and report with captions on a pale field. Not made.
Other ideas considered (one line each, not rendered):
- The equals sign as a balance scale that tips when sheet and program differ (too abstract for the error story).
- A copy of the file passed hand to hand by email, drifting each time (problem only; no room for the proof).

## Motion language
- Signature moves: (1) zoom-through a cell into the next world / pull back until a world is one cell; (2) the selection frame acting: lands, stretches over a range, marches ants, turns red; (3) the flip wave: cells flip green from A1 diagonally (the proof field).
- Type: Instrument Sans (wdth 75–100, wght 400–700), product font, OFL; JetBrains Mono for code. Contrast by width, weight, colour and the cell plate.
- Colour worlds: deep ledger green (sheet), red ink on oxblood (the error), amber on deep brown (Claude's steps), bright green (code's proof).
- Attribution: tag plate on the actor. Amber "Claude" = model work. Green "Code" = checks and counts. Never a split screen.

## Music
120 BPM, A minor / C major colour, bar = 2 s. Hook sparse with word stabs, riser into the mark, tick cloud on the flip wave, drop to near silence on the error, groove for the live run (changes every 4 bars), breakdown on "Claude judges", build on breadth, resolved chord on the mark.

## Beat sheet (times in s)

| time | inherits | on screen / action | hands on | sound |
| --- | --- | --- | --- | --- |
| 0.0–2.4 | — | "EVERY DAY" lands huge in a sheet grid (track plate "Everyday track" top left, 0.3–10.5); camera rides the line: "a spreadsheet holds the money"; actor frame grabs "spreadsheet" | the sheet grid | stab per word, kick |
| 2.4–4.8 | sheet grid | camera dives down the sheet to column G·H·I, rows 8–34 of the real Southpoint Gas Model; actor lands on I34 =SUM(I9:I33), ants run I9→I33, I8 (3,430) stays outside. "One total skips a row. Nobody sees it." | the ants range | whoosh down, ticks along ants |
| 4.8–6.2 | ants range | 25 cells gather into the three top cells of the equals mark; bottom bar (program) draws; "tieout" lands; labels sheet / program | bottom bar | riser → impact |
| 6.2–7.8 | bottom bar | push into the bar: it is the proof field, 10,000 cells flip green in a wave; counter rolls to 10,000: "proves the program matches the sheet on 10,000 inputs" | green field | tick cloud, chime |
| 7.8–11.2 | green field | pull back: the field shrinks into one cell, I34; actor turns red-ink on I34, I8 marked "left out": "and finds an error nobody saw, at cell I34" | cell I34 | drop to silence, low red stab |
| 11.2– | cell I34 | push through I34: the cell becomes the window of the real product (recorded today) | the window | whoosh, groove starts |
| live | window | real run, each step tagged Claude / Code (see live.js) | | groove, changes per step |
| recap | | the equals mark: top bar = what Claude did, bottom bar = what code checked; breadth numbers from eval | mark | build |
| end | mark | Tieout, slogan, Everyday track | | resolved chord |

## Decisions
- Real numbers only (CONTEXT.md). Footage recorded from the real product at 1920×1080 with Playwright; any shortened wait is labelled with its speed-up.
