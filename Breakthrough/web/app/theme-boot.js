// Runs before the first paint so the saved theme never flashes. External file because the server's CSP forbids inline scripts.
try { var t = localStorage.getItem('coalmine-theme'); if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; } catch (e) { /* storage blocked: follow the system theme */ }
