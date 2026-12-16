// Sets light or dark before the page paints, so a dark-mode visitor does not see a white flash. The rest is in src/theme.ts.
try { var t = localStorage.getItem('tra-theme'); document.documentElement.dataset.theme = t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light'; } catch (e) { /* storage blocked: light */ }
