// Static check + isolated execution of model-written simulation code.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const RUNNER = fileURLToPath(new URL('./sandbox-runner.js', import.meta.url));

const DENY = [
  'require', 'import', 'process', 'globalThis', 'global', 'Function', 'eval', 'fetch', 'XMLHttpRequest',
  'WebSocket', 'constructor', '__proto__', 'prototype', 'setTimeout', 'setInterval', 'Date', 'Math.random',
  'Buffer', 'Reflect', 'Proxy', 'Atomics', 'SharedArrayBuffer', 'postMessage', 'self', 'window', 'document',
];

// Returns a list of problems; empty means the code may run.
export function staticCheck(code) {
  const problems = [];
  if (typeof code !== 'string' || !code.trim()) return ['No code was returned.'];
  if (code.length > 40000) problems.push('The code is longer than 40 000 characters.');
  if (!/function\s+simulate\s*\(/.test(code)) problems.push('There is no function named simulate.');
  const stripped = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '').replace(/(["'`])(?:\\.|(?!\1).)*\1/g, '""');
  for (const word of DENY) {
    const anywhere = ['constructor', '__proto__', 'prototype'].includes(word);
    const re = new RegExp(`(^|[^A-Za-z0-9_$${anywhere ? '' : '.'}])${word.replace('.', '\\.')}(?![A-Za-z0-9_$])`);
    if (re.test(stripped)) problems.push(`Uses \`${word}\`, which simulations may not touch.`);
  }
  // Embedded data: a literal array with many numbers means the curve was typed in, not computed.
  for (const m of stripped.matchAll(/\[([^\[\]]*)\]/g)) {
    const nums = m[1].match(/-?\d+(\.\d+)?(e-?\d+)?/gi) ?? [];
    if (nums.length > 12) { problems.push('Contains a literal array of more than 12 numbers; curves must come from the model, not typed-in data.'); break; }
  }
  return problems;
}

// Run simulate(p) for each params object in `runs`. Resolves to [{ok, result|error, ms}].
export function runSandboxed(code, runs, { timeoutMs = 8000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--permission', `--allow-fs-read=${RUNNER}`, '--max-old-space-size=256', RUNNER], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    let out = '';
    let err = '';
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('The simulation took too long and was stopped.')); }, timeoutMs);
    child.stdout.on('data', (d) => { out += d; if (out.length > 20e6) child.kill('SIGKILL'); });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => { clearTimeout(timer); reject(e); });
    child.on('close', () => {
      clearTimeout(timer);
      try {
        const parsed = JSON.parse(out);
        if (parsed.error) return reject(new Error(parsed.error));
        resolve(parsed.runs);
      } catch {
        reject(new Error(`The simulation crashed${err ? ': ' + err.split('\n').find((l) => l.trim()) : ''}.`));
      }
    });
    child.stdin.end(JSON.stringify({ code, runs }));
  });
}
