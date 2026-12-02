// Local replay of a saved run: honours the gaps between events (t), sped up, with a cap so a quiet minute does not stall the screen.
export function replay(events, onEvent, { speed = 6, maxGap = 700, onDone } = {}) {
  let i = 0, timer = null, stopped = false, prevT = 0;
  const finish = () => { if (stopped) return; stopped = true; clearTimeout(timer); onDone?.(); };
  const cancel = () => { stopped = true; clearTimeout(timer); };
  const deliver = (ev) => { try { onEvent(ev); } catch (e) { console.error(e); } };
  const step = () => {
    if (stopped) return;
    const ev = events[i++];
    if (typeof ev?.t === 'number') prevT = ev.t;
    deliver(ev);
    if (i >= events.length) return finish();
    const nt = typeof events[i]?.t === 'number' ? events[i].t : prevT;
    timer = setTimeout(step, Math.min(maxGap, Math.max(0, (nt - prevT) / speed)));
  };
  if (events.length) timer = setTimeout(step, 0); else stopped = true;
  return {
    stop: cancel,
    /** deliver everything that is left right now */
    skip() { if (stopped) return; clearTimeout(timer); while (i < events.length) deliver(events[i++]); finish(); },
    get done() { return stopped; },
  };
}
