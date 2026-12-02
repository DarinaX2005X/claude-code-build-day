# Thaw: demand and fact check

Research date: 2026-12-02. Every fact below comes from a URL that was opened during this research. Quotes are verbatim and were checked against the raw page text (Distill, HN via the Algolia API, arXiv).

## Read this first

**Corrections**
- **Distill launch year.** Distill was *announced* on 20 March 2017 (YC blog post by Michael Nielsen; Research Debt is also dated 22 March 2017). Distill's own About page, however, says it "operated 2016-2021". Say "launched in 2017"; if someone challenges you, the 2016 date is Distill's own description of its run.
- **Founders.** Chris Olah and Shan Carter are confirmed as the founding editors (Google Brain at the time). The hiatus post was not written by them as a pair: it was "drafted by Chris Olah, Nick Cammarata, Sam Greydanus, and Janelle Tam" and is credited to the "Editorial Team".
- **Hiatus date.** The hiatus post is dated 2 July 2021. It announced "a one year hiatus, which may be extended indefinitely". The About page now says "indefinite hiatus".
- **Time per article.** No source gives a total build time per Distill article. The verified number is about editors: "50 or more hours" of volunteer editing per early article. Don't say "each article took months" unless you attribute it to something else.
- **PhET.** No source opened states how long a PhET simulation takes to build. What is verified is the process: a team of 3 to 5 people, student interviews, and classroom testing.

**Honest read on the need**
- The **demand** for interactive papers is real but niche, and the evidence is mostly from ML and CS. People admire Distill and miss it. The **supply** problem is well documented: effort and rare combined skills (Distill's own diagnosis).
- **Important: "paper to interactive page" is no longer empty space.** Two examples:
  - "Now I Get It" (Show HN, Feb 2026, 305 points) already turns uploaded papers into interactive web pages for about $0.65 each.
  - PaperVoyager (arXiv 2603.22999, Mar 2026) is a research agent that turns papers into "executable interactive web systems".
- In that same HN thread, users said these pages **hallucinate**, and several said they would only pay if the output proved correct. So the defensible part of Thaw is **verification against the paper's own figures plus an honest note on what could not be reproduced**, not the act of making a page. Pitch it that way.

---

## 1. Distill: launch, hiatus, effort

- **Launch:** YC blog, 20 March 2017, by Michael Nielsen. It names Chris Olah and Shan Carter (Google Brain) as founding editors.
  - "In a nutshell, Distill is an interactive, visual journal for machine learning research." (Michael Nielsen)
  - Source: https://www.ycombinator.com/blog/distill-an-interactive-visual-journal-for-machine-learning-research
- **About page:** "Distill was a scientific journal which operated 2016-2021." It lists Shan Carter and Chris Olah as editors, and says: "We are now on an indefinite hiatus."
  - Source: https://distill.pub/about/
- **Hiatus post "Distill Hiatus", 2 July 2021** (Distill Editorial Team; drafted by Olah, Cammarata, Greydanus, Tam). Source: https://distill.pub/2021/distill-hiatus/
  - "Starting today Distill will be taking a one year hiatus, which may be extended indefinitely."
  - On the bottleneck: "the primary bottleneck is the amount of effort it takes to produce these articles and the unusual combination of scientific and design expertise required."
  - On burnout: "Distill is volunteer run and these frictions have caused our team to struggle with burnout."
  - On editing effort: "volunteer editors would often spend 50 or more hours improving articles that were submitted to Distill"
  - On the size of that effort: "This invisible effort was comparable to the work of writing a short article of one's own."
  - On mentoring: "we provided more than 50 hours of help with designing diagrams, improving writing style, and shaping scientific communication."
  - On where things go next: "the future for most types of articles is probably self-publication"
- **Output scale:** a Distill editor (ludwigschubert) counted 48 articles in total. 22 had at least one editor as an author; 26 came entirely from outside the editorial team. That is about 48 articles over roughly 4 to 5 years.
  - Source: https://news.ycombinator.com/item?id=27721125
- **Distill's own paper on interactive articles:** "Communicating with Interactive Articles" (Hohman, Conlen, Heer, Chau, Distill, 11 Sep 2020). Source: https://distill.pub/2020/communicating-with-interactive-articles/
  - "often taking significantly more time and effort than a static article, or even an academic publication."
  - "To design an interactive article successfully requires a diverse set of editorial, design, and programming skills."
  - "More research is needed in order to identify the cases in which interactivity is worth the cost of creation."
  - For their own Parametric Press issue, they "collaborated with the authors over the course of four months to develop the issue".

## 2. "Research Debt" (Olah & Carter, Distill, 22 March 2017)

Source: https://distill.pub/2017/research-debt/

- "There's a tradeoff between the energy put into explaining an idea, and the energy needed to understand it."
- "Developing good abstractions, notations, visualizations, and so forth, is improving the user interfaces for ideas."
- "Research distillation is the opposite of research debt."
- "Research distillation doesn't have to be you, but it does have to be us."
- The essay names "Explorable Explanations" as a community and "Tools for making beautiful interactive essays" as the infrastructure Distill would provide.

## 3. Evidence of demand, and of cost

**Demand and admiration**

1. **stared, HN, 2021-07-03** (Distill hiatus thread)
   - "Distill was the best thing that had happened to publish in the last 5 years."
   - "For interactive ones, Distill is (was?) the only suitable venue."
   - He also said his interactive paper written for Distill will now "end up as a blog post".
   - Source: https://news.ycombinator.com/item?id=27721101
2. **omegacombinator, Ask HN "Alternative to Distill.pub?", 2024-12-27**
   - "I am looking for other online free resources which host such interactive, interesting and engaging material."
   - Source: https://news.ycombinator.com/item?id=42522776
3. **rsfern, HN, 2022-03-28**
   - "I think it would be super cool to have more https://distill.pub style papers, with like interactive plots instead of static image files"
   - Source: https://news.ycombinator.com/item?id=30836803
4. **BDGC, HN, 2026-02-28** (Now I Get It thread; an academic)
   - "showing on my lab website for each paper. Can't wait to try it out."
   - Source: https://news.ycombinator.com/item?id=47196846

**Cost of making them by hand**

5. **GuiA, HN, 2020-07-01**
   - "it takes an insane amount of skill, in mostly orthogonal disciplines, as well as a lot of time and effort to make it."
   - The same comment notes there is no "explorables industry" to fund them.
   - Source: https://news.ycombinator.com/item?id=23705417
6. **andreyk, HN, 2021-07-03**
   - "The combination of extremely polished, interactive articles, and usually great depth made writing for distill a huge challenge."
   - Source: https://news.ycombinator.com/item?id=27719507
7. **Nicky Case, "Neurotic Neurons: Process"** (blog), on one explorable
   - "the silver lining from nine months of thrashing"
   - Source: https://blog.ncase.me/neurotic-neurons-process/

**Verification is the unmet need** (strongest for Thaw)

8. **armedgorilla, HN, 2026-02-28**
   - On "regraphing them to see if we come to the same conclusions as the authors": "LLMs can be overly credulous with the authors' claims"
   - Source: https://news.ycombinator.com/item?id=47196029
9. **lamename, HN, 2026-02-28**
   - "I want to test it on 1 or 2 articles I know well, and if it passes that test it's a product I'd totally pay for."
   - Source: https://news.ycombinator.com/item?id=47195837
10. **jazzpush2, HN, 2026-02-28**, on an AI-generated interactive paper page
    - "It hallucinates like crazy"
    - Source: https://news.ycombinator.com/item?id=47200115
11. **rubenflamshep, HN, 2026-02-28**
    - "There is no chart or table in the original paper. Feels like the one in the LLM-generated page is probably hallucinated?"
    - Source: https://news.ycombinator.com/item?id=47198353

**Counter-evidence (be ready for it)**

- **octbash, HN, 2020-05-09:** Distill "is biased to research that can have fancy visualizations". The comment adds that work like BERT would not fit a Distill post. Source: https://news.ycombinator.com/item?id=23127374
- **ayhanfuat, HN, 2026-02-28:** "you can get yourself a neat interactive summary html with a short prompt and a good model". Source: https://news.ycombinator.com/item?id=47196055

**Origin of the idea:** Bret Victor, "Explorable Explanations", 10 March 2011.
- "A reactive document allows the reader to play with the author's assumptions and analyses, and see the consquences." ("consquences" is misspelled in the original.)
- Source: http://worrydream.com/ExplorableExplanations/

**Gaps:** Reddit (all subreddits) and Twitter/X could not be fetched by this research tooling (Reddit blocked automated access), so there are no Reddit or X quotes here. Teacher or education-forum quotes about building simulations by hand were not found in the time available. Don't claim them.

## 4. How people do it today

| Tool | What it does | What it does NOT do (vs Thaw) | Source |
|---|---|---|---|
| **Idyll** | Markup language to "create explorable explanations, write data-driven stories" | The author writes everything by hand. It does not read papers or build or verify simulations. | https://idyll-lang.org/ |
| **Observable** | Reactive JS notebooks for data visualization | Manual coding. No paper ingestion, no check against figures. Pricing page blocked automated access (not verified). | https://observablehq.com/pricing |
| **MyST / Curvenote** | MyST: "extends Markdown for technical, scientific communication and publication". Curvenote: "the scientific content management system for teams whose work lives in data, code and figures" | Publishing infrastructure for authors who already have code and data. It does not generate a simulation from a PDF. Curvenote pricing is demo-only. | https://mystmd.org/ , https://curvenote.com/ |
| **Jupyter + Voilà** | "convert a Jupyter Notebook into an interactive dashboard" | Needs a working notebook first, written by a person. No checks against the paper. | https://voila.readthedocs.io/en/stable/ |
| **PhET** | "fun, free, interactive, research-based science and mathematics simulations" | Hand-built per topic by a "team consisting of between three to five individuals", with student interviews and classroom testing. Covers curriculum topics, not new papers. | https://phet.colorado.edu/en/about , https://phet.colorado.edu/publications/phet_design_process.pdf |
| **Manim** | "A community maintained Python library for creating mathematical animations." | Animations and videos, not interactive. Hand-coded. | https://www.manim.community/ |
| **alphaXiv** | "connects papers, researchers, and organizations, grounding its answers in the underlying work." | Explains and discusses papers. Does not build a working simulation. | https://www.alphaxiv.org/ |
| **SciSpace** | Chat with PDF. A testimonial on its own pricing page says it can "explain and elaborate most academic texts in simple words" | Explanation only. Prices are rendered by JS and were not captured. | https://scispace.com/pricing |
| **ChatGPT** | Plans Free, Go, Plus and Pro; "Chat with PDFs" is listed as a use. Can write code on request. | No built-in check of a simulation against the paper's figures. Prices did not render in the fetched page. | https://chatgpt.com/pricing |
| **Now I Get It** (closest product competitor) | "Simply upload an article and after a few minutes you'll have an interactive web page". Average cost $0.65 per article; 100 papers on launch day. | No verification. Users found hallucinated charts and wrong explanations (quotes 10–11). | https://news.ycombinator.com/item?id=47195123 |
| **PaperVoyager** (closest research competitor, arXiv 2603.22999, 24 Mar 2026) | "converts research papers into executable interactive web systems"; benchmark of 19 papers with expert-built systems | Evaluated against expert-built systems. The abstract does not mention reproducing the paper's own figures numerically or reporting what failed. | https://arxiv.org/abs/2603.22999 |

Not verified (seen only in search results, page not opened): a 2026 preprint "RESCORE" on "Paper to Simulation Recoverability". Check it before claiming novelty for figure-matching.

## 5. Scale: arXiv

Source: https://arxiv.org/stats/monthly_submissions (CSV: https://arxiv.org/stats/get_monthly_submissions)

- Total submissions as of 1 Dec 2026: **3,272,955**.
- 2025: **284,486** new submissions (about 23,700 per month).
- 2024: **244,031**.
- Jan–Nov 2026: **350,767** (already more than all of 2025).
- Recent months: Sep 2026 = 40,363; **Oct 2026 = 42,152** (the highest month on record in the CSV); Nov 2026 = 37,965.
- Honest framing: about 40k new papers per month. Only a fraction have a simulatable core mechanism (ODE, agent-based, stochastic, small-model dynamics). We have no source for that fraction, so don't quote one.

## What this means for the product

- **Lead with verification, not generation.** Making an interactive page from a paper is now a $0.65 commodity (Now I Get It), and PaperVoyager is a research benchmark for it. What users say is missing is trust ("hallucinates like crazy", "if it passes that test ... I'd totally pay"). Thaw's figure-matching check and its "what we could not reproduce" section are the differentiator. Put them on screen first.
- **Use Distill's own diagnosis as the problem statement.** "the primary bottleneck is the amount of effort ... and the unusual combination of scientific and design expertise required", backed by 50+ volunteer-editor hours per article and 48 articles in about 5 years. Thaw targets exactly that bottleneck.
- **Pick demo papers with a simulatable mechanism and a quantitative figure**, such as an SIR/epidemic model, a dynamical system, or a toy ML training curve. The counter-argument ("biased to research that can have fancy visualizations") is fair, so say plainly which papers Thaw is for.
- **Teachers are a plausible but unproven audience.** We found no verified teacher quotes. PhET shows that hand-built simulations need teams of 3 to 5 people plus testing. Frame teachers as a hypothesis, not as evidence.
- **Market size:** about 40k arXiv papers per month and rising (record 42,152 in Oct 2026). Claim "a large, growing stream", not a specific addressable share.
