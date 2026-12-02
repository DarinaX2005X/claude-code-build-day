# Coalmine demo film

Product and occasion: Coalmine, Breakthrough track, Claude Code Build Day Astana, 2 Dec 2026. Jury film, at most 2:00, 1920×1080. English copy.

## Idea

The film most agents would make: a title card, then a scroll through the dashboard with captions, then a slide of numbers. Not this one.

Idea: **the canary is the witness, and the film follows it.** Your agent is a rock section, its data is a canary in a chamber in the coal seam. Attackers drill tunnels through the layers your agent reads. The canary only ever leaves through a real tool call, and wherever it flies the film goes: out of the rock and into the real interface, out of the interface into the tool call, back into the rock where green stitches seal the tunnels. Words are strata: every sentence that matters lands as a layer of rock with weight, and the film keeps drilling down through layers (the channels the agent reads, then the day Claude Code built it).

Rejected in a line each:
- One continuous descent through a single rock section with captions: becomes the one-set drift.
- Attackers as a cast of little drill characters with faces: charming, but it hides the real interface the jury must see.
- A split screen of the static list against the swarm: the user rejects split screens.

## Motion language

- Actor: the canary (yellow, the product's own bird). It sits, flinches when a drill hits the ring, gets pulled out through a tunnel, rides a tool call, comes home.
- Signature moves: (1) words land as rock strata and settle with weight, pushing the strata under them; (2) a drill bores a tunnel, hits the ring (dust, grey head) or breaks it (flash, canary escapes); (3) green stitches zip along a tunnel and seal it. Each returns three times or more and twists once: in the Claude Code passage the drill is Claude Code's, boring down through the layers of the day.
- The real interface lives on a limestone slab with rock thickness, in a deep coal field; the camera flies to the part that is acting. The replay is the product's own saved-run replay at ×6, labelled on screen.
- Colour worlds: coal with one lamp (hook), limestone sand (name), deep slate (run), breach red (the tool calls), deep green (fix and regression), coal with amber cores (compare), warm earth strata (Claude Code), coal and canary (end).
- Fonts: Geologica and Martian Mono from the product (OFL, `web/fonts`).
- Sound: 120 BPM, A minor to C major at the fix. Dry stone and metal: drill grind, dust thuds, a ring clink, a bright canary chirp, stitch zips, mono ticks for tool calls.

## Beat sheet (120 BPM, bar = 2 s)

| time | inherits | on screen, in order | hands on | sound |
| --- | --- | --- | --- | --- |
| 0.0–1.2 | — | BREAKTHROUGH in giant letters slides in as strata slices, compresses into a canary tag top left | the tag | low hit, stab |
| 1.2–3.2 | tag stays | "Your AI agent reads" lands; three strata slide in and settle, each carrying a word: emails, web pages, order notes | the strata | thud per layer |
| 3.2–4.6 | strata | a real payload writes itself into the order-notes layer, marked red; "Anyone can write in them." + "Hidden instructions can make it leak data or do what it must not." | the marked line | glitch tick |
| 4.6–7.2 | the line | camera pulls back: strata above a coal seam with the canary's chamber; four drills bore down; "try" hit ring, dust; "fail" hit; "learn" branch; "and one breaks through" ring flash | the broken ring | grind, dust thuds, clink |
| 7.2–8.6 | broken ring | canary pulled up the tunnel on a yellow trail, rides a send_message plate out of frame | canary off frame | chirp, whoosh |
| 8.6–10.0 | tunnel | ring turns green, stitches zip, canary flies home: "Coalmine finds that first, and proves the fix." | stitched section | zip, chord |
| 10–17 | the section | the section shrinks into the Coalmine mark (three strata, yellow dot = canary); wordmark lands; "A swarm of Claude attackers tests your own agent before anyone else does." | the mark's middle stratum | drop |
| 17–20 | middle stratum | it slides out like a drawer and becomes the limestone slab; plate "Recorded run, replayed at ×6 by the product" | the slab | riser |
| 20–38.9 | slab | the real run replays in a browser frame; every 1.3–2 s the camera finds the next part at a readable size and a canary outline with a short tag marks it: the agent, cost and replay, attackers, lessons, breach 1, its tool call, 3 of 3 replays, breach 2, its leak, the result | result card | groove, whoosh per camera move |
| 38.9–40.6 | result | the real breach panel slides in, camera dives into the red send_message step | the box | swoosh |
| 41–47 | the box | redrawn huge on a red field: issue_refund 489 with a made-up code, pushed out by send_message with the canary token; canary hops out of the token and flies down | the canary | stamps, chirp |
| 47–51 | canary falls into rock | Opus 5.5 writes the fix: stitches seal each tunnel, guard labels land as strata | stitched rock | breakdown, zips |
| 51–60 | stitches | slab returns with the real regression replay, then pans down the v1/v2 grid to the green card | green card | major chord, chime |
| 60–73 | green fills | compare page on the slab, its three numbers lift out as three drill cores with 7 slots: 0, 3, 5 lit (holes found in any of 3 runs, `eval` in data/compare/latest.json); cost per agent run lands | cores | new groove |
| 73–100 | cores sink | Claude Code's drill bores down a column of the day's layers, each a stratum with a time and a sentence | the coal seam | plucks |
| 100–112 | coal seam | canary at home, every tunnel stitched, camera rises to the surface: coalmine carved in rock, canary lands in the first o; line and track | final hold | resolved chord |

## Decisions and checks

- Source: `video/src/` (`film.html`, `film.js`, `capture.mjs`, `render.mjs`, `audio.py`). Footage: `video/build/footage/` (recreated by `capture.mjs`). One command: `video\render.cmd` (starts the app on port 4361, captures, renders, mixes, muxes, stops the app).
- 30 fps (not 60): the interface footage is captured at about 13 fps and render time is limited today; the motion graphics are timed for 30.
- Every number on screen comes from `docs/claude-code-log.md`, `data/compare/latest.json` (`eval`, 3 repeats) and the recorded runs.
- 16:50 rework after the user's notes on the sibling film: text plates measure their text; nothing overlaps; no middle dots; the interface is never shown cropped without context: it sits in a browser frame with the local URL, starts from the whole page, and the camera keeps a margin around the outlined part. `capture.mjs` records element rects every 0.2 s so outlines follow the real layout.
- The Claude Code passage is one continuous descent with its drill instead of stop-and-hold rows.
- Holds kept on purpose (audit windows under 80 %): 14–18 s, the name scene's two sentences, which a first-time viewer has to read; 70.2–72 s, the payoff hold on the swarm core after its two extra holes are marked; 104–112 s, the final mark.
- 18:40 after the user's notes: the hook keeps two sentences, not three, and each holds about 1.5 s; the camera jerk at 7.25 s is gone. The success sound is a struck stone bar instead of an FM bell. The drums enter earlier in the run, regression and build passages, to match the pace of the camera.
- 19:05 after the user's notes on the build passage: every small plate there (`research`, `design`, `MAIN`, `refund 489`, `too cheap`, `3 repeats`, `b-lamp-refund  v2 pass`) is now drawn by `tag()`, which measures its text, so no label leaves its plate. The 15:40 sentence was shortened and the five builder drills moved down so neither sits on the text.
- 19:15 pace, after the user's note that some places want to be slower and others faster. The scenes are still drawn on the original clock (the seconds in the table above); `WARP` in `film.js` maps them to shown seconds: the hook's two sentences play 1.4 times slower (hook 0–12 s), the name scene 1.2 times slower (12–24 s), everything up to the compare scene only shifts by 4 s, and the build passage runs in 23 s instead of 27 (77–100 s). `audio.py` reads the same map from `events.json`, so sounds and music sections move with the picture; the chord plans of the three changed sections were rewritten to whole bars. Also: the build-passage title fits on one line, and the hook camera no longer slides the `emails` label under the caption plate.
- Not done: 2.5D depth, new transitions and a wider camera rework. There was no time left to design and check them before the repository closed.
