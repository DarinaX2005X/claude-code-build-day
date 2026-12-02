# Design

<!-- Agents read this. Values only. Tokens live in web/styles/tokens.css, primitives in web/styles/base.css, live kit at /kit.html. Never type a raw colour, size or radius in a screen. -->

## Brand

- Name: **Thaw** (working). Line: «Papers whose figures you can move». One sentence: Thaw reads an arXiv paper, rebuilds its key figure as a working simulation, checks it against the printed figure and gives you an article with sliders to send to colleagues and students.
- World: science print + living ink. Things are made of warm print paper and ink, lit flat like a page under a reading lamp, and move like ink that thaws: a printed line becomes a live line, bends, and settles back onto the printed marks.
- Mark: a curve that starts as frozen dots (printed markers) and ends as a solid live stroke. `markSVG()` in `web/js/brand/marks.js`. Monochrome: all strokes `currentColor`.
- Signature thing: **the thaw field**. A printed figure (paper-ink curves + open-circle markers read off the paper) that thaws where the pointer touches it: curves near the pointer turn to live ink and bend away, then refreeze over 1.4 s and settle exactly back through the printed markers. It is the product in one gesture: a frozen figure becomes live, departs from the paper, and still matches it. Hero: the far plane is a calm print field of engraved lines that undulate slowly all the time (a pure function of time), with a few printed open-circle markers on them; the pointer leans the lines away and thaws them to live ink, they refreeze over 1.4 s (`flow-field.js`). The headline is one printed object, never a word on a plate: the whole line is engraved (ink with paper slits plus a fine halftone stipple), and a live-ink layer of the same text shows under the pointer, or a slow wandering light when nobody points (`ink-title.js`). Footer finale: the same mechanism as the word «Thaw» engraved in horizontal print lines that thaw and refreeze. Cards: each cover is its own tiny printed figure (from `preview` data) that turns to live ink on hover. Module: `web/js/brand/thaw-field.js`, `web/js/brand/thaw-word.js`, `web/js/brand/cover.js`.

## System

### Fonts (OFL, shipped in `web/fonts/**` with OFL.txt)

| Role | Face | Use |
| --- | --- | --- |
| Display, UI, numbers | Schibsted Grotesk 400–900 (var) | headings, buttons, labels, figure axes, pills. `tabular-nums` for every compared number |
| Prose, captions, Greek | Source Serif 4 opsz 200–900 (var), roman + italic | article body, dek, figure captions; also catches every Greek letter in sans text (β σ μ) |
| Code | system mono (`--font-mono`) | verification code blocks only |

Serif never sets headings. No mono for numbers or labels.

### Text roles

| Role | Token | Size | Weight | Leading |
| --- | --- | --- | --- | --- |
| Display | `.t-display` | 44→100 px fluid | 720, −0.035em | 0.96 |
| H1 / article title | `h1` | 34→56 | 720, −0.02em | 1.04 |
| H2 / section | `h2` | 24→34 | 720 | 1.12 |
| H3 / card title | `h3` | 20 | 560 | 1.25 |
| Lead / dek | `.t-lead`, `.dek` | 19→23 | 400 | 1.42 |
| Prose (serif) | `.prose` | 18→20 | 400 | 1.62, measure 66ch |
| UI | body | 16 | 400 / 560 | 1.4 |
| Small (captions, help, pills) | `.t-small` | 14 | 400 / 560 | 1.4 |
| Micro (axis ticks, slider tick) | `--t-micro` | 12 | 400 | 1.3 |

### Colour (semantic token → light / dark)

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--paper` | #f6f2ea | #11161d | canvas |
| `--sheet` | #fdfbf6 | #182029 | cards, figure frames, inputs, menus |
| `--inset` | #ece6da | #0c1016 | wells, slider track, code, refs |
| `--ink` | #18202c | #ece5d6 | primary text (14.7 / 14.5 :1) |
| `--ink-2` | #454e5c | #bdb6a8 | secondary text (7.5 / 9.0) |
| `--ink-3` | #5f6774 | #938d82 | captions, axis labels (5.1 / 5.5) |
| `--rule` / `--rule-strong` | #d9d1c2 / #bfb5a3 | #2a333f / #3c4755 | hairlines, axes / control borders |
| `--grid` | #e6dfd1 | #1f2731 | plot gridlines |
| `--paper-ink` | #2a2f38 | #d3cbbb | curves and markers as printed in the paper |
| `--live` | #0b6e80 | #5ccad8 | living ink: simulated curves, main action, focus, selection (5.3 / 9.4) |
| `--live-wash` | #d7ebeb | #12333a | field under live things, link hover plate |
| `--ok` / `--ok-wash` | #2e6b34 / #dceadb | #7cc488 / #183323 | reproduced as text in the reader/build pages; the landing stamp uses `--live` |
| `--part` / `--part-wash` | #8a5600 / #f3e3c4 | #e0a54a / #3a2c12 | partial |
| `--fail` / `--fail-wash` | #a8321f / #f4dcd5 | #f08a74 / #3d1f1a | failed |
| `--s1…--s5` | #0b6e80 #b4501c #5d6a1c #9b3670 #3c4ea8 | #5ccad8 #f0915a #b5c463 #e58bbf #93a2f0 | live series, in order. All ≥4.5:1 on paper |

Figure rules: original figure = scan on its own white (#fffdf8) frame, never recoloured. Digitized points = open circles r=3.5, stroke 1.5, `--paper-ink`. Live curves = 2.25 px, `--s1…`, round caps. Paper value of a param = tick in `--paper-ink`, turns `--live` when slider sits on it. Status always = colour + glyph + words (`statusGlyph(status)`), e.g. «Matches Figure 3 within 3.1%», «Close to Figure 2, off by 11% on Recovered», «Could not reproduce Figure 4».

### Grid and space

Content 1200 px, reading column 720 px (prose 66ch), wide figure 1040 px, gutter `clamp(16px, 4vw, 40px)`. Breakpoints by content: 760 (figure pair side by side), 1024. Space scale 4 8 12 16 24 32 48 64 96 144 (`--s-1…--s-10`): related controls 8–12, groups 16–24, regions 32–48, sections 96–144.

### Shape, material, light

Radii: 3 (status stamps), 6 = `--r-sheet` (proof sheets: cards, plates, trays, figure frames, refs), 12 (buttons, inputs), 20 (menus, the source tray), pill (chips). Nested radius = outer − padding. One material: proof sheets, paper with its own grain (`--grain`, `--grain-card`: cards and plates carry the same grain as the page), a 1 px printed edge (`--edge`) plus a soft warm contact shadow (`--shadow-rest`), lifted on hover (`--shadow-lift`), menus/toasts float (`--shadow-float`). Cards have printer crop marks just outside the corners (`--crop`; they extend and turn live on hover), a flush cover plate and a dashed printed folio line (figure label left, action right). Steps are slips: a small art plate torn off along a dashed perforation, an outlined numeral that fills with live ink on hover. Status = an ink stamp, never a coloured pill: transparent, struck at −1.2°, three forms so colour is never the only carrier (reproduced: double ring in `--live`; partial: dashed in `--part`; failed: hatched in `--fail`), always glyph + words. Paper grain 5% (dark 7%) fixed over the canvas. No glass, no glow, no gradients except the lamp.

### Motion

Ease `--ease-out` cubic-bezier(.23,1,.32,1). Press 110 ms (scale .98, 1 px down), hover 180, popover 240, layout 320, theme 560, refreeze 1400. Theme change: view transition, 1300 ms, the new theme is printed in horizontal ink lines that thicken from 1 px to solid, spreading from the theme button behind a 55vmax soft front (the edge lines are half-ink, so nothing snaps); fallback 600 ms colour fade. Animation starts only from a person's action; nothing plays on load; no scroll-driven scenes. Decorative canvases: `aria-hidden`, `pointer-events:none` (listen on the parent), paused offscreen (IntersectionObserver) and on hidden tab, 30 fps on coarse pointers, still frame under reduced motion. Every module returns `destroy()`.

### Response rules

Link in prose: ink text on a 2 px live underline; hover fills a live-wash plate behind the word. Button: hover lifts shadow and darkens edge; primary darkens live; press compresses. Card: lifts 3 px, its cover thaws to live ink and drifts against the pointer, the crop marks open out, the stamp is struck flat, a lamp (`--lamp-rgb`, `--lamp-max`) follows the pointer over the paper (`brand/lamp.js` sets `--lx --ly --tx --ty`, fine pointers only; buttons, plates, figure frames and step slips use it too). Step slip: its figure draws, markers pop, gaps grow. Chip: border darkens; pressed = ink fill. Field: hover darkens border, focus = live border + 3 px wash ring; error = fail border + message under field, input kept. Slider: thumb ring on hover, value bubble appears above thumb while hovered/focused/dragged, snaps to paper value within half a step. Copy → toast «Link copied» with live glyph. Focus ring 2 px `--focus`, offset 3, follows the element's radius. Selection = `--selection`.

## Kit

`web/styles/tokens.css`, `web/styles/base.css`, `web/js/brand/` (theme.js `initTheme()`, marks.js `markSVG() statusGlyph() themeIcon()`, slider.js `initSlider(el)`, toast.js `toast(text)`, cover.js `drawCover(canvas, preview, opts)`, lamp.js `initLamp()`, ink-title.js `initInkTitle(h1)`, thaw-field.js, thaw-word.js, states.js `emptyArt() errorArt() notFoundArt()`). Page: `/kit.html`. Owner: design lead.

## Screens

- Landing `/`: what it does in 10 s, paste an arXiv link or drop a PDF, saved examples open in one click, an honest «what is checked», footer finale.
- Article `/a/<slug>`: reading column; the figure pair (original | live) at wide-figure width is the main moment; sliders under the live pane; status pill above the pair; «Back to all» top-left, next article bottom-right.
- Build `/build/<jobId>`: the agents' work shown as a print proof being marked up: each stage writes found facts with page refs; the figure comparison appears as soon as it exists.
