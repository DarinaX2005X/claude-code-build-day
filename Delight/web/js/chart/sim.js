// Runs model-written simulate(p, rng) code away from Thaw's origin.
// createSimulator(code) -> { run(params): Promise<result|null>, destroy() }
//  - the code runs in /sandbox.html inside <iframe sandbox="allow-scripts"> (opaque origin,
//    CSP connect-src 'none'), in a Worker made from a Blob, with the same seeded rng(seed)
//    helper as server/pipeline/sandbox-runner.js (mulberry32)
//  - 1.5 s watchdog in the sandbox: a run that hangs is stopped, the worker is recreated,
//    the promise rejects
//  - latest-wins: while a run is in flight only the newest params wait; a run that was
//    overtaken by newer params resolves with null (callers simply skip null)
//  - errors reject with an Error whose message is plain language

// The sandbox page is loaded once and given to each frame as srcdoc (some browsers block
// opaque-origin frames that load a URL). It carries its own CSP meta with connect-src 'none'.
let sandboxHTML = null;
const loadSandbox = () => (sandboxHTML ??= fetch("/sandbox.html", { credentials: "same-origin" })
  .then((r) => { if (!r.ok) throw new Error(`sandbox ${r.status}`); return r.text(); })
  .catch((e) => { sandboxHTML = null; throw e; }));

const PARENT_TIMEOUT_MS = 4000; // the sandbox itself answers within 1.5 s; this catches a dead frame

export function createSimulator(code) {
  let frame = null;
  let ready = false;
  let seq = 0;
  let inflight = null; // { id, resolve, reject, timer }
  let pending = null;  // { params, resolve, reject }
  let dead = false;
  let loadFailed = false;

  function makeFrame() {
    ready = false;
    frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("aria-hidden", "true");
    frame.setAttribute("tabindex", "-1");
    frame.title = "Simulation sandbox";
    // kept out of sight but not display:none (some browsers never load a display:none frame)
    Object.assign(frame.style, { position: "fixed", width: "1px", height: "1px", left: "-10px", top: "-10px", border: "0", opacity: "0", pointerEvents: "none" });
    const mine = frame;
    loadSandbox().then((html) => {
      if (dead || frame !== mine) return;
      mine.srcdoc = html;
      document.body.appendChild(mine);
    }, () => {
      if (dead || frame !== mine) return;
      loadFailed = true;
      if (pending) { pending.reject(new Error("The simulation sandbox could not be loaded. Reload the page to try again.")); pending = null; }
    });
  }

  function onMessage(ev) {
    if (!frame || ev.source !== frame.contentWindow) return;
    const d = ev.data || {};
    if (d.type === "ready") {
      ready = true;
      frame.contentWindow.postMessage({ type: "init", code: String(code || "") }, "*");
      next();
      return;
    }
    if (!inflight || d.id !== inflight.id) return;
    if (d.ok) finish(d.result, null);
    else finish(null, new Error(/^The /.test(d.error || "") ? d.error : `The simulation failed: ${d.error}`));
  }

  function finish(result, error) {
    const cur = inflight;
    inflight = null;
    if (cur) {
      clearTimeout(cur.timer);
      if (error) cur.reject(error); else cur.resolve(result);
    }
    next();
  }

  function next() {
    if (dead || inflight || !pending || !ready) return;
    const job = pending;
    pending = null;
    const id = ++seq;
    inflight = {
      id, resolve: job.resolve, reject: job.reject,
      timer: setTimeout(() => {
        // the sandbox frame stopped answering: replace it
        frame.remove();
        makeFrame();
        finish(null, new Error("The simulation stopped answering and was restarted."));
      }, PARENT_TIMEOUT_MS),
    };
    let params;
    try { params = JSON.parse(JSON.stringify(job.params || {})); } catch { params = {}; }
    frame.contentWindow.postMessage({ type: "run", id, params }, "*");
  }

  window.addEventListener("message", onMessage);
  makeFrame();

  return {
    run(params) {
      if (dead) return Promise.resolve(null);
      if (loadFailed) return Promise.reject(new Error("The simulation sandbox could not be loaded. Reload the page to try again."));
      return new Promise((resolve, reject) => {
        if (pending) pending.resolve(null); // overtaken by newer params
        pending = { params, resolve, reject };
        next();
      });
    },
    destroy() {
      if (dead) return;
      dead = true;
      window.removeEventListener("message", onMessage);
      if (pending) { pending.resolve(null); pending = null; }
      if (inflight) { clearTimeout(inflight.timer); inflight.resolve(null); inflight = null; }
      frame?.remove();
      frame = null;
    },
  };
}
