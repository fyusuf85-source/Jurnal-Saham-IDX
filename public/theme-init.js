(function () {
  try {
    var stored = localStorage.getItem('jurnal-saham-theme');
    var dark =
      stored === 'dark' ||
      ((!stored || stored === 'system') &&
        window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (dark) document.documentElement.classList.add('dark');
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  } catch {
    /* preferensi tema tidak tersedia */
  }
})();
