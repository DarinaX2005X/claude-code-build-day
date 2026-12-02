// Applies the saved theme before first paint (external file: the page CSP forbids inline scripts).
try { var t = localStorage.getItem("thaw-theme"); if (t === "light" || t === "dark") document.documentElement.dataset.theme = t; } catch (e) { /* no storage */ }
