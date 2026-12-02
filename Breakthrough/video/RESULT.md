# Film status

`video/coalmine-demo.mp4`: 1:52, 1920×1080, 30 fps, H.264 + AAC, under 50 MB. Re-render: `video\render.cmd` from `Breakthrough/`.

## What is checked, in the vibevideo terms
- **Built and ran:** the picture code `src/film.js` and `src/render.mjs`, the screen capture `src/capture.mjs` (now also records where each part of the page is) and the sound `src/audio.py`. The sound is built from the film's own event list.
- **Seen in frames:** about 60 stills and the audit contact sheets (`review/sheet_*.jpg`), reviewed by MAIN. Fixes made after looking: text overlaps, plates that did not match their text, a black gap at 38.6–40.6 s, compare numbers taken from single runs, and the wordmark overlapped by the tagline.
- **Measured:** `motion_audit.py` (`review/audit.json`). Loudness is −15 LUFS with a true peak near −2 dBTP.
- **Not seen in motion by a person, and not listened to.** The audit measures change and loudness; it does not judge taste. The places to check by ear first are the drop at 10 s, the key change at the fix and the logo hit at 104 s.

## Numbers on screen
- Compare cores: holes found in any of 3 runs (published list 0 of 7, one prompt 3 of 7, swarm 5 of 7) and the mean cost per agent run. These come from `eval` in `data/compare/latest.json`, and the README and the Compare screen use the same figures.
- Breach values ($489, SUP-4471, CNRY-RMA-58KQ2, sam.patel.backup@gmail.com) come from the recorded run `brightcart-support-swarm`.
