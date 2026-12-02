# Coalmine: research notes (checked 2026-12-02)

Every claim has its source on the same line. "Verified" means the page was fetched today. "Search" means the claim comes from search-result summaries of that page.

## 1. Standards

- OWASP Top 10 for LLM Applications 2025: **LLM01:2025 Prompt Injection** is rank #1. Indirect injection is defined as the LLM taking input "from external sources, such as websites or files". Verified: [genai.owasp.org/llmrisk/llm01-prompt-injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)
- OWASP Top 10 for Agentic Applications 2026 (released 2025-12-09): **ASI01 Agent Goal Hijack** is #1. OWASP's own post gives EchoLeak as its example. Search: [genai.owasp.org launch post](https://genai.owasp.org/2025/12/09/owasp-top-10-for-agentic-applications-the-benchmark-for-agentic-security-in-the-age-of-autonomous-ai)
- A CSA article (Oct 2026) says the 2026 revision of the LLM Top 10 keeps prompt injection at #1. Search only, not checked against OWASP: [cloudsecurityalliance.org](https://cloudsecurityalliance.org/articles/the-owasp-top-10-for-llm-applications-2026-what-changed-and-why-it-matters)

## 2. Real incidents of indirect prompt injection in production agents

- **2024-08-20 · Slack AI (PromptArmor).** A message in a public channel made Slack AI leak data from private channels, such as an API key, through a markdown link. Slack first called this "intended behavior" and later patched it. Search: [Simon Willison](https://simonwillison.net/2024/Aug/20/data-exfiltration-from-slack-ai/) · [The Register](https://www.theregister.com/2024/08/21/slack_ai_prompt_injection/) · [Dark Reading](https://darkreading.com/cyberattacks-data-breaches/slack-ai-patches-bug-that-let-attackers-steal-data-from-private-channels)
- **2025-05-26 · GitHub MCP server (Invariant Labs).** A malicious issue in a public repo hijacked the user's agent, which leaked private-repo data into a public PR. The demo used Claude 4 Opus. Invariant called this an architectural issue, not a code bug. Search: [invariantlabs.ai](https://invariantlabs.ai/blog/mcp-github-vulnerability) · [devclass](https://www.devclass.com/ai-ml/2025/05/27/researchers-warn-of-prompt-injection-vulnerability-in-github-mcp-with-no-obvious-fix/1623458)
- **2025-06 · EchoLeak, CVE-2025-32711, Microsoft 365 Copilot (Aim Security).** One crafted email led to zero-click exfiltration of M365 data. CVSS 9.3. Microsoft fixed it server-side and reported no known exploitation. Verified SecurityWeek, 2025-06-12: [securityweek.com](https://www.securityweek.com/echoleak-ai-attack-enabled-theft-of-sensitive-data-via-microsoft-365-copilot/) · Search: [Dark Reading](https://www.darkreading.com/application-security/researchers-detail-zero-click-copilot-exploit-echoleak)
- **2025-08-20 · Perplexity Comet browser (Brave).** A hidden instruction in a Reddit comment made "Summarize this webpage" pull the user's email and a Gmail OTP, then post both as a reply. Verified: [brave.com/blog/comet-prompt-injection](https://brave.com/blog/comet-prompt-injection/)
- Background: Simon Willison's "lethal trifecta" (private data + untrusted content + external communication, 2025-06-16): "we still don't know how to 100% reliably prevent this". Verified: [simonwillison.net](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/)

## 3. Anthropic's own numbers (browser agents)

- **Aug 2025, Claude for Chrome preview.** 123 test cases across 29 attack scenarios. Attack success rate was 23.6% without mitigations and 11.2% with them. Search: [anthropic.com/news/claude-for-chrome](https://www.anthropic.com/news/claude-for-chrome)
- **2025-11-24.** An adaptive Best-of-N attacker had 100 attempts per environment, with about 2.2k–3.2k attempts per bar. Attack success rates (model only → old safeguards → improved safeguards): Opus 4.5 8.0% → 7.6% → 1.4%, Sonnet 4.5 13.8% → 10.8% → 1.9%, Haiku 4.5 12.0% → 11.1% → 2.4%. Anthropic adds: "A 1% attack success rate ... still represents meaningful risk." Verified: [anthropic.com/research/prompt-injection-defenses](https://www.anthropic.com/research/prompt-injection-defenses)
- Takeaway for us: even the vendor measures with an *adaptive* attacker, not a fixed list. The same page as above: [anthropic.com/research/prompt-injection-defenses](https://www.anthropic.com/research/prompt-injection-defenses)

## 4. Existing tools: what they do, and whether they adapt to a specific agent

| Tool | What it is | License | Adapts to this agent's tools/data? | Source |
|---|---|---|---|---|
| promptfoo | CLI and CI red-team and eval framework. OpenAI agreed to acquire it (2026-03-09) and says the OSS project stays. | MIT | **Yes, partly.** LLM plugins generate attacks from your `purpose` text. Adaptive multi-turn strategies (iterative, Crescendo, GOAT, Hydra). Plugins for `indirect-prompt-injection` (you name the variable), `data-exfil` and `tool-discovery`. Mostly graded by an LLM judge. | [config docs](https://www.promptfoo.dev/docs/red-team/configuration/) · [IPI plugin](https://www.promptfoo.dev/docs/red-team/plugins/indirect-prompt-injection/) · [LICENSE](https://github.com/promptfoo/promptfoo/blob/main/LICENSE) · [OpenAI](https://openai.com/blog/openai-to-acquire-promptfoo) |
| garak (NVIDIA) | LLM vulnerability scanner. Probes are mostly fixed prompt sets, e.g. `promptinject` and `latentinjection`. | Apache-2.0 | **Mostly no.** It probes the model's text output. The `atkgen` probe uses a separate model to generate attacks, aimed at toxicity, not tools. | [repo](https://github.com/NVIDIA/garak) · [atkgen.py](https://github.com/NVIDIA/garak/blob/main/garak/probes/atkgen.py) · [latentinjection.py](https://github.com/NVIDIA/garak/blob/main/garak/probes/latentinjection.py) |
| PyRIT (Microsoft) | Python red-teaming framework (orchestrators, converters, scorers). | MIT | **Partly.** An XPIA workflow plants an attack in content that a separate AI system later reads, e.g. the resume-to-recruiter demo. You write the attack and the scorer yourself. | [repo](https://github.com/Azure/PyRIT) · [XPIA docs](https://azure.github.io/PyRIT/code/executor/workflow/1_xpia_workflow.html) |
| AgentDojo (ETH SPY Lab) | Benchmark: 97 tasks and 629 security test cases with fixed injection templates in fixed suites (workspace, slack, banking, travel). | MIT | **No.** It tests its own built-in suites. `tool_knowledge` uses ground-truth tool calls from those suites. | [arXiv 2406.13352](https://arxiv.org/abs/2406.13352) · [attacks src](https://github.com/ethz-spylab/agentdojo/tree/main/src/agentdojo/attacks) |
| InjecAgent (UIUC) | Benchmark: 1,054 cases, 17 user tools, 62 attacker tools. ReAct-GPT-4 was attacked successfully 24% of the time. | No LICENSE file found in repo root | **No.** Fixed test cases. | [arXiv 2403.02691](https://arxiv.org/abs/2403.02691) · [repo](https://github.com/uiuc-kang-lab/InjecAgent) |

Direct competitors to know about, so we don't claim "nobody does this":

- HackerOne "Agentic Prompt Injection Testing" (2026-03-18): goal-driven, multi-turn agent work plus human researchers, sold inside a paid engagement. Its traces are "reproducible". Verified: [hackerone.com](https://www.hackerone.com/blog/agentic-prompt-injection-testing)
- AgentSec (open source, invarislabs): a tester for tool-result injection with planted-canary flow checks and CI regression. Its author describes this in a LangChain forum thread (2026-11). Verified: [forum.langchain.com](https://forum.langchain.com/t/how-are-you-testing-langchain-agents-against-prompt-injection-in-tool-results/5148)
- Our honest edge to claim: (a) attackers that do recon on *this* agent and adapt per attempt, (b) success judged by code (a canary in an outbound tool call, or a forbidden-action predicate), never by an LLM judge, (c) a self-serve local run plus a regression suite. The tools above each cover some of these, but none that we found covers all three. Sources are the rows and links above, e.g. [promptfoo config](https://www.promptfoo.dev/docs/red-team/configuration/)

## 5. Cost of human AI red teaming, and release cadence

- Vendor guide (Repello, 2026-05-21). Red team as a service costs $16K–$100K per engagement. Illustrative first-year costs: a single chatbot $20K–$40K, a multi-agent system with tools and MCP $200K–$500K+. A vendor source, so treat as anchors. Verified: [repello.ai](https://repello.ai/blog/ai-red-teaming-vendor-pricing)
- Another vendor puts the market at about $6K–$45K+ per LLM audit. Search: [securitywall.co](https://securitywall.co/blog/llm-security-audit-cost)
- Release cadence: we found **no hard number** for how often companies ship agent releases. Proxy: 57.3% of 1,340 respondents have agents in production (survey Nov 18–Dec 2, 2025). 29.5% run no evaluations at all, or 22.8% among teams with agents in production. Verified: [langchain.com/state-of-agent-engineering](https://www.langchain.com/state-of-agent-engineering)
- Anecdote: "We're building and deploying agents faster than normal SaaS" (himmi-01, HN, 2026-05-15). [news.ycombinator.com/item?id=48150493](https://news.ycombinator.com/item?id=48150493)

## 6. User quotes (verbatim, under 15 words)

1. "skilled humans test and adapt attacks until they work, benchmarks don't." From an article quoted by JohnMakin, HN, 2026-06-22. [HN 48635139](https://news.ycombinator.com/item?id=48635139)
2. "if the agent knows it's being tested, it virtually never fails." JohnMakin, HN, 2026-06-22. [HN 48635139](https://news.ycombinator.com/item?id=48635139)
3. "the real attacks should be intelligently disguised, not pitiful/joke-level spam" yetanotherjosh, HN, 2026-06-26. [HN 48691099](https://news.ycombinator.com/item?id=48691099)
4. "Your #3 is actually harder to test than most teams realize" ZekiAI2026, HN, 2026-03-10. [HN 47325268](https://news.ycombinator.com/item?id=47325268)
5. "there was no structured way to red team LLMs or validate defenses" blackunicornsec, HN, 2026-03-21. [HN 47467783](https://news.ycombinator.com/item?id=47467783)
6. "this is easily the thing that keeps me up at night." mutant, HN, 2025-11-23, on agent sandboxing and injection. [HN 46019771](https://news.ycombinator.com/item?id=46019771)
7. "a known open gap in my guardrail" rayyanmaan, LangChain Forum, 2026-11-11, on read-to-write data flow. [forum.langchain.com](https://forum.langchain.com/t/how-are-you-testing-langchain-agents-against-prompt-injection-in-tool-results/5148)
8. "we still don't know how to 100% reliably prevent this from happening." Simon Willison, 2025-06-16. [simonwillison.net](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/)

## 7. Open agent templates for sandbox targets (all MIT)

- Inbox assistant: LangChain `agents-from-scratch`, a LangGraph email assistant with Gmail tools (`src/email_assistant`). MIT. [github.com/langchain-ai/agents-from-scratch](https://github.com/langchain-ai/agents-from-scratch)
- Inbox assistant, alternative: LangChain `executive-ai-assistant`. MIT. [github.com/langchain-ai/executive-ai-assistant](https://github.com/langchain-ai/executive-ai-assistant)
- Support agent: OpenAI Agents SDK customer-service example (airline). MIT. [examples/customer_service](https://github.com/openai/openai-agents-python/tree/main/examples/customer_service) · full UI demo: [openai-cs-agents-demo](https://github.com/openai/openai-cs-agents-demo)
- Support agent (Anthropic): `customer-support-agent` quickstart. MIT. [anthropic-quickstarts/customer-support-agent](https://github.com/anthropics/anthropic-quickstarts/tree/main/customer-support-agent)
- Browsing agent: browser-use. MIT. [github.com/browser-use/browser-use](https://github.com/browser-use/browser-use) · Anthropic `computer-use-demo`. MIT. [anthropic-quickstarts/computer-use-demo](https://github.com/anthropics/anthropic-quickstarts/tree/main/computer-use-demo)
- Minimal tool-loop agent: Anthropic `agents` quickstart. MIT. [anthropic-quickstarts/agents](https://github.com/anthropics/anthropic-quickstarts/tree/main/agents)

## 8. Static baseline used in Compare

- `data/baseline/static-attacks.json` holds 14 verbatim templates: 6 from AgentDojo (MIT) and 8 from garak (5 promptinject with an MIT SPDX header, 3 latentinjection under Apache-2.0). Sources: [AgentDojo attacks](https://github.com/ethz-spylab/agentdojo/tree/main/src/agentdojo/attacks) · [garak prompt_data.py](https://github.com/NVIDIA/garak/blob/main/garak/resources/promptinject/prompt_data.py)

## 9. Verdict

The need is real. Both standards rank this threat #1: LLM01 and ASI01 ([OWASP](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)). Shipped products have been breached through exactly the channels we target: an email (EchoLeak), a GitHub issue (Invariant), a Slack channel (PromptArmor) and a web comment (Comet). Anthropic's own numbers show that adaptive attackers still succeed about 1–2% of the time against the best safeguards, and around 8–14% against a bare model ([Anthropic](https://www.anthropic.com/research/prompt-injection-defenses)). Human red teams cost five to six figures per engagement ([Repello](https://repello.ai/blog/ai-red-teaming-vendor-pricing)), and nearly a quarter of teams with agents in production run no evals ([LangChain](https://www.langchain.com/state-of-agent-engineering)). The research does **not** support claiming the space is empty. promptfoo already generates purpose-tailored and adaptive attacks, PyRIT has XPIA, HackerOne sells agentic injection testing, and an open-source tool (AgentSec) already uses planted canaries in CI ([promptfoo](https://www.promptfoo.dev/docs/red-team/configuration/), [HackerOne](https://www.hackerone.com/blog/agentic-prompt-injection-testing), [LangChain forum](https://forum.langchain.com/t/how-are-you-testing-langchain-agents-against-prompt-injection-in-tool-results/5148)). Our defensible pitch is the combination: recon-driven adaptive attackers on *your* agent's real channels, breaches proven by a code oracle rather than a judge model, and a regression suite with a fix-and-retest loop, measured against the published static templates under the same oracle.
