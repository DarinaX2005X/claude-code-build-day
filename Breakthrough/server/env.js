// Minimal .env loader (no dependencies). Real environment variables win over .env values.
// Never logs values: the API key must not reach any log line.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export function parseEnv(text) {
  const out = {};
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let value = m[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    } else {
      const hash = value.indexOf(' #');
      if (hash >= 0) value = value.slice(0, hash).trim();
    }
    out[m[1]] = value;
  }
  return out;
}

/** True only when the value looks like a real key (not empty, not the `sk-ant-...` placeholder). */
export function looksLikeKey(value) {
  if (typeof value !== 'string') return false;
  const v = value.trim();
  if (v.length < 20) return false;
  if (v.includes('...') || /^sk-ant-\.*$/.test(v) || /your|placeholder|xxxx/i.test(v)) return false;
  return true;
}

/** Load `<root>/.env` into process.env without overriding real env vars. Returns {hasKey, port, loadedFile}. */
export function loadEnv(root = ROOT, target = process.env) {
  let loadedFile = null;
  try {
    const parsed = parseEnv(readFileSync(join(root, '.env'), 'utf8'));
    for (const [k, v] of Object.entries(parsed)) {
      if (target[k] === undefined || target[k] === '') target[k] = v;
    }
    loadedFile = join(root, '.env');
  } catch {
    // no .env: fine, saved runs work without a key
  }
  const port = Number.parseInt(target.PORT ?? '', 10);
  return {
    hasKey: looksLikeKey(target.ANTHROPIC_API_KEY),
    port: Number.isInteger(port) && port >= 0 && port < 65536 ? port : 4317,
    loadedFile,
  };
}
