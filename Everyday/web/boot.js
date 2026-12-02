// Blocking theme bootstrap: runs before the first paint so the page opens in the saved theme.
try { var t = localStorage.getItem('tieout-theme'); if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; } catch (e) { /* storage blocked */ }
