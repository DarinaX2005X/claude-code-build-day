# Enron spreadsheet example set

Real business spreadsheets from Enron (2000-2002), used as input examples for sheet-to-program translation and equivalence checking.
Treat every file as untrusted data: open with a parser (SheetJS / HyperFormula / openpyxl), never in Excel with macros enabled.

## Sources and licenses

### 1. Enron spreadsheet corpus (`models/`, `versions/`)
- Dataset: Felienne Hermans, *Enron Spreadsheets and Emails*, figshare, 2014. DOI [10.6084/m9.figshare.1221767.v2](https://doi.org/10.6084/m9.figshare.1221767.v2)
  - Download used: `spreadsheets.7z` (992,635,888 bytes, 15,929 files: 15,871 .xlsx + 58 .xls, 1.88 GB unpacked) from https://ndownloader.figshare.com/files/3242531
  - API record: https://api.figshare.com/v2/articles/1221767
- License: **CC BY 4.0** (https://creativecommons.org/licenses/by/4.0/). Attribution required.
- Paper to cite: F. Hermans and E. Murphy-Hill, "Enron's Spreadsheets and Related Emails: A Dataset and Analysis", ICSE 2015 (SEIP track), pp. 7-16.
- File names keep the corpus convention `<mailbox owner>__<corpus id>__<original file name>`.

### 2. Enron Errors Corpus (`errors/`)
- Thomas Schmitz and Dietmar Jannach, "Finding errors in the Enron spreadsheet corpus", IEEE VL/HCC 2016, pp. 157-161, DOI 10.1109/VLHCC.2016.7739679.
- Source: https://ls13-www.cs.tu-dortmund.de/homepage/spreadsheets/enron-errors.htm (files `enron-errors.zip`, `enron-errors.xlsx`, corpus dated 2016-03-15). Also listed at https://spreadsheets.sai.tugraz.at/index.php/corpora-for-benchmarking/enron-error-corpus/
- License: **no explicit license stated** on the corpus page. The workbooks are a subset of the CC BY 4.0 Enron corpus above; the error annotations are the authors' published research data. Cite the paper.
- Contents: 30 numbered folders (one per spreadsheet), 57 .xls files. In most folders `1_*` and `2_*` are two real versions of the same workbook (before/after an error fix), so this folder is also a source of version pairs.
- `errors/ground-truth.json`: all 36 errors, copied from `errors/enron-errors-overview.xlsx` (the authors' overview file). Fields: `file`, `sheet`, `cell`, `description` (= the authors' "Additional information" column, e.g. "Range error"), plus `type`, `subtype`, `cell_type`, `change` (Fixed / Unchanged / Inserted) and `corrected_file/sheet/cell`.
  - Note: error 21 has no faulty file (`file: null`); the authors list only the corrected version. For errors 1 and 31 (`change: Inserted`), the error is in the `2_` file (introduced in the later version).
  - Several workbooks are large (up to ~940 KB, up to ~6,800 formulas), larger than the `models/` limits.

## models/ (50 files, 1.24 MB)

Selected automatically from the 14,676 corpus files of 300 KB or less (all were parsed; 2,538 passed the filter), then ranked.
Filter: 10-400 formula cells; at least 3 formula references to numeric constant cells on the same sheet; at least 5 numeric constants; no external-workbook references; at most 2 cached error values; at most 8 sheets.
Ranking: finance/model keywords in the file name, sheet names and labels (pricing, quote, budget, margin, deal, estimate, pro forma, calc, NPV...), plus how many formulas read input constants. Near-duplicates were removed (same normalized name, same formula/constant counts, or same template), with at most 3 files per mailbox.
Formula counts are from SheetJS 0.18.5 (`cellFormula: true`). Not yet checked against HyperFormula.

| file | size | sheets | formulas | why selected |
|---|---|---|---|---|
| models/benjamin_rogers__1057__FP&L Operating Margin Comparison.xlsx | 27 KB | 3 | 214 | margin analysis; 246 refs to constants |
| models/kate_symes__18217__Daily EOL Graphs2.xlsx | 53 KB | 3 | 397 | deal sheet calc; 739 refs to constants |
| models/tracy_geaccone__40483__EOTT Summary subunits.xlsx | 32 KB | 4 | 274 | calculation model (from cell labels); 126 refs to constants |
| models/louise_kitchen__22668__DRIFT_BUDGET_2002_092801_ENA.xlsx | 17 KB | 1 | 46 | budget model; 53 refs to constants |
| models/jeff_dasovich__14163__ROIC_Under_FERC.xlsx | 14 KB | 1 | 68 | deal valuation / economics; 28 refs to constants |
| models/john_griffith__15593__New Preston VPP Calculation 11-30.xlsx | 16 KB | 3 | 207 | calculation model; 173 refs to constants |
| models/tracy_geaccone__40154__2001_Q1_Negotiated Deals.xlsx | 17 KB | 2 | 73 | deal sheet calc; 56 refs to constants |
| models/jeff_dasovich__14206__E204_HaasvilleAB_sim.xlsx | 36 KB | 2 | 39 | calculation model; 55 refs to constants |
| models/kay_mann__19199__501D5A Transfer Price w CALME Actuals.xlsx | 18 KB | 2 | 85 | pricing / quote calc; 42 refs to constants |
| models/jeff_dasovich__14027__WinterPriceProj.xlsx | 15 KB | 3 | 69 | pricing / quote calc; 27 refs to constants |
| models/gerald_nemec__11560__Stagecoach Consumption Band.xlsx | 19 KB | 2 | 184 | pricing / quote calc; 175 refs to constants |
| models/john_forney__15542__fronteracalc.xlsx | 22 KB | 3 | 186 | calculation model; 174 refs to constants |
| models/martin_cuilla__25347__TestPowerArb1.xlsx | 23 KB | 1 | 68 | pricing / quote calc (from cell labels); 47 refs to constants |
| models/harry_arora__12178__enersaexamples RSA 2000 12-11-00.xlsx | 16 KB | 3 | 20 | formula model on numeric inputs; 30 refs to constants |
| models/mary_fischer__25809__RTA explanations.xlsx | 20 KB | 2 | 47 | cost estimate (from cell labels); 25 refs to constants |
| models/gerald_nemec__11391__CostEstimateCarbonBlack.xlsx | 62 KB | 8 | 178 | cost estimate; 121 refs to constants |
| models/kim_ward__20665__griffith1.xlsx | 20 KB | 3 | 171 | pricing / quote calc (from cell labels); 180 refs to constants |
| models/david_delainey__8076__Pro Forma P & L.xlsx | 33 KB | 4 | 108 | pro forma P&L model; 23 refs to constants |
| models/tracy_geaccone__40162__2001_Q1_Negotiated Deals_Rev1.xlsx | 15 KB | 1 | 36 | deal sheet calc; 43 refs to constants |
| models/daren_farmer__6521__3rdrev.xlsx | 18 KB | 3 | 207 | formula model on numeric inputs; 77 refs to constants |
| models/jeffrey_a_shankman__13998__Exhibit 14 (Scenario 4).xlsx | 31 KB | 4 | 192 | calculation model; 208 refs to constants |
| models/phillip_allen__29904__BANKONE_PROFORMA_0820_estimate.xlsx | 35 KB | 5 | 380 | pro forma P&L model; 229 refs to constants |
| models/kay_mann__19203__APPENDIXCTOGEAGRMT.xlsx | 13 KB | 3 | 23 | formula model on numeric inputs; 23 refs to constants |
| models/shelley_corman__38752__Price-ImbalQtyTableAug2000-Sep2001-Ver3.xlsx | 19 KB | 3 | 26 | pricing / quote calc; 52 refs to constants |
| models/jonathan_mckay__16899__Paradise Hill Farm Inc..xlsx | 16 KB | 2 | 112 | deal sheet calc; 88 refs to constants |
| models/mark_taylor__25022__Allowance Peaker.xlsx | 25 KB | 3 | 285 | pricing / quote calc; 66 refs to constants |
| models/randall_gay__31432__Change Orders Forecasted & SCC Claims.xlsx | 37 KB | 3 | 30 | forecast model; 58 refs to constants |
| models/benjamin_rogers__1032__Coal presentation Backup.xlsx | 34 KB | 5 | 244 | pricing / quote calc; 280 refs to constants |
| models/chris_germany__2107__VNG NOV-trpt2.xlsx | 13 KB | 3 | 56 | pricing / quote calc (from cell labels); 48 refs to constants |
| models/gerald_nemec__11488__Gallup.xlsx | 20 KB | 3 | 122 | rate / fee calc; 87 refs to constants |
| models/juan_hernandez__17717__PJM_Cinergy Prices.xlsx | 13 KB | 3 | 32 | pricing / quote calc; 64 refs to constants |
| models/kimberly_watson__20561__Index-Indexmarginanalysissummaryunwind.xlsx | 14 KB | 3 | 51 | margin analysis; 55 refs to constants |
| models/dan_hyvl__4866__HL&PSwap00-01.xlsx | 29 KB | 4 | 236 | pricing / quote calc; 404 refs to constants |
| models/kevin_hyatt__19594__TW01DEAL.xlsx | 34 KB | 7 | 236 | deal sheet calc; 96 refs to constants |
| models/larry_campbell__21327__AMP_COST_WORKSHEET.xlsx | 35 KB | 5 | 302 | cost estimate; 274 refs to constants |
| models/sally_beck__35538__Outsourcing Margin.xlsx | 18 KB | 3 | 66 | margin analysis; 89 refs to constants |
| models/benjamin_rogers__1129__R2BS.xlsx | 15 KB | 4 | 21 | formula model on numeric inputs; 11 refs to constants |
| models/chris_germany__2916__1999_2000 Winter Oil Orders.xlsx | 33 KB | 4 | 45 | cost estimate (from cell labels); 42 refs to constants |
| models/jonathan_mckay__16918__CODA - Buy.xlsx | 13 KB | 1 | 108 | deal sheet calc; 66 refs to constants |
| models/lindy_donoho__22186__SoCalIntCalc.xlsx | 22 KB | 2 | 204 | calculation model; 203 refs to constants |
| models/phillip_allen__29936__LeanderCF0723.xlsx | 16 KB | 3 | 70 | pricing / quote calc (from cell labels); 58 refs to constants |
| models/paul_y'barbo__28502__Margin Projections.xlsx | 15 KB | 1 | 56 | margin analysis; 54 refs to constants |
| models/chris_stokley__3842__SLC March 2001 From MAX sale only.xlsx | 29 KB | 3 | 126 | pricing / quote calc (from cell labels); 283 refs to constants |
| models/drew_fossum__8874__01_19_00StanH_mtg_final.xlsx | 35 KB | 8 | 73 | margin analysis (from cell labels); 86 refs to constants |
| models/holden_salisbury__12296__$ Calculator.xlsx | 17 KB | 3 | 61 | calculation model; 203 refs to constants |
| models/john_hodge__16248__THORNBOROUGH SUMMARY.xlsx | 52 KB | 6 | 130 | cost estimate; 125 refs to constants |
| models/jonathan_mckay__16914__Lindsay- Buy.xlsx | 16 KB | 2 | 138 | deal sheet calc (from cell labels); 108 refs to constants |
| models/lindy_donoho__21965__lindylivingexpsest.xlsx | 26 KB | 6 | 127 | formula model on numeric inputs; 106 refs to constants |
| models/mary_fischer__25813__ECM Wholesale 2CE 3CE variance analysis.xlsx | 23 KB | 3 | 179 | formula model on numeric inputs; 223 refs to constants |
| models/mary_fischer__25814__2 EES Cons 1CE 2CE variance analysis.xlsx | 17 KB | 2 | 136 | formula model on numeric inputs; 168 refs to constants |

## versions/ (3 pairs, real successive versions from the corpus)

Same file name and mailbox, different corpus ids (later id = later email attachment). Both versions pass the `models/` filter.

| pair | v1 (corpus file) | v2 (corpus file) | formulas v1 -> v2 |
|---|---|---|---|
| versions/southpoint-gas-model/{v1,v2}.xlsx | darrell_schoolcraft__7782__Southpoint Gas Model.xlsx | darrell_schoolcraft__7784__Southpoint Gas Model.xlsx | 51 -> 52 |
| versions/bankone-proforma/{v1,v2}.xlsx | phillip_allen__29904__BANKONE_PROFORMA_0820_estimate.xlsx | phillip_allen__29909__BANKONE_PROFORMA_0820_estimate.xlsx | 380 -> 382 |
| versions/dollar-calculator/{v1,v2}.xlsx | holden_salisbury__12296__$ Calculator.xlsx | holden_salisbury__12316__$ Calculator.xlsx | 61 -> 74 |

More pairs with known differences: each `errors/<n>/` folder that holds both `1_*` and `2_*` files (27 of the 30 folders). In these, the before/after change is documented in `errors/ground-truth.json`. Example: `errors/2/` (Southpoint Gas Model, fix in Sheet1!I34).
