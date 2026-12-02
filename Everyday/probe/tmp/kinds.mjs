import fs from 'node:fs';
import path from 'node:path';
import { parseWorkbook, buildGraph, createOracle, auditWorkbook } from '../../core/index.js';
const dir = 'data/enron/errors';
const truth = JSON.parse(fs.readFileSync(path.join(dir, 'ground-truth.json'), 'utf8'));
const files = [...new Set(truth.map((t) => t.file).filter(Boolean))];
const kinds = {}; const sev = {};
for (const f of files) {
  const wb = parseWorkbook(fs.readFileSync(path.join(dir, f)), f);
  const g = buildGraph(wb); const o = createOracle(wb);
  for (const i of auditWorkbook(wb, g, o)) { kinds[i.kind] = (kinds[i.kind] || 0) + 1; sev[i.severity] = (sev[i.severity] || 0) + 1; }
  o.close();
}
console.log(kinds, sev);
