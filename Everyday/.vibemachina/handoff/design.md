# Task: design rework of Tieout's web interface (deadline for this task: 17:15)

First read `.vibemachina/handoff/CONTEXT.md` (shared context and rules), then `.vibemachina/DESIGN.md`, `.vibemachina/TESTING.md` (the user's finding F001, verbatim — your main input), `.vibemachina/BRIEF.md` section «Впечатление, подача и опыт пользователя», and IN FULL: `C:\Users\user\Desktop\claude-temp\skills-backup-2026-12-01\vibemachina\references\design\anti-slop.md`, `taste.md`, `craft.md`, `surfaces.md`, `motion.md` in the same folder. The user says the site breaks several anti-slop rules.

You own all of `web/` (kit + web/index.html, app.css, screens/*.css and the markup parts of screens/*.js). Keep JS behaviour and the API contracts intact. Keep DESIGN.md in sync with what you change (you may edit it).

What the user said in F001, condensed: seen as a whole the site reads as a template with no clear visual style: white cards, white pills, green bars; it does not express a specific brand (the palette itself is good). In light theme pure white works badly; dark looks more professional but needs bright accents. Cards need texture like the background. The hero background feels overloaded, and highlighting one word on a plate is a worn, standard move: write the full headline and tagline in the hero, give the WHOLE headline a texture made from the product's material (cells, ledger grid), and add interactions: hovers and cursor interaction, not working widgets on the landing. Theme change is too abrupt: make it smoother, keep the animation. In dark theme rework cards 1, 2, 3 (the "How it is checked" steps).

Violations the main session sees (fix all, then find the rest yourself with the swap test and squint test on home, tool report, team form, versions):
- "How it is checked" built as three numbered cards 1/2/3: an explicit anti-slop structure. Rebuild it as one composed piece around the real transformation: sheet → Claude's program → proof field (10,000 cells), with what Claude does vs what code checks.
- Plate on a single headline word.
- Middle-dot separators in card metadata ("Saved run · 2 Dec · Sonnet 5.5").
- Plain white cards with a standard radius as the page's building block; identical card treatment for different content types; sections of identical width and rhythm.
- Eyebrow-like labels above titles, dash punctuation in authored copy, any text that narrates the design.
The brand must come from the product's own matter: ledger paper, the cell grid, the equals sign made of cells, the proof field, red-ink mismatches, the tie-out tick.

Check: run `PORT=5186 node server/index.js` (stop only that PID). ONE browser round at the end with Playwright (`npx playwright`, chromium is installed): scaled screenshots at 375 and 1280 in both themes for home, a tool report (open example `southpoint-gas-model-versions` via POST /api/examples/southpoint-gas-model-versions/open, JSON body {}), the team form, the versions screen, plus one frame mid theme transition; fail on any console error. Then answer under F001:
`node C:\Users\user\Desktop\claude-temp\skills-backup-2026-12-01\vibemachina\scripts\feedback.mjs --root C:\Users\user\Desktop\claude-code-build-day\Everyday list` to get the revision, then `... answer F001 --status needs-user-check --text "<what changed, plain Russian, 3-5 sentences>" --revision <rev>`.
