// Runs model-written simulate() code. Started by sandbox.js as a separate Node process with the
// permission model on (no file writes, no child processes, no workers), inside a vm context with
// only Math and a seeded RNG, with a per-run timeout.
import vm from 'node:vm';

const RNG_SRC = `function rng(seed){ let a = (seed >>> 0) || 1; return function(){ a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }`;

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => { input += d; });
process.stdin.on('end', () => {
  const { code, runs } = JSON.parse(input);
  const out = [];
  const context = vm.createContext(Object.create(null), { codeGeneration: { strings: false, wasm: false } });
  try {
    vm.runInContext(`${RNG_SRC}\n${code}\n;globalThis.__sim = simulate; globalThis.__rng = rng;`, context, { timeout: 2000 });
  } catch (e) {
    process.stdout.write(JSON.stringify({ error: `The code does not load: ${String(e && e.message || e)}` }));
    return;
  }
  for (const p of runs) {
    const started = performance.now();
    try {
      context.__p = JSON.parse(JSON.stringify(p));
      const r = vm.runInContext('JSON.stringify(__sim(__p, __rng))', context, { timeout: 2000 });
      out.push({ ok: true, result: JSON.parse(r), ms: performance.now() - started });
    } catch (e) {
      out.push({ ok: false, error: String(e && e.message || e), ms: performance.now() - started });
    }
  }
  process.stdout.write(JSON.stringify({ runs: out }));
});
