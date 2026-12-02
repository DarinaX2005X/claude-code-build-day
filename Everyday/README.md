# Tieout

**Turn the spreadsheet your prices depend on into a form for your team, proved to match it.**

Track: **Everyday** (Claude Code Build Day Astana, 2 December 2026).

I upload the spreadsheet that money depends on, such as a price quote, a cost estimate or a commission table. Claude reads it and writes a readable program from it. Then plain code proves that the program gives the same answers as the spreadsheet on 10,000 inputs. To do that, a real formula engine computes the original spreadsheet, and the program is compared with it. Along the way Tieout points to errors in the spreadsheet itself by cell address. The team gets a simple form and an API instead of a copy of the file. When the owner uploads a new version, Tieout proves it again and says in one sentence how the numbers changed.

<!-- DRAFT: numbers marked {{…}} are filled from eval/results.json and eval/errors-results.json after the final run. -->

## 1. Who it is for and what problem it solves

**Who.** The person who owns the spreadsheet that a business runs on, and the colleagues who depend on it. In most companies there is a quote calculator, an estimate or a commission sheet that one person understands. Everyone else asks that person to run the numbers, or gets a copy by email and edits it on their own machine.

**The problem.** Copies drift apart, someone types a number over a formula, a total stops including a new row, and nobody notices until the money is gone. This is common. In Ray Panko's review of field audits, the audits from 1997 on found errors in 91% of 54 real spreadsheets, and careful audits found 1 to 2.5% of cells wrong ([Panko, "Spreadsheet Errors: What We Know"](https://arxiv.org/pdf/0802.3457)). In the public Enron corpus, 24% of spreadsheets with formulas contain a visible Excel error ([NCSU, Hermans & Murphy-Hill, ICSE 2015](https://news.ncsu.edu/2015/04/murphy-hill-spreadsheet-2015/)). Known cases cost real money. TransAlta lost $24M through a cut-and-paste error in a bidding sheet ([The Register](https://www.theregister.com/2003/06/19/excel_snafu_costs_firm_24m/)). In the JPMorgan "London Whale" case, the risk model ran through spreadsheets filled by copy-paste and divided by a sum instead of an average ([Reuters](https://web.archive.org/web/20230329101258/https://www.reuters.com/article/jpmorgan-var-idUSL1E8GBKS920120511)).

**How it is done today.**
- **Keep running the sheet.** Tools like SpreadsheetWeb ($30 to $120 a month) run the workbook on their own clone of Excel. The logic stays as opaque as before, and nobody checks it.
- **Rebuild by hand.** Power Apps ($20 per user a month), Glide, or a freelancer who rewrites the calculator, which people pay for on Fiverr. A developer on Hacker News described the catch: developers "are less likely to have time to fully understand the business logic in order to translate them accurately into code" ([HN](https://news.ycombinator.com/item?id=34364393)). Another wrote that a spreadsheet tool usually outlives "the one person that understood what the original was doing" ([HN](https://news.ycombinator.com/item?id=7804885)).
- **Ask a chatbot.** A single prompt like "convert this Excel to Python" gives plausible code in seconds, but nothing checks it against the sheet. I measured this inside the product: Claude's first draft is exactly what one prompt gives, and it matched the sheet completely on {{first_draft_share}} of the workbooks.

None of the tools I found proves that the result equals the spreadsheet, reports the spreadsheet's own errors by cell, or shows how behaviour changed between versions. Sources and prices are in [docs/research.md](docs/research.md).

## 2. What is built and how accurate it is

{{filled after the final run}}

## 3. How to run it locally

{{filled and checked on a clean clone}}

## 4. How I used Claude Code

{{filled from docs/claude-code-log.md}}

## 5. Technologies, components and data

{{filled}}
