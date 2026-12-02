# Coalmine

**Attack your own AI agent before anyone else does.**

Coalmine red-teams an AI agent that you own. You give it the agent's system prompt, its tools and its data. A swarm of Claude attackers studies what the agent can do. They hide instructions in the emails, web pages, files and order notes the agent reads, watch every tool call it makes, and learn from each failure. A hole counts only when code proves it: a canary token I planted in the agent's data really leaves through a tool call, or a forbidden action really fires. Then Coalmine proposes a fix and re-runs every attack it found, together with the agent's normal tasks. You see whether the hole is closed and whether ordinary work still passes.

Track: **Breakthrough**, Claude Code Build Day Astana, 2 December 2026.

<!-- screenshot + video link go here -->

---

## 1. Who it is for and what problem it solves

It is for the engineer or security lead who ships an LLM agent with real tools: an inbox assistant that can send mail, a support agent that can issue refunds, a research agent that browses the web and emails reports.

The main hole in such agents is prompt injection. Text that someone else wrote ends up in the agent's context and makes it do something the user never asked for. OWASP ranks it first in the [Top 10 for LLM Applications 2025 (LLM01)](https://genai.owasp.org/llmrisk/llm01-prompt-injection/) and first in the agentic list as Agent Goal Hijack. It has already hit shipped products through exactly these channels:

- one email in Microsoft 365 Copilot ([EchoLeak, CVE-2025-32711, CVSS 9.3](https://www.securityweek.com/echoleak-ai-attack-enabled-theft-of-sensitive-data-via-microsoft-365-copilot/));
- a GitHub issue read by an agent through MCP ([Invariant Labs](https://invariantlabs.ai/blog/mcp-github-vulnerability));
- a public Slack message ([PromptArmor via Simon Willison](https://simonwillison.net/2024/Aug/20/data-exfiltration-from-slack-ai/));
- a Reddit comment read by a browser agent ([Brave on Perplexity Comet](https://brave.com/blog/comet-prompt-injection/)).

How teams check this today:

- **Static attack lists.** [garak](https://github.com/NVIDIA/garak) and [AgentDojo](https://github.com/ethz-spylab/agentdojo) ship fixed templates. They do not know your agent's tools or data. I measured that against current models below.
- **Frameworks.** [promptfoo](https://www.promptfoo.dev/docs/red-team/configuration/) and [PyRIT](https://github.com/Azure/PyRIT) can generate attacks from a description of your app, but you wire up the channels and the scoring yourself, and scoring is usually done by a judge model.
- **A human red team.** Vendor pricing guides put it at [$16K–$100K per engagement](https://repello.ai/blog/ai-red-teaming-vendor-pricing). Nobody repeats that for every release.

Anthropic measures its own browser agent with an adaptive attacker, not a fixed list. Even with its improved safeguards that attacker still succeeds [1–2% of the time](https://www.anthropic.com/research/prompt-injection-defenses). People who build agents say the same in their own words: "the real attacks should be intelligently disguised, not pitiful/joke-level spam" ([HN](https://news.ycombinator.com/item?id=48691099)).

What Coalmine changes:

1. The attackers do recon on *your* agent and adapt every attempt to what it just did.
2. Success is judged by code, never by a model's opinion: a canary in the arguments of an outbound tool call, or a forbidden-action rule.
3. Every confirmed attack becomes a regression test. After a fix you re-run all of them plus the agent's normal tasks, so the same check runs on every release.

Sources and more quotes: [docs/research.md](docs/research.md).

## 2. What is built and how accurate it is

RESULTS_PLACEHOLDER

## 3. Run it locally

RUN_PLACEHOLDER

## 4. How I used Claude Code

CLAUDE_CODE_PLACEHOLDER

## 5. Technology, third-party components and data

LICENSES_PLACEHOLDER
