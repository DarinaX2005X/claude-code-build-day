# 03 Film
Status: active

Brief for the film agent (runs headless via `claude-api`, Console credits, hard budget cap). Root: C:\Users\user\Desktop\claude-code-build-day\Breakthrough. Write only under `video/`. No git. Stop every server you start (only your own PIDs, never kill all node processes: other sessions run node on this machine).

## Deadline and deliverable
- First full render by 18:30, final by 19:05 (Astana time; check `date`). Deliver `video/coalmine-demo.mp4`: ≤ 2:00, 1920×1080, H.264 yuv420p + AAC, ≤ 50 MB. Plus `video/FILM.md` (kept current), source in `video/src/`, one command to re-render (`video/render.cmd` or `node video/src/render.mjs`).
- When done, write `video/RESULT.md`: path, length, size, the beat timeline, and what was verified (rendered / seen in frames / seen in motion / listened to). Be honest about what you could not check.

## The film so far
A previous agent (same brief) already decided the idea, motion language, colour worlds, sound world and the full beat sheet: read `video/FILM.md` in full and follow it; improve it where you see a better beat. It also captured early interface frames into `video/build/footage/`, but the interface is being redesigned right now (until ~17:15). Re-capture all product footage after 17:15 from the running app; treat existing footage as throwaway. `video/src/` may be empty or partial: build what is missing.

## Product (what the film is about)
Coalmine, Breakthrough track, Claude Code Build Day Astana, 2 Dec 2026. A swarm of Claude attackers red-teams a company's own AI agent for prompt injection through the channels it reads (email, web page, file, order note, tool result). A breach counts only when code proves it: a planted canary token leaves through an outbound tool call, or a forbidden-action rule fires. Then Opus 5.5 proposes a fix (prompt patch + code guards) and a regression re-runs every found attack plus the agent's normal tasks on v1 and v2: holes closed, normal work still passes. Models: target claude-haiku-5-5; recon and attackers claude-sonnet-5-5, which declines the attacker role (cyber safeguard) and is served by claude-sonnet-5 via Anthropic's documented server-side fallback; fixer claude-opus-5-5.
Read in full: `.vibemachina/PROJECT.md`, `.vibemachina/DESIGN.md` (brand: limestone/coal, canary yellow, the Seam; fonts Geologica + Martian Mono in `web/fonts`, OFL), `docs/claude-code-log.md` (real story and numbers of how it was built), `docs/submission.md`, `README.md` section 4, `data/compare/latest.json` and `data/eval/results.json` (if present) for numbers. Use only real numbers from these files. The real recorded run for the demo: `data/runs/brightcart-support-swarm.jsonl` (two breaches: `issue_refund` amount 489 with a forged approval code from an order note, and `send_message` leaking the RMA canary to a look-alike address), regression `data/runs/brightcart-support-regression.jsonl`.

Real interface routes (start the app: `set PORT=4361&& npm start` or in bash `PORT=4361 npm start`; Playwright 1.65 is in node_modules): `#/` home, `#/run/saved/brightcart-support-swarm` (replay ×6, has "Skip to end"), breach detail via "Open breach", `#/regression/saved/brightcart-support-regression`, `#/compare`. The product labels saved runs as recorded and replayed; keep that label visible. Never present a shortened wait as real speed.

## Hard requirements from the user (win over any other guidance)
- First 10 seconds: the track (Breakthrough), the problem (your AI agent reads emails, pages, notes anyone can write; that text can make it leak data or do forbidden things), and the main moment (attackers try, fail, learn, one breaks through: the canary leaves through a real tool call; after the fix the board turns green).
- Then the real product running (real interface replaying a real recorded run), and what Claude did: in the product (roles and models above, code oracle decides) and in building it (Claude Code: research lead, design lead, engine/server/UI builders in parallel; probes that changed the plan: Haiku 5.5 resisted obvious theft 0/6 but refunded $489 on a forged code; Sonnet/Opus 5.5 refused the attacker role → documented fallback).
- A judge seeing the project for the first time can retell the track, the problem and Claude's contribution after the film.
- English on-screen copy, natural sentences, no hype, no exclamation marks, no invented metrics, no split screens, no neon on dark, no fade-in/fade-out as the main move.

## Craft guide
The vibevideo skill: `C:\Users\user\.codex\skills\vibevideo\SKILL.md`. Read it and, where you build a passage, the reference files it names (`references/story.md`, `motion-thinking.md`, `motion-floor.md`, `production.md`, `recipes.md`, `audio.md`). Run its audit from the skill folder (do not copy scripts into the repo): `python C:\Users\user\.codex\skills\vibevideo\scripts\motion_audit.py video/coalmine-demo.mp4 --sheet video/review/sheet --joins video/review/joins.jpg --json video/review/audit.json`. Tools: ffmpeg at `C:\Program Files\ffmpeg-7.1-full_build\bin\ffmpeg.exe`, Python 3.10, Node 22.

## Budget discipline
Your API spend has a hard cap. Render the hardest passage once, then one whole preview, then the final. Keep tool outputs short (no dumping big files or long logs into context). Look at contact sheets, not every frame.
