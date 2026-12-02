// Runs model-written simulate(p, rng) code in a dedicated Web Worker made from a Blob.
// createSimulator(code) -> { run(params): Promise<result|null>, destroy() }
//  - same seeded rng(seed) helper as server/pipeline/sandbox-runner.js (mulberry32)
//  - 1.5 s watchdog: a run that hangs is stopped, the worker is recreated, the promise rejects
//  - latest-wins: while a run is in flight only the newest params wait; a run that was
//    overtaken by newer params resolves with null (callers simply skip null)
//  - errors reject with an Error whose message is plain language

const RNG_SRC = `function rng(seed){ let a = (seed >>> 0) || 1; return function(){ a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }`;

const WATCHDOG_MS = 1500;

function workerSource(code) {
  // The model code is wrapped in a function whose parameters shadow the network and
  // messaging globals, and the real globals are removed before it loads.
  return `const __post = self.postMessage.bind(self);
const __on = self.addEventListener.bind(self);
for (const k of ["fetch","XMLHttpRequest","WebSocket","EventSource","importScripts","indexedDB","caches","BroadcastChannel","Worker","SharedWorker","navigator"]) {
  try { Object.defineProperty(self, k, { value: undefined, configurable: false, writable: false }); } catch (e) {}
}
${RNG_SRC}
let __sim = null, __loadError = null;
try {
  __sim = (function (self, globalThis, postMessage, addEventListener, onmessage, fetch, XMLHttpRequest, WebSocket, importScripts, close) {
${code}
;return typeof simulate === "function" ? simulate : null;
  })();
  if (!__sim) __loadError = "The code does not define simulate(p).";
} catch (e) { __loadError = "The code does not load: " + (e && e.message || e); }
__on("message", (ev) => {
  const { id, params } = ev.data;
  if (__loadError) { __post({ id, ok: false, error: __loadError }); return; }
  const t0 = performance.now();
  try {
    const r = __sim(params, rng);
    if (!r || !r.x || typeof r.series !== "object" || !r.series) throw new Error("simulate() must return {x: [...], series: {...}}.");
    const x = Array.from(r.x, Number);
    const series = {};
    for (const k of Object.keys(r.series)) series[k] = Array.from(r.series[k] || [], Number);
    __post({ id, ok: true, result: { x, series }, ms: performance.now() - t0 });
  } catch (e) {
    __post({ id, ok: false, error: String(e && e.message || e) });
  }
});
`;
}

export function createSimulator(code) {
  const url = URL.createObjectURL(new Blob([workerSource(String(code || ""))], { type: "text/javascript" }));
  let worker = null;
  let seq = 0;
  let inflight = null; // { id, resolve, reject, timer }
  let pending = null;  // { params, resolve, reject }
  let dead = false;
  let broken = null; // the code cannot load: every run rejects at once

  const spawn = () => {
    worker = new Worker(url);
    worker.onmessage = onMessage;
    worker.onerror = (e) => {
      e.preventDefault();
      broken = `The simulation code does not load: ${e.message || "syntax error"}`;
      finish(null, new Error(broken));
    };
    worker.onmessageerror = () => finish(null, new Error("The simulation returned data that could not be read."));
  };

  function finish(result, error) {
    const cur = inflight;
    inflight = null;
    if (cur) {
      clearTimeout(cur.timer);
      if (error) cur.reject(error); else cur.resolve(result);
    }
    next();
  }

  function onMessage(ev) {
    const d = ev.data || {};
    if (!inflight || d.id !== inflight.id) return;
    if (d.ok) finish(d.result, null);
    else finish(null, new Error(`The simulation failed: ${d.error}`));
  }

  function next() {
    if (dead || inflight || !pending) return;
    const job = pending;
    pending = null;
    if (broken) { job.reject(new Error(broken)); return; }
    const id = ++seq;
    inflight = {
      id, resolve: job.resolve, reject: job.reject,
      timer: setTimeout(() => {
        // hung: stop the worker, start a fresh one, report
        try { worker.terminate(); } catch { /* already gone */ }
        spawn();
        finish(null, new Error("The simulation took longer than 1.5 s and was stopped."));
      }, WATCHDOG_MS),
    };
    let params;
    try { params = JSON.parse(JSON.stringify(job.params || {})); } catch { params = {}; }
    worker.postMessage({ id, params });
  }

  spawn();

  return {
    run(params) {
      if (dead) return Promise.resolve(null);
      return new Promise((resolve, reject) => {
        if (pending) pending.resolve(null); // overtaken by newer params
        pending = { params, resolve, reject };
        next();
      });
    },
    destroy() {
      if (dead) return;
      dead = true;
      if (pending) { pending.resolve(null); pending = null; }
      if (inflight) { clearTimeout(inflight.timer); inflight.resolve(null); inflight = null; }
      try { worker.terminate(); } catch { /* gone */ }
      URL.revokeObjectURL(url);
    },
  };
}
