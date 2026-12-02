// Applies the stored theme before first paint (CSP forbids inline scripts).
try { var t = localStorage.getItem("thaw-theme"); if (t === "light" || t === "dark") document.documentElement.dataset.theme = t; } catch (e) { /* private mode */ }
