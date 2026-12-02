// Adds each attempt's code to saved runs from their recorded model answers (trace.json),
// so a replay can draw failed attempts too. Safe to run more than once.
const fs = require('fs');
const path = require('path');
for (const slug of fs.readdirSync('data/runs')) {
  const dir = path.join('data/runs', slug);
  if (!fs.existsSync(path.join(dir, 'trace.json'))) continue;
  const a = JSON.parse(fs.readFileSync(path.join(dir, 'article.json'), 'utf8'));
  const trace = JSON.parse(fs.readFileSync(path.join(dir, 'trace.json'), 'utf8'));
  for (const f of a.figures) {
    for (const at of f.verification.attempts) {
      const t = trace.find((x) => x.stage === 'build' && x.figure === f.id && x.attempt === at.n);
      if (t) { at.code = t.data.code; at.params = t.data.params.map((p) => ({ key: p.key, paperValue: f.params.find((q) => q.key === p.key)?.paperValue ?? p.paperValue })); }
    }
  }
  fs.writeFileSync(path.join(dir, 'article.json'), JSON.stringify(a, null, 2));
  console.log(slug, a.figures.map((f) => f.verification.attempts.filter((x) => x.code).length + '/' + f.verification.attempts.length).join(' '));
}
