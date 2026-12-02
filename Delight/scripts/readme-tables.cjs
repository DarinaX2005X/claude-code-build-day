// Fills the README result tables from data/eval.json and data/baseline.json.
// Usage: node scripts/readme-tables.cjs  (replaces EVAL_TABLE / BASELINE_TABLE markers, or the blocks between them)
const fs = require('fs');
const e = require('../data/eval.json');
const b = require('../data/baseline.json');
const pct = (v) => (v == null ? '–' : (v * 100).toFixed(1) + '%');

let t = `I ran the whole pipeline live on 8 real arXiv papers from different fields (${e.summary.runAt.slice(0, 10)}, Sonnet 5.5 for reading, digitizing and building, Haiku 5.5 for writing). The pipeline chose the figures itself. Error is the RMSE between the simulation at the paper's parameters and the points read off the printed figure, as a share of the y-axis span.\n\n| Paper | Field | Figure | Result | Error | Attempts |\n| --- | --- | --- | --- | --- | --- |\n`;
for (const p of e.papers) {
  const link = `[${p.id}](https://arxiv.org/abs/${p.id})`;
  if (!p.figures.length) { t += `| ${link} | ${p.field} | none | no plotted figure, said so | – | – |\n`; continue; }
  for (const f of p.figures) t += `| ${link} | ${p.field} | ${f.label} | ${f.status} | ${pct(f.worstNrmse)} | ${f.attempts} |\n`;
}
const s = e.summary;
t += `\n**${s.reproduced} of ${s.figures} figures reproduced, ${s.partial} partial, ${s.failed} failed.** On the first attempt only ${s.firstAttempt.reproduced} were reproduced; the rest came from the repair loop. The whole set cost $${s.totalUsd}; the median paper took ${Math.round(s.medianSeconds)} s. The failures are honest: the opinion-dynamics paper shows single random runs that another seed cannot match point by point, and the Kuramoto stability paper does not state its frequency distribution or seed. The results are in [data/eval.json](data/eval.json), and every attempt is in each saved run.\n\nThe reference points are themselves read off the figure by Claude, so a misreading could let a wrong figure pass. I checked the saved simulations against numbers that the papers state in their text, with no model involved:\n\n| Paper | Stated in the paper | The saved simulation gives |\n| --- | --- | --- |\n| 2407.07919, logistic map | λ(0.9) = −0.1055, λ(4) = 0.6932 | −0.110, 0.695 |\n| 2609.21904, SIR | discrete model peak about 83% on day 11 | 0.835 on day 11 |\n| 2102.02916, Kuramoto | analytic order parameter √(1−2/K) | 0.894 at K = 10 (√0.8 = 0.894) |\n| cond-mat/0001432, money | histogram height ≈ 15.5 at m ≈ 0 | 15.5 |\n`;

const bt = `Could a single prompt do the same? For each of the same 14 figures I gave Claude Sonnet 5.5 the whole PDF and one request: "Build an interactive JavaScript simulation that reproduces Figure N of this paper, with the paper's parameters as defaults", with the same code contract. Its code ran in the same sandbox and was compared with the same points ([scripts/baseline.js](scripts/baseline.js), [data/baseline.json](data/baseline.json)).\n\n| | Reproduced | Partial | Failed |\n| --- | --- | --- | --- |\n| One prompt | ${b.summary.onePrompt.reproduced} | ${b.summary.onePrompt.partial} | ${b.summary.onePrompt.failed} |\n| Thaw | ${b.summary.thaw.reproduced} | ${b.summary.thaw.partial} | ${b.summary.thaw.failed} |\n\nThe bigger difference is what the reader learns. A single prompt gives ${b.summary.figures} confident interactive figures, and nothing tells you that ${b.summary.onePrompt.failed} of them do not match the paper. Thaw marks every figure as reproduced, partial or failed, with the number.\n`;

let r = fs.readFileSync('README.md', 'utf8');
r = r.replace(/EVAL_TABLE|<!-- eval -->[\s\S]*?<!-- \/eval -->/, `<!-- eval -->\n${t}<!-- /eval -->`);
r = r.replace(/BASELINE_TABLE|<!-- baseline -->[\s\S]*?<!-- \/baseline -->/, `<!-- baseline -->\n${bt}<!-- /baseline -->`);
fs.writeFileSync('README.md', r);
console.log('README tables updated');
