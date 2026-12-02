// loads fonts and footage, then exposes renderAt(t) and EVENTS. ?t=12.3 renders one frame for preview.
(async () => {
  for (const f of ['400 100px IS', '700 100px IS', '400 100px JBM']) await document.fonts.load(f);
  await document.fonts.ready;
  for (const b of window.BUILDERS) b();
  await window.IMAGES_READY();
  window.renderAt = async t => window.renderFilm(t);
  window.EVENTS = E.EVENTS.slice().sort((a, b) => a.time - b.time);
  window.FILM_READY = true;
  const q = new URLSearchParams(location.search);
  if (q.has('t')) window.renderAt(+q.get('t'));
})();
