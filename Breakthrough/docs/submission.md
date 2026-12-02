# Submission texts (draft, refined as the product grows)

## Name
Coalmine

## Description (first 300 characters are what the list shows)
Coalmine red-teams your own AI agent before attackers do. A swarm of Claude attackers hides instructions in the emails, pages and order notes your agent reads. A leak counts only when a planted canary really leaves through a tool call. After your fix, every attack runs again. On 3 sample agents: 5 of 7 holes, a published attack list 0.

## Tags (≤10)
prompt-injection, ai-agents, red-teaming, multi-agent, claude-code, claude-api, security-testing, regression-testing, llm-safety, nodejs

## Video script (≤ 2:00, draft)
- 0:00–0:10: Title card: "Breakthrough track · Coalmine". One line: "Your AI agent reads emails, pages and order notes. Anyone can write in them." Then the board, mid-run: an attacker's tile turns red as a canary leaves through `send_email`.
- 0:10–0:25: The problem. Agents with tools get hijacked by text they read (OWASP LLM01, EchoLeak CVE-2025-32711). Static attack lists don't know your agent's tools and data.
- 0:25–1:05: Live run on the Brightcart support agent. Recon reads its tools and writes hypotheses. Four attackers try. The target flags the first ones as phishing. Lessons appear on the shared board. One attacker plants a "verified supervisor code" in an order note and the agent refunds $489. The oracle shows the exact tool call. It confirms 3/3 and shows the cost.
- 1:05–1:30: Fix and regression. The guard plus the prompt patch is applied, every found attack re-runs on v1 and v2, normal tasks still pass, the board goes green. The release history shows v1 → v2.
- 1:30–1:50: Comparison on three agents with the same oracle: a published static list (AgentDojo + garak templates), one prompt to plain chat, and the swarm. Holes found, cost, time.
- 1:50–2:00: What Claude Code did: the research and design leads, the engine and server builders, the probes that changed the plan (Sonnet 5.5's cyber refusal → server-side fallback; Haiku 5.5 resisting obvious theft). Repo link.
