# Submission form (draft, refined with the product)

**Name:** _(from the design lead)_

**Description (first 300 characters show in the list):**
Upload the spreadsheet your prices or commissions depend on and get a form and an API for your team. Claude rewrites the sheet as a readable program, and code proves it gives the same answer as the sheet on 10,000 inputs and points to real errors in the sheet by cell address.

**Tags / technologies (≤10):** Claude Code, Claude Sonnet 5.5, Claude Haiku 5.5, spreadsheets, Excel, formula engine, HyperFormula, SheetJS, Node.js, equivalence testing

## Video script (draft, ≤2 min)

0–10 s. Track Everyday. "Your company's prices live in one spreadsheet only one person understands." The sheet morphs into a form; the proof field fills: "Matches the sheet on 10,000 inputs. 3 errors found in the original."
10–35 s. Live: open a real Enron pricing workbook (one click from the examples). Claude names the inputs and results and explains each formula block in plain words. The program appears with cell addresses in comments.
35–65 s. The proof runs: 10,000 inputs computed by a real formula engine and by the program. First draft (what a single chat prompt gives) matched X%; Claude repaired it from counterexamples; now 10,000 of 10,000.
65–85 s. Errors in the original: a number typed over a formula at F12, a total that skips the last row. Each with the cell, and how many quotes it changes.
85–105 s. The team form and the API call. A new version of the sheet is uploaded: "Total changed for 12% of cases, mostly above 500 units."
105–120 s. What Claude did vs what code checked; cost and time of the run.
