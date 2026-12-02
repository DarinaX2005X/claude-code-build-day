// Applies the stored theme before first paint (CSP forbids inline scripts).
try { var t = localStorage.getItem("thaw-theme"); if (t === "light" || t === "dark") document.documentElement.dataset.theme = t; } catch (e) { /* private mode */ }
// Starts the article request now, so it runs while the page's modules load.
try {
  var s = decodeURIComponent(location.pathname.split("/")[2] || "");
  if (/^[a-z0-9][a-z0-9-]{0,80}$/.test(s)) window.__thawArticle = fetch("/api/articles/" + encodeURIComponent(s), { headers: { accept: "application/json" } }).catch(function () { return null; });
} catch (e) { /* the module fetches it itself */ }
