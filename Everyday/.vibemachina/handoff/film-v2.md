# Task: finish the Tieout demo film (first full render by 18:10, final by 18:50 local)

Local time is UTC+5 (check with `date`). The repository closes at 19:30. A previous run (stopped by a usage limit after 6 minutes) planned the film and wrote four untested files. You finish it.

## Read first, in this order (all of it, do not skim)
1. `.vibemachina/handoff/CONTEXT.md`: product, real numbers, rules. Only these numbers; never invent.
2. `video/FILM.md`: the idea ("every frame is a cell"), motion language, beat sheet, status. Keep the idea unless it endangers the deadline (see Fallback).
3. The vibevideo skill, the CURRENT version: `C:\Users\user\.codex\skills\vibevideo\SKILL.md` and every file in its `references/` (story.md, motion-thinking.md, motion-floor.md, production.md, recipes.md, audio.md, assets.md, passage-example.md, reference-study.md, reference-study-nine-films.md). Open the images in `references/examples/` (including `anti/` and `frame-level/`). Use `scripts/motion_audit.py` from that folder (run it there, do not copy it).
4. The design rules the user checks: `C:\Users\user\.codex\skills\vibemachina\references\design\anti-slop.md`, `copy.md`, `motion.md` (if `.codex` lacks them, the same files are in `C:\Users\user\Desktop\claude-temp\skills-backup-2026-12-01\vibemachina\references\design\`). Also `.vibemachina/DESIGN.md` (brand, logo `web/assets/`, fonts `web/fonts/`, palette) and `.vibemachina/BRIEF.md` section «Впечатление, подача и опыт пользователя».

The user said the previous films of this team looked as if the agents never read these skills. Prove otherwise: in `video/FILM.md` add a short section "Rules applied" listing, for each rule below and the key anti-slop items, where in the film it is handled.

## The user's feedback on another team film today (do NOT repeat any of it)
- **Plates must fit their text.** Every label plate / tag / chip is sized from the measured text (measure with canvas/DOM, add equal padding). No plate longer or shorter than its text, no text cut by a plate edge.
- **Text never overlaps objects.** Titles and captions sit in clear space, never on top of a chart, the product window or another label. Check every scene in the contact sheet for overlaps; reserve layout zones per scene.
- **No separator dots** (`·`, `•`, ` - ` between facts) and no slop patterns from anti-slop.md (one highlighted word in a sentence on a coloured plate, chip rows, generic gradients, etc.).
- **No idle drift.** When a scene holds, it must not slowly slide left/right/up to fake motion; the user finds that worse than stillness. Motion must be purposeful: objects arrive, transform, hand off to the next scene (the "inherits / hands on" columns of the beat sheet). Make the transitions and the key moments stronger (the dive into column I, the flip wave, the red I34, the push through the cell), not more wobble.
- **Product footage must be readable for a stranger.** Do not crop the product to a small fragment so only "the needed part" is visible. Show the real page first in full (whole browser viewport, recognisable as a web app: page header, logo, the screen's title), long enough to read, THEN move in to the detail while keeping enough surrounding context (heading of that section, its labels). One caption at a time says what the viewer is looking at in plain words ("The report: the program matches the sheet on 10,000 inputs"). A judge who has never seen Tieout must understand each product shot.
- Effects must read clearly; nothing flickers or flashes by too fast; every caption stays on screen long enough to read twice.

## Requirements (the user's, they override defaults)
- In the FIRST 10 SECONDS: the track (Everyday), the problem (a spreadsheet holds the money; one total skips a row) and the main moment ("matches the sheet on 10,000 inputs" and "an error nobody saw, at cell I34").
- Then the REAL product, and exactly what Claude did versus what code checked, so a first-time viewer can retell: the track, the problem, Claude's contribution, what plain code proves.
- English on-screen text, plain words, no hype, no voice-over. Real numbers only (CONTEXT.md, plus the finished full comparison in `eval/baseline-results.json`: one chat prompt fully right on 39 of 52, Tieout 52 of 52).
- Output, all under `Everyday/video/` only: `tieout-demo.mp4` (90 s to 2:00, 1920x1080, H.264, AAC, under 50 MB), editable source in `video/src/`, `video/README.md` with one re-render command, `video/FILM.md` updated. Everything in code: frames rendered from renderAt(t) with Playwright, encoded with ffmpeg (h264_nvenc is available), music and effects synthesized in code (no generators, no voice).

## Product footage
- The interface redesign is being checked and fixed by the main session until about 17:25. Build the film's own passages first. Record the real product after the file `video/.redesign-ready` exists or after 17:35, whichever comes first.
- Run your own server: `PORT=5197 node server/index.js` (stop only that PID when done; never kill other node processes: other teams run servers on this machine).
- Record at 1920x1080 with Playwright (installed under `video/`): home; open the Southpoint example (`POST /api/examples/southpoint-gas-model-versions/open` with `{}` or its card); the report (proof result, proof field, the I34 issue with Claude's reasoning, the program with cell comments); the team form `/t/<id>` (type a value, the result updates); the versions screen (v1 to v2: "Total Gas Usage changed for 99.75% of cases"). If you show a live upload, label any speed-up honestly ("sped up 6x").
- Stage real footage inside the film's language (it arrives through a cell, the selection frame points at what matters), but per the feedback above the page itself stays readable and in context.

## Fallback (the deadline wins)
At 18:10 there must be a complete rendered film with sound, even if rough. If by 17:50 the hook/outro passages are not working, cut to the simple version: short hook in the brand (track, problem, I34, 10,000) as clean typographic scenes, then the readable product footage with one caption per shot, then the numbers and the logo. A finished simple film beats an unfinished ambitious one. Use 18:10 to 18:50 to fix what the contact sheet and motion audit show, then render the final.

## Rules
- Write only under `Everyday/video/` (and the "Rules applied" section in `video/FILM.md`). Never use git. Never print the API key (`.env`).
- Economy: render the hardest passage once, one full preview, then the final; check contact sheets (scaled), not every frame. Write a status line to `video/STATUS.txt` at each milestone (time, what is done, what is next) so the user can follow.
- Finish with a short report: the idea in two sentences, length, size, and what you verified (built / ran / seen in frames / seen in motion / listened to). Put the same report at the end of `video/STATUS.txt`.
