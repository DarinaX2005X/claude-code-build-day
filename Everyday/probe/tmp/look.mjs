import fs from 'node:fs';
import { parseWorkbook, buildGraph, createOracle, auditWorkbook, getCell } from '../../core/index.js';
const [file, sheet, ...cells] = process.argv.slice(2);
let wb;
try { wb = parseWorkbook(fs.readFileSync('data/enron/errors/' + file), file); } catch (e) { console.log('PARSE', e.stack); process.exit(); }
const g = buildGraph(wb);
let o; try { o = createOracle(wb); } catch (e) { console.log('ORACLE', e.stack.split('\n').slice(0,6).join('\n')); process.exit(); }
for (const c of cells) { const a = `${sheet}!${c}`; console.log(a, JSON.stringify(getCell(wb, a)), JSON.stringify(o.get(a)), 'deps', (g.dependents[a]||[]).slice(0,5)); }
const issues = auditWorkbook(wb, g, o);
for (const i of issues.filter(i => i.cells.some(c => c.startsWith(sheet + '!')))) console.log(i.kind, i.cells.slice(0,6).join(','), '|', i.evidence.slice(0, 200));
