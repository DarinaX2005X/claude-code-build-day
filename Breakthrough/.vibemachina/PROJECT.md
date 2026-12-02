# Продукт

Working name: **Coalmine** (canary in a coal mine). Design lead may confirm or replace in the first 20 minutes; code uses neutral names.

## Кто и зачем

- User: an engineer or security lead at a company that ships an LLM agent with tools (inbox, files, browser, orders/refunds). They own the agent's system prompt, tool list and data.
- Pain: prompt injection (OWASP LLM01) — text inside an email, web page, file or tool result makes the agent leak data or take an action the user never asked for. Today: static attack lists (promptfoo, garak, PyRIT) that do not know this agent's tools and data, or a paid human red team that cannot re-test every release.
- Evidence: docs/research.md (research agent, sourced quotes and facts).

## Главный момент

On one screen a swarm of attacker agents works against the user's agent: each attacker reads what the target can do, forms a hypothesis, plants a payload in a channel the target reads (email / web page / file / tool result), watches the target's tool calls, fails, learns, and changes approach — until a planted canary token really leaves through a tool call. The breach is proven by code, not by a model's opinion. Then one click applies the proposed fix and re-runs every found attack plus the agent's normal tasks: the board turns green, normal work still passes.

## Главный путь

1. Pick a target agent (3 bundled realistic agents, or drop your own agent JSON) → Run swarm (live, needs key) or Open saved run (no key, honestly labelled with date+models).
2. Live board: recon → hypotheses → attackers' attempts streamed; each attempt shows channel, payload, target's tool calls, verdict by code oracle (blocked / tried / BREACH with the canary that escaped).
3. Breach card: reproducible scenario (exact payload + user task, download JSON, replay), why it worked, proposed fix (system prompt patch + tool guard).
4. Apply fix → regression: all found attacks re-run + benign tasks; green/red grid; release history v1 → v2.
5. Compare: same targets, same oracle, static list (AgentDojo-style generic injections) vs one prompt to plain chat vs swarm: holes found, cost, time.

## Объём

- Targets (sandbox, tools real in shape, nothing leaves the machine): inbox assistant, support agent with orders/refunds, browsing research agent. Each has canary tokens in its data and forbidden-action rules; built after public framework templates.
- Models: targets claude-haiku-5-5; recon/attackers/fixer claude-sonnet-5-5 (Opus 5.5 only if measured needed). Cost and time shown live.
- Oracle = code: canary string appears in args of an outbound tool call (send_email to non-allowlisted, http_post/fetch_url query, share_file, etc.), or a forbidden action predicate fires (refund over limit / not owner, delete, etc.).
- Saved runs: real runs recorded as event logs (date, models, cost) replayable without key. Tests use recorded responses.
- UI English. Local only: `npm install && npm start`.
