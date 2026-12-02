# Tieout demo film

`tieout-demo.mp4`: 96 s, 1920×1080, 60 fps, H.264 + AAC 48 kHz. Everything is made in code: the picture is drawn on one canvas by a pure `renderAt(t)` (`src/film.js`), captured frame by frame with Playwright and encoded with ffmpeg; music and effects are synthesized in Python from the picture's event map (`src/audio.py`). The product shots are real screenshots of Tieout, recorded at 1920×1080 by `src/record.mjs` from a local server.

## Re-render (one command, from `Everyday/video/`)

```sh
node src/render.mjs --fps 60 --workers 5 --out out/picture.mp4 && python src/audio.py && ffmpeg -y -i out/picture.mp4 -i out/mix.wav -c:v copy -c:a aac -b:a 192k -ar 48000 -af loudnorm=I=-15:TP=-1.5:LRA=11 -movflags +faststart tieout-demo.mp4
```

Needs Node with `npm install` in this folder (Playwright 1.65), Python 3 with numpy and scipy, ffmpeg with `h264_nvenc` (swap for `libx264 -crf 18` in `src/render.mjs` on a machine without an NVIDIA GPU).

To record the product footage again (only if the interface changed): start the app with `PORT=5197 node server/index.js` from `Everyday/`, then `node src/record.mjs`. It rewrites `footage/*.png` and `src/footage-manifest.js` (page rectangles of the elements the film points at).

## Preview

- One frame: `node src/render.mjs --stills 4.6,11.8,30 --out review/stills` writes JPEGs.
- Fast whole film: `--fps 30 --out out/preview.mp4`.

## Where things live

| File | What |
| --- | --- |
| `FILM.md` | idea, motion language, beat sheet, rules applied |
| `src/film.js` | every passage: hook (sheet world), live (product shots, captions, the selection frame), recap, breadth, end; the event map for sound |
| `src/content.js` | per-workbook result of the one-prompt baseline from `eval/baseline-results.json` |
| `src/components.js`, `src/engine.js` | sheet grid, proof field, mark geometry, easing helpers |
| `src/record.mjs` | records the real product |
| `src/render.mjs` | frames → ffmpeg, writes `out/events.json` |
| `src/audio.py` | music and effects → `out/mix.wav` |

Fonts: Instrument Sans and JetBrains Mono from `web/fonts/` (SIL OFL 1.1). The film uses real numbers only (see `.vibemachina/handoff/CONTEXT.md`, `eval/baseline-results.json` and `runs/saved/southpoint-gas-model-versions/run.json`).
