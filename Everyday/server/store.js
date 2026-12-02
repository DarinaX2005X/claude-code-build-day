// JSON-file store. Live runtime data: runs/live/ (git-ignored). Saved example runs: runs/saved/<slug>/run.json.
// Layout: runs/live/tools/<toolId>/tool.json, v<N>.json (Run), source-v<N>.<ext>, calculations.jsonl
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '..');

function safeId(id) { return /^[A-Za-z0-9_-]{1,80}$/.test(String(id || '')); }
export function newId(prefix = '') { return prefix + crypto.randomBytes(6).toString('base64url').replace(/[^A-Za-z0-9]/g, 'x'); }

function writeJsonAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 1));
  fs.renameSync(tmp, file);
}
function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

export function versionMeta(run) {
  return {
    version: run.version,
    createdAt: run.createdAt,
    fileName: run.workbookMeta?.fileName,
    status: run.status,
    statusLine: run.statusLine,
    source: run.source,
    proof: run.proof ? { matched: run.proof.matched, total: run.proof.total } : null,
    firstDraft: run.rounds?.[0] ? { matched: run.rounds[0].matched, total: run.rounds[0].total } : null,
    rounds: run.rounds?.length || 0,
    issues: run.issues?.length || 0,
    cost: run.cost,
    totalMs: run.timing?.totalMs,
    hasProgram: !!run.program,
    diffHeadline: run.diff?.headline,
  };
}

export function createStore({ liveDir = path.join(ROOT, 'runs', 'live'), savedDir = path.join(ROOT, 'runs', 'saved') } = {}) {
  const toolsDir = path.join(liveDir, 'tools');
  const toolDir = (id) => path.join(toolsDir, id);

  function getTool(id) {
    if (!safeId(id)) return null;
    return readJson(path.join(toolDir(id), 'tool.json'));
  }
  function saveTool(tool) { writeJsonAtomic(path.join(toolDir(tool.id), 'tool.json'), tool); return tool; }

  return {
    liveDir,
    savedDir,
    newId,

    createTool({ fileName, source = 'live', id } = {}) {
      const toolId = id || newId('t');
      const now = new Date().toISOString();
      const tool = { id: toolId, name: fileName ? fileName.replace(/\.[^.]+$/, '') : toolId, fileName, source, createdAt: now, updatedAt: now, versions: [], latestVersion: 0, pending: true };
      return saveTool(tool);
    },
    getTool,
    listTools() {
      let ids = [];
      try { ids = fs.readdirSync(toolsDir); } catch { return []; }
      return ids.map(getTool).filter(Boolean).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    },
    nextVersion(id) {
      const t = getTool(id);
      return t ? (t.latestVersion || 0) + 1 : 1;
    },
    saveSource(id, version, fileName, buffer) {
      if (!safeId(id)) throw new Error('bad tool id');
      const ext = (path.extname(fileName || '') || '.bin').toLowerCase().replace(/[^.a-z0-9]/g, '');
      const file = path.join(toolDir(id), `source-v${version}${ext}`);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, buffer);
      return file;
    },
    sourcePath(id, version) {
      if (!safeId(id)) return null;
      let files = [];
      try { files = fs.readdirSync(toolDir(id)); } catch { return null; }
      const f = files.find((x) => x.startsWith(`source-v${version}.`));
      return f ? path.join(toolDir(id), f) : null;
    },
    saveRun(run) {
      const id = run.toolId;
      if (!safeId(id)) throw new Error('bad tool id');
      writeJsonAtomic(path.join(toolDir(id), `v${run.version}.json`), run);
      const tool = getTool(id) || { id, createdAt: run.createdAt, versions: [], source: run.source || 'live' };
      tool.versions = (tool.versions || []).filter((v) => v.version !== run.version);
      tool.versions.push(versionMeta(run));
      tool.versions.sort((a, b) => a.version - b.version);
      tool.latestVersion = Math.max(...tool.versions.map((v) => v.version));
      const proved = tool.versions.filter((v) => v.status === 'proved');
      tool.latestProvedVersion = proved.length ? proved[proved.length - 1].version : null;
      if (run.spec?.title) tool.name = run.spec.title;
      tool.fileName = run.workbookMeta?.fileName || tool.fileName;
      tool.status = run.status;
      tool.updatedAt = new Date().toISOString();
      delete tool.pending;
      saveTool(tool);
      return tool;
    },
    markFailed(id, error) {
      const tool = getTool(id);
      if (!tool) return null;
      tool.lastError = error;
      if (!tool.versions?.length) { tool.failed = true; delete tool.pending; }
      tool.updatedAt = new Date().toISOString();
      return saveTool(tool);
    },
    getRun(id, version) {
      if (!safeId(id)) return null;
      const v = Number(version);
      if (!Number.isInteger(v) || v < 1) return null;
      return readJson(path.join(toolDir(id), `v${v}.json`));
    },
    latestRun(id, { withProgram = false } = {}) {
      const tool = getTool(id);
      if (!tool?.versions?.length) return null;
      for (let i = tool.versions.length - 1; i >= 0; i--) {
        const r = this.getRun(id, tool.versions[i].version);
        if (r && (!withProgram || r.program)) return r;
      }
      return null;
    },
    logCalculation(id, calc) {
      if (!safeId(id)) throw new Error('bad tool id');
      const file = path.join(toolDir(id), 'calculations.jsonl');
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.appendFileSync(file, `${JSON.stringify(calc)}\n`);
      return calc;
    },
    listCalculations(id, { limit = 200 } = {}) {
      if (!safeId(id)) return [];
      let text = '';
      try { text = fs.readFileSync(path.join(toolDir(id), 'calculations.jsonl'), 'utf8'); } catch { return []; }
      const rows = [];
      for (const line of text.split('\n')) { if (!line.trim()) continue; try { rows.push(JSON.parse(line)); } catch { /* skip */ } }
      return rows.reverse().slice(0, limit);
    },

    // ---------- saved example runs ----------
    listExamples() {
      let slugs = [];
      try { slugs = fs.readdirSync(savedDir); } catch { return []; }
      const out = [];
      for (const slug of slugs) {
        if (!safeId(slug)) continue;
        const run = readJson(path.join(savedDir, slug, 'run.json'));
        if (!run) continue;
        // a saved version pair tells its story from version 1 (the sheet with the error), fixed in a later version
        const first = Array.isArray(run.versions) && run.versions.length ? run.versions[0] : run;
        out.push({
          slug,
          versions: Array.isArray(run.versions) ? run.versions.length : 1,
          title: run.spec?.title || slug,
          summary: run.spec?.summary || '',
          fileName: run.workbookMeta?.fileName,
          status: run.status,
          statusLine: run.statusLine,
          proof: run.proof ? { matched: run.proof.matched, total: run.proof.total } : null,
          firstDraft: run.rounds?.[0] ? { matched: run.rounds[0].matched, total: run.rounds[0].total } : null,
          issues: first.issues?.length || 0,
          errors: (first.issues || []).filter((i) => i.verdict === 'error').length,
          intentional: first.intentional?.length || 0,
          createdAt: run.savedAt || run.createdAt,
          models: run.models,
          featured: run.featured || 0,
          cost: run.cost,
          totalMs: run.timing?.totalMs,
          inputs: run.spec?.inputs?.length || 0,
          outputs: run.spec?.outputs?.length || 0,
        });
      }
      return out.sort((a, b) => (b.featured - a.featured) || a.title.localeCompare(b.title));
    },
    openExample(slug) {
      if (!safeId(slug)) return null;
      const dir = path.join(savedDir, slug);
      const run = readJson(path.join(dir, 'run.json'));
      if (!run) return null;
      const toolId = `saved-${slug}`.slice(0, 80);
      const runFile = path.join(dir, 'run.json');
      const existing = getTool(toolId);
      let stale = false;
      if (existing) {
        try { stale = fs.statSync(runFile).mtimeMs > fs.statSync(path.join(toolDir(toolId), 'tool.json')).mtimeMs; } catch { /* keep */ }
        // a refreshed tool re-registers from the saved copy (the tool.json mtime is what we compare against)
      }
      if (!existing || stale) {
        const versions = Array.isArray(run.versions) ? run.versions : [run];
        this.createTool({ id: toolId, fileName: run.workbookMeta?.fileName, source: 'saved' });
        versions.forEach((r, i) => {
          this.saveRun({ ...r, toolId, version: r.version || i + 1, source: 'saved' });
        });
        // copy source files: v<N>.<ext> per version, or any single non-run file as version 1
        try {
          const files = fs.readdirSync(dir).filter((f) => f !== 'run.json' && !f.endsWith('.md'));
          const perVersion = files.filter((f) => /^v\d+\./i.test(f));
          if (perVersion.length) {
            for (const f of perVersion) this.saveSource(toolId, Number(f.match(/^v(\d+)\./i)[1]), f, fs.readFileSync(path.join(dir, f)));
          } else if (files[0]) this.saveSource(toolId, 1, files[0], fs.readFileSync(path.join(dir, files[0])));
        } catch { /* optional */ }
        const tool = getTool(toolId);
        tool.source = 'saved';
        tool.slug = slug;
        saveTool(tool);
      }

      return getTool(toolId);
    },
  };
}
