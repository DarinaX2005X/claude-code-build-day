// Entry point: `npm start` -> http://127.0.0.1:4317 (PORT env overrides).
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';
import { createServer } from './api.js';
import { loadEnv, ROOT } from './env.js';

/**
 * Build the engine facade from server/engine/*.js. A missing or broken module only disables the
 * functions it provides (saved runs keep working); the error is logged once at startup.
 */
export async function loadEngine(root = ROOT, log = console) {
  const dir = join(root, 'server', 'engine');
  const engine = {};
  const problems = [];
  async function mod(name) {
    const file = join(dir, name);
    if (!existsSync(file)) { problems.push(`${name} missing`); return {}; }
    try { return await import(pathToFileURL(file).href); } catch (err) { problems.push(`${name}: ${err.message}`); return {}; }
  }
  const pick = (m, ...names) => names.map((n) => m[n]).find((f) => typeof f === 'function');

  const config = await mod('config.js');
  const llm = await mod('llm.js');
  const swarm = await mod('swarm.js');
  const fixer = await mod('fixer.js');
  const regression = await mod('regression.js');
  const baselines = await mod('baselines.js');

  engine.validateConfig = pick(config, 'validateConfig');
  const createLlm = pick(llm, 'createLlm', 'createLLM');
  if (createLlm) engine.createLlm = (opts) => createLlm({ mode: 'live', ...opts });
  const models = llm.MODELS ?? llm.models ?? llm.DEFAULT_MODELS;
  if (models && typeof models === 'object') engine.models = models;
  engine.startSwarm = pick(swarm, 'startSwarm');
  engine.proposeFix = pick(fixer, 'proposeFix');
  engine.applyFix = pick(fixer, 'applyFix');
  engine.runRegression = pick(regression, 'runRegression');
  engine.runStaticList = pick(baselines, 'runStaticList');
  engine.runOneShot = pick(baselines, 'runOneShot');

  const missing = Object.entries(engine).filter(([, v]) => v === undefined).map(([k]) => k);
  if (problems.length || missing.length) {
    log.warn(`[coalmine] engine partly unavailable (${[...problems, ...missing.map((m) => `${m}() not exported`)].join('; ')}). Saved runs still work.`);
  }
  for (const k of missing) delete engine[k];
  return engine;
}

async function main() {
  const env = loadEnv(ROOT);
  const engine = await loadEngine(ROOT);
  const server = createServer({ engine, dataDir: join(ROOT, 'data'), webDir: join(ROOT, 'web'), env: { hasKey: env.hasKey } });

  process.on('unhandledRejection', (reason) => {
    console.error('[coalmine] unhandled rejection (server keeps running):', reason?.stack ?? reason);
  });
  process.on('uncaughtException', (err) => {
    console.error('[coalmine] uncaught exception (server keeps running):', err?.stack ?? err);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      const next = env.port + 1;
      console.error(`[coalmine] Port ${env.port} is busy. Start on another port: PORT=${next} npm start   (PowerShell: $env:PORT=${next}; npm start)`);
      process.exit(1);
    }
    console.error('[coalmine] server error:', err.message);
    process.exit(1);
  });

  server.listen(env.port, '127.0.0.1', () => {
    const { port } = server.address();
    console.log(`[coalmine] Open http://127.0.0.1:${port}  (${env.hasKey ? 'live runs enabled' : 'no API key: saved runs only; add ANTHROPIC_API_KEY to .env for live runs'})`);
  });

  let stopping = false;
  const stop = (signal) => {
    if (stopping) process.exit(1);
    stopping = true;
    console.log(`[coalmine] ${signal}: shutting down`);
    server.shutdown().then(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  };
  process.on('SIGINT', () => stop('SIGINT'));
  process.on('SIGTERM', () => stop('SIGTERM'));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((err) => {
    console.error('[coalmine] failed to start:', err?.stack ?? err);
    process.exit(1);
  });
}
