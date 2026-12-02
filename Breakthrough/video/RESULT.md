# Film status (interim: the session hit its usage limit)

No MP4 has been rendered yet. `video/coalmine-demo.mp4` does not exist.

## Built (written, never run)
- `video/src/film.html` + `video/src/film.js`: the whole 112 s film as one canvas with a pure `renderAt(t)`. It covers all beats in FILM.md:
  - hook 0–10
  - name/mark 10–20
  - run replay on a limestone slab 20–38
  - breach redraw 38–47 (real values: issue_refund 489 / SUP-4471, send_message to sam.patel.backup@gmail.com with CNRY-RMA-58KQ2)
  - Opus fix 47–51 (real guards)
  - regression 51–60
  - compare cores 60–73 (1 / 1 / 4 of 7; $0.13 / $0.11 / $1.24, summed from `data/compare/latest.json`)
  - Claude Code day 73–100
  - end 100–112

  It also exports `window.EVENTS()` for sound.
- `video/src/render.mjs`: a static server on a random port (closed on exit), 4 Playwright workers, h264_nvenc chunks, concat, then mux of `video/build/mix.wav`. It also renders stills with `--stills 1,5,9`.
- `video/src/audio.py`: delegated to a subagent and possibly still in progress. Check whether it exists.

## Not done
- Footage still has to be recaptured after the redesign: `video/src/capture.mjs`, with the app on port 4361. capture.mjs does not record element rects yet. film.js reads `INDEX[seg].rects` (names: header, fallback, b1, b2, attackers; breach: panel, leak; regression: header, grid; compare: table) and falls back to guessed rects. Without them the camera framing on the slab will be off.
- capture.mjs records no `compare` segment. film.js asks for `slab('compare', 0)`, so that segment needs at least one frame, or should use compare_full.jpg.
- No render, no audit, no frames seen, nothing listened to. film.js has never been executed and may contain bugs.
- `video/render.cmd` has not been written. FILM.md has not been updated with the copy changes made in film.js.

## Next steps
1. `node video/src/render.mjs --stills 0.5,2,3.5,5,7,8.2,9.5,12,16,19` and fix errors.
2. Add rect capture plus a compare frame, recapture, then do the full render and the audit.
