// Writes foot.js: index of captured footage (frame counts, fps, mouse paths) for film.js
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)); const FD = path.resolve(HERE, '..', 'footage');
const out = {};
for (const d of fs.existsSync(FD) ? fs.readdirSync(FD) : []) { const m = path.join(FD, d, 'meta.json'); if (fs.existsSync(m)) { const j = JSON.parse(fs.readFileSync(m)); out[d] = { n: j.n, fps: j.fps, mouse: j.mouse, down: j.down }; } }
fs.writeFileSync(path.join(HERE, 'foot.js'), 'window.FOOT=' + JSON.stringify(out) + ';\n'); console.log('foot.js', Object.keys(out).join(', '));
