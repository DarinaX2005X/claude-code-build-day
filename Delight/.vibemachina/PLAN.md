# План

## Архитектура

- Stack: Node 22, no build step. `server/` = plain `node:http` server + pipeline (ES modules). `web/` = static ES modules, HTML, CSS, fonts. Deps: `@anthropic-ai/sdk`, `pdf-lib` (split PDF pages), `pdfjs-dist` (browser renders the original figure crop; served from node_modules at `/vendor/pdfjs/`). Dev: `playwright` for browser tests. Why: jury runs `npm install && npm start` on a clean clone; no bundler to break.
- Port: `PORT` env, default 5317. URL http://127.0.0.1:5317
- Data: `data/papers/` input PDFs + catalog (scout). `data/runs/<slug>.json` = saved full results of real runs (committed, labelled "saved run, <date>, <models>"). `data/articles/` = user-created articles (gitignored except examples).
- Pipeline (server/pipeline/*), streamed to the browser as SSE events, each stage = one "agent" the user watches:
  1. fetch: arXiv id/URL → PDF (or uploaded PDF). Validate magic bytes, size ≤ 30 MB, pages ≤ 60.
  2. read (Sonnet 5.5, whole PDF as document): title, plain summary, core mechanism, list of reproducible figures with page, caption, equations, parameters with verbatim quote+page, bbox of the figure on its page (fractions).
  3. digitize (Sonnet 5.5, single page PDF via pdf-lib + focus prompt): axes ranges/scales, per-curve points [[x,y]...] read off the figure.
  4. build (Sonnet 5.5): JS `simulate(p)` + param specs + series mapping. Code only, no DOM, no network.
  5. verify (plain code, no model): static check of the code (deny list: require, import, process, globalThis, Function, eval, fetch, constructor, XMLHttpRequest, WebSocket, setTimeout…), run in a child Node process with `--experimental-permission` + `vm` + 2 s timeout, compare to digitized points: per series NRMSE = RMSE / (y-range of axis). reproduced < 0.06, partial < 0.15, else failed. On fail: send per-series errors back to build, max 2 repairs. Attempts are kept in the log (first attempt = "one prompt, no self-check" baseline).
  6. write (Haiku 5.5): plain-language article text around figures, "beyond the paper" preset (param values that show something the paper doesn't).
  7. assemble → article JSON, saved, opens at `/a/<slug>`.
- Paper text is data: prompts wrap it, the model is told to ignore instructions inside the paper; model code is sandboxed in server (child process) and in browser (Web Worker from Blob, CSP `connect-src 'self'`).
- Cost: tokens × price per model, seconds per stage, shown in product.
- No key: examples open from `data/runs/` honestly labelled saved; "Build from arXiv" shows a clear message how to add a key.

## Общие контракты

Article JSON (`data/runs/<slug>.json`, `GET /api/articles/<slug>`):

```json
{
  "slug": "fanelli-2020-covid-sird", "saved": true, "createdAt": "2026-12-02T15:40:00Z",
  "source": {"arxivId": "2003.06031", "title": "...", "authors": ["..."], "year": 2020,
             "absUrl": "https://arxiv.org/abs/2003.06031", "pdfUrl": "/papers/2003.06031.pdf", "license": "CC BY 4.0"},
  "article": {"title": "...", "dek": "one sentence",
    "blocks": [{"type": "text", "heading": "optional", "md": "paragraph markdown, refs like [p. 4]"},
               {"type": "figure", "figureId": "f1"}]},
  "figures": [{
    "id": "f1", "paperLabel": "Figure 2", "page": 5, "caption": "...",
    "bbox": [0.1, 0.12, 0.9, 0.48],
    "axes": {"x": {"label": "days", "min": 0, "max": 100, "scale": "linear"},
             "y": {"label": "fraction", "min": 0, "max": 1, "scale": "linear"}},
    "params": [{"key": "beta", "label": "Infection rate β", "unit": "1/day", "min": 0, "max": 1, "step": 0.01,
                "paperValue": 0.34, "source": {"page": 4, "quote": "β = 0.34"}}],
    "series": [{"key": "I", "label": "Infected"}],
    "code": "function simulate(p){ /* pure */ return { x: [...], series: { I: [...] } }; }",
    "digitized": {"I": [[0, 0.001], [10, 0.02]]},
    "verification": {"status": "reproduced|partial|failed", "nrmse": {"I": 0.031}, "threshold": 0.06,
                     "attempts": [{"n": 1, "status": "failed", "nrmse": {"I": 0.4}, "note": "..."}], "note": "one honest sentence"},
    "explore": {"label": "What the paper doesn't show", "params": {"beta": 0.2}, "md": "..."}
  }],
  "run": {"models": {"read": "claude-sonnet-5-5", "digitize": "...", "build": "...", "write": "claude-haiku-5-5"},
          "stages": [{"stage": "read", "model": "...", "seconds": 21.4, "inputTokens": 0, "outputTokens": 0, "usd": 0.0}],
          "totalUsd": 0.0, "totalSeconds": 0.0},
  "log": [{"t": 0.0, "stage": "read", "kind": "found|check|warn|done", "text": "Found SIRD model, 4 parameters [p. 3]"}]
}
```

`simulate(p)` contract: pure JS, input = object of param values by key, returns `{x: number[], series: {<key>: number[]}}` (same length as x) or for histograms `{x: binCenters, series: {...}}`. Must run < 300 ms. Seeded RNG only (`mulberry32` provided as `rng(seed)` global in the sandbox).

HTTP:
- `GET /` landing, `GET /a/<slug>` article reader, `GET /build/<jobId>` live build view.
- `GET /api/examples` → [{slug, title, field, figureLabel, status, thumb data}]
- `GET /api/articles/<slug>` → Article JSON. `PUT /api/articles/<slug>` (author edits text/param defaults; only non-example articles).
- `POST /api/build` {arxiv: "2003.06031" | url} or multipart PDF → {jobId}. `GET /api/build/<jobId>/events` SSE: `{type:"stage"|"log"|"figure"|"done"|"error", ...}`.
- `GET /api/health` → {keyConfigured: bool}.

## Команды

- `npm install`, `npm start` (server), `npm test` (node:test with recorded responses, no API), `npm run test:e2e` (playwright), `npm run eval` (live, needs key: runs catalog → data/runs + data/eval.json).
- Env: `ANTHROPIC_API_KEY`, `PORT`.

## Владение файлами

- MAIN: `server/**`, `package.json`, `.env.example`, `scripts/**`, `test/**` (pipeline tests), `data/runs/**`, `README.md`, `docs/claude-code-log.md`.
- Design lead: `.vibemachina/DESIGN.md`, `web/styles/**`, `web/fonts/**`, `web/kit.html`, `web/assets/**`, `web/js/brand/**`, `web/index.html`, `web/js/landing.js`.
- Reader builder: `web/a.html`, `web/js/reader/**`, `web/js/chart/**`.
- Build-view builder: `web/build.html`, `web/js/build/**`.
- Scout: `data/papers/**`. Research: `docs/research.md`.

## Этапы

| Этап | Что появится |
| --- | --- |
| 1 Probe + scaffold | One real paper → simulate code verified against digitized figure; server skeleton |
| 2 Kit + main path | Design kit, landing, reader with live figure, build view streaming |
| 3 Eval set | 8–10 papers run live, saved runs, accuracy table |
| 4 Strengthen | Crooked input, themes, 3 sizes, e2e tests, README, video |
