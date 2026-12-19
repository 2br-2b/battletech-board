// Classic script, loaded in <head>: sets the saved theme before first paint so there is no flash.
try {
  const saved = localStorage.getItem('btbrd.theme.v1');
  if (saved && /^[a-zA-Z]+$/.test(saved)) document.documentElement.dataset.theme = saved;
} catch { /* storage blocked; the default theme applies */ }
