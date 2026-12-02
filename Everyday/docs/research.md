# Research: verified spreadsheet-to-program (need, evidence, competition)

Compiled 2026-12-02 from live web sources. Every number below has a URL. Anything not confirmed is marked **UNVERIFIED** or left out.

---

## 1. Spreadsheet error research

### Ray Panko, "What We Know About Spreadsheet Errors" (EuSpRIG 2000 version, "Spreadsheet Errors: What We Know. What We Think We Can Do")
- PDF: https://arxiv.org/pdf/0802.3457 (original page: http://panko.cba.hawaii.edu/ssr/Mypapers%5CEUSPRIG_2000.htm)
- Table 1, field audits of real organisational spreadsheets: **367 spreadsheets audited, 24% had errors overall**. But the older audits used weak methods. **Audits from 1997 on: 54 spreadsheets, 91% had errors.**
  - Coopers & Lybrand 1997: 23 sheets, 91% (counted only sheets off by at least 5%)
  - KPMG 1997: 22 sheets, 91%
  - Butler 2000: 7 sheets, 86%, CER 0.4%
- Panko's wording: the recent audits "found errors in at least 86% of the spreadsheets audited."
- **Cell error rate (CER)**: careful audits (Hicks 1995, Lukasik 1998) found **1.1%, 2.2% and 2.5%** of cells contained original errors. Butler 2000 found 0.38% for formula cells.
- Lab experiments (people building sheets from word problems with known answers): **51% of spreadsheets had errors**, even though most were only 25-50 cells. Whole-sheet CERs were at least 1-2%.
- Why this matters: with a CER of about 1-2%, any sheet with a few hundred formulas almost certainly has an error. Our product finds those errors by checking every result against an independent program.
- Note: the "88% of spreadsheets have errors" figure often seen in marketing (e.g. Pricefx) is **UNVERIFIED**. Panko's later update (https://arxiv.org/pdf/1602.02601) is the source to check. Cite 86%/91% from the 2000 paper instead.

### Confirmed money-losing spreadsheet errors
Wikipedia's "List of spreadsheet mistakes" (https://en.wikipedia.org/wiki/List_of_spreadsheet_mistakes) collects these cases with primary citations. The EuSpRIG horror-stories page (https://eusprig.org/research-info/horror-stories/) returned 403 to our fetcher, so we did not read it directly.

| Year | Who | Amount | What happened | Source |
|---|---|---|---|---|
| 2012 | JPMorgan Chase ("London Whale") | ~$6B trading loss (often cited as $6.2B) | The VaR model ran through Excel sheets filled by manual copy-paste. One step divided by the sum of two rates instead of their average, which understated risk. | Reuters: https://web.archive.org/web/20230329101258/https://www.reuters.com/article/jpmorgan-var-idUSL1E8GBKS920120511 ; Business Insider: https://www.businessinsider.in/finance/how-the-london-whale-debacle-is-partly-the-result-of-an-error-using-excel/articleshow/21358120.cms |
| 2003 | TransAlta | $24M (US) charge | A cut-and-paste error in a bidding spreadsheet led to buying hedging contracts at higher prices than intended. | The Register: https://www.theregister.com/2003/06/19/excel_snafu_costs_firm_24m/ |
| 1995 | Fidelity Magellan | $2.6B overstatement | A minus sign was dropped on a $1.3B net capital loss, so it was counted as a gain in the dividend estimate. Caught before payout. | RISKS Digest: https://catless.ncl.ac.uk/Risks/16.72.html#subj1 |
| 2013 | Reinhart & Rogoff "Growth in a Time of Debt" | Policy, not $ | An AVERAGE formula covered rows 30-44 instead of 30-49, leaving out Australia, Austria, Belgium, Canada and Denmark. The authors admitted the Excel error. Critique: Herndon, Ash & Pollin, PERI WP 322. | IEEE Spectrum: https://spectrum.ieee.org/it-hiccups-of-the-week-excel-spreadsheet-error-heard-around-the-world ; LSE: https://blogs.lse.ac.uk/politicsandpolicy/reinhart-rogoff-revisited-coding-errors-happen-the-greater-research-misconduct-was-in-not-making-the-data-openly-available-from-the-start |
| 2016 | Lazard (SolarCity / Tesla deal) | $400M undervaluation | Double-counting in a DCF analysis. | Reuters: https://www.reuters.com/article/business/solarcity-adviser-lazard-made-mistake-in-tesla-deal-analysis-idUSKCN11635H/ |

The JPMorgan case maps most directly to our product: a manual copy-paste chain plus one wrong formula, in a model the business depended on.

---

## 2. The Enron spreadsheet corpus

### Hermans & Murphy-Hill, "Enron's Spreadsheets and Related Emails: A Dataset and Analysis"
- **Venue:** ICSE 2015 (37th International Conference on Software Engineering), Florence, pp. 7-16. This is **ICSE, not MSR**. Murphy-Hill's *Fuse* corpus (249,376 spreadsheets) was the MSR 2015 paper. Source: NCSU news, https://news.ncsu.edu/2015/04/murphy-hill-spreadsheet-2015/
- Paper record: https://repository.tudelft.nl/record/uuid:00ac27d1-cab3-4d9b-b490-68fa24d85005
- **Counts** (Hermans' blog, https://felienne.com/archives/3634): 265,586 email attachments, of which 51,572 were Excel files, giving **16,189 unique spreadsheets (by MD5)**.
- **15,770 spreadsheets in the published corpus, 9,120 of them containing formulas**, as cited by Schmitz & Jannach 2016 (below).
- **24% of Enron spreadsheets with at least one formula contain an Excel error** (e.g. #REF!, #DIV/0!), per NCSU news. Also, 76% of spreadsheets use only the same 15 functions. About 10% of Enron emails sent or referred to spreadsheets.
- **Download:** http://figshare.com/articles/Enron_Spreadsheets_and_Emails/1221767 (from the blog). Paper/dataset record: https://figshare.com/articles/Enron_s_Spreadsheets_and_Related_Emails_A_Dataset_and_Analysis/1222882 (figshare returned 403 to our fetcher, so we could not see file sizes there).
- **License:** Hermans wrote "The whole set is creative commons, so do what you like." The exact CC variant was not visible in what we fetched, so check figshare before redistributing.
- Related: "Enron versus EUSES" (https://arxiv.org/abs/1503.04055). Data and R scripts: http://figshare.com/articles/Enron_versus_EUSES/1298994. Median of 128 formulas per spreadsheet, maximum 175,568.

### Enron error corpus: Schmitz & Jannach (TU Dortmund), not Schmitz & Hermans
- "Finding Errors in the Enron Spreadsheet Corpus", IEEE VL/HCC 2016. PDF: https://web-ainf.aau.at/pub/jannach/files/Conference_VL_HCC_2016.pdf
- Method: find two versions of the same spreadsheet in the emails where the later version fixes a formula. Manual inspection found **36 real formula errors** ("more than two dozen" in the abstract). For 19 of the 36, the email thread discussed the error.
- Error corpus: http://ls13-www.cs.tu-dortmund.de/homepage/spreadsheets/enron-errors.htm . Overview page: https://spreadsheets.sai.tugraz.at/?p=343
- **Demo use:** these are real business sheets with known, confirmed bugs and cell addresses. They make good ground truth for showing that our equivalence check flags an error in the sheet itself.

---

## 3. Real user quotes

**Honest limitation:** Reddit (reddit.com and old.reddit.com) blocked every fetch, and web search returned no Reddit threads for these queries. **We have no verified Reddit quotes and did not invent any.** All quotes below are from Hacker News and were read verbatim through the HN Algolia API (https://hn.algolia.com/api).

1. "The next evolved-over-multiple years large and complex spreadsheet tool that I inherit that has even a rudimentary test suite will be the first." ... "(often because the one person that understood what the original was doing has left.)"
   dragonwriter, 2014. https://news.ycombinator.com/item?id=7804885
2. "I've been tasked to rewrite a spreadsheet as a dedicated app." ... "the world runs on broken spreadsheets that are full of bugs and wrong assumptions."
   TacticalCoder, 2026. https://news.ycombinator.com/item?id=49286034
3. "Stuff is counted twice. Others not at all." (on data split across sheets by year; same comment)
   https://news.ycombinator.com/item?id=49286034
4. "the software developers are less likely to have time to fully understand the business logic in order to translate them accurately into code."
   mdluo, 2023, on turning insurance premium logic in Excel into APIs. https://news.ycombinator.com/item?id=34364393
5. "It sounds like VBA has allowed that team to build an advanced prototype of a quote generation web app. The next step seems to be to convert the Excel formulas and scripts into JS or Python. Quality assurance may be a hassle"
   rchaud, 2021. https://news.ycombinator.com/item?id=26391838
6. "you end up with \"RFP for Client A version 2 version C with input from Frank version 3.xlsx\""
   pnako, 2020, on spreadsheets passed around by email. https://news.ycombinator.com/item?id=22501807
7. "Simply taking an Excel workbook -- even data connected -- and using that as the requirements that drive an implementation would be extremely quick" ... "But that's never how such projects go."
   endorphone, 2017. https://news.ycombinator.com/item?id=15820010
8. "massive errors in their excel docs because of lack of formula control, input validation"
   HN comment 32349547. https://news.ycombinator.com/item?id=32349547

Demand signals beyond quotes:
- Show HN "Turn an Excel file into a web application" (Keikai, 2019) drew **386 points and 175 comments**. https://news.ycombinator.com/item?id=19968271
- Fiverr has dozens of gigs titled "convert excel calculator to online web app" or "excel pricing/quote calculator". People pay humans to hand-rewrite these sheets, e.g. https://fiverr.com/abdullahkhan97/convert-excel-to-online-web-calculator
- Vendor marketing (biased, not user quotes) describes the same single-owner pain: "There is usually one person who truly understands the spreadsheet." https://ablesoft.squarespace.com/whatsnew2/2025/pricing-feels-like-guesswork

Searches for these themes found **no verbatim quote**: "typed a number over a formula" and "SUM missed a new row". Only how-to articles and a Google Sheets add-on built to detect pasted-over formulas (https://workspace.google.com/marketplace/app/hardcoded_value_detector/64407160164). That the add-on exists at all is indirect evidence the problem is common.

---

## 4. How it's done today and what it costs

| Tool | What it does | Price (checked today) | Proves result = sheet? |
|---|---|---|---|
| **SpreadsheetWeb** https://spreadsheetweb.com/pricing | Uploads the workbook and runs it on their engine ("runs all 505 Excel functions") as a web app/API | Free; Basic $30/mo yearly ($36 monthly); Pro $100/mo yearly ($120 monthly); Enterprise "Call". Private cloud from $540/mo (https://spreadsheetweb.com/private-cloud-pricing/) | **No.** It runs a re-implementation of Excel. The pricing page makes no claim of verification against Excel. You still get no readable program and no audit of the sheet. |
| **SpreadsheetConverter** https://spreadsheetconverter.com/buy/pricelist | Compiles an Excel range into an HTML/JS page | Per-developer license, about $254 Standard / $494 Professional (HTML); figures vary across vendor pages | **No.** It is a converter, with no equivalence test reported. |
| **Microsoft Power Apps** https://www.microsoft.com/en-us/power-platform/products/power-apps/pricing | Low-code app builder; the logic is rebuilt in Power Fx | Premium $20/user/mo (yearly); $12/user/mo at a 2,000-seat minimum; Developer plan free | **No.** It requires a manual rebuild of the logic, with no link back to the sheet. |
| **Glide** https://www.glideapps.com/pricing | Builds apps on top of sheet data | Free; Basic $25/mo; Plus $50/mo; Pro $125/mo; Enterprise custom | **No.** It uses the sheet as a database. Calculation logic must be rebuilt in Glide. |
| **SheetDB** https://sheetdb.io/pricing | Google Sheets data as a REST API | Free (500 req/mo); about $29.99 / $49.99 / $129.99 per month tiers; Enterprise from $399.99 | **No.** It exposes data, not formulas or business logic. |
| **Freelancers** (Fiverr, see section 3) | Hand-rewrite the sheet into a JS calculator | Per gig | Ad hoc. Some sellers say they "test outputs against the original", but that is manual spot-checking. |
| **Coherent Spark** https://www.coherent.global/blog/turning-excel-into-business-software | Excel to API (enterprise, insurance) | Not published | Runs the sheet. Its own blog says custom rewrites are slow and the logic has changed by the time they ship. |

**Key gap:** every tool we found either (a) keeps running the opaque sheet on a clone of the Excel engine, or (b) makes you rebuild the logic by hand. **None of them generates a readable program, proves it equivalent on thousands of inputs, reports bugs in the source sheet with cell addresses, or diffs behaviour between sheet versions.** Even SpreadsheetWeb (a competitor) writes that a rewrite leaves two systems that can drift apart and that small bugs can be enormously costly: https://spreadsheetweb.com/why-never-vibe-code-excel-spreadsheet/ . That is exactly the risk our product addresses.

**One prompt in ChatGPT/Claude ("convert this Excel to Python"):** it produces plausible code in seconds, but:
- Nothing runs the original sheet as an oracle, so no one knows whether the outputs match. Typical silent failures include rounding (ROUND vs Python's banker's rounding), VLOOKUP approximate match, empty cells treated as 0, date serials, operator precedence, and hidden or hard-coded cells.
- It reads a pasted view of the sheet, often only values or a few formulas, not the full dependency graph.
- It cannot tell a bug in the sheet from a bug in the translation, so it either copies the sheet's errors silently or "fixes" them without saying so.
- Each new version of the sheet means a new, unrelated rewrite, with no behaviour diff.
- How-to guides (e.g. https://www.thebricks.com/resources/guide-how-to-convert-excel-into-web-application-using-chatgpt) show the workflow but do not cover verification.

---

## 5. Verdict

1. **The need is real and costly:** audits find errors in 86-91% of real spreadsheets (Panko), with roughly 1-2% of cells wrong. Errors in the JPMorgan, TransAlta, Fidelity and Lazard models cost or misstated $24M to $6B. 24% of Enron formula sheets show visible Excel errors.
2. **People already pay to move logic out of sheets:** SpreadsheetWeb at $30-$120/mo and private cloud from $540/mo, Power Apps at $20/user/mo, plus a market of Fiverr rewrite gigs. None of them verifies equivalence, so proven equivalence is an open gap we can own.
3. **Weak spot in our evidence:** we could not reach Reddit, so the user voice here comes from Hacker News (developers who inherit these sheets) rather than small-business owners. Validate with 3-5 real owners before claiming owner demand.
