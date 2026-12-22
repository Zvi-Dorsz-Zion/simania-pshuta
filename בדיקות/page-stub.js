// מפעיל את דף התוסף בדפדפן רגיל, עם נתוני דוגמה. ?dark, ?empty, ?nobg
(function () {
  const q = new URLSearchParams(location.search);
  const day = 86400000, now = Date.now();
  const mk = (typeId, uid, title, type, index, ref, snippet, ago, previous) => [`${typeId}|${uid}`, { typeId, book: { uid, id: 1, type, source: 'library', title }, index, ref, snippet, probe: '', range: null, updatedAt: now - ago * day, previous: previous || null }];
  const marks = q.has('empty') ? {} : Object.fromEntries([
    mk('learn', 'id:1', 'ברכות', 'text', 2, 'ברכות, דף ה עמוד א', 'אמר רבי לוי בר חמא אמר רבי שמעון בן לקיש לעולם ירגיז אדם', 0, { index: 1, ref: 'ברכות, דף ד עמוד ב', snippet: '', updatedAt: now - day }),
    mk('review-1', 'id:1', 'ברכות', 'text', 1, 'ברכות, דף ג עמוד א', 'קסבר רבי אליעזר שלש משמרות הוי הלילה', 1),
    mk('review-2', 'id:1', 'ברכות', 'text', 0, 'ברכות, דף ב עמוד א', 'מאימתי קורין את שמע בערבין', 12),
    mk('learn', 'id:2', 'שולחן ערוך, אורח חיים', 'text', 3, 'סימן א, סעיף ב', '', 40),
    mk('learn', 'id:3', 'ספר סרוק', 'pdf', 17, 'עמוד 17', '', 3),
  ]);
  window.Otzaria = window.createMock({ store: { marks }, books: [1, 2, 3].map((n) => ({ uid: `id:${n}`, id: n, type: n === 3 ? 'pdf' : 'text', title: ['ברכות', 'שולחן ערוך, אורח חיים', 'ספר סרוק'][n - 1], lines: ['מאימתי קורין', 'קסבר רבי', 'אמר רבי', 'סעיף'] })) });
  const dark = { primary: '#D0BCFF', onPrimary: '#381E72', secondaryContainer: '#4A4458', onSecondaryContainer: '#E8DEF8', surface: '#141218', onSurface: '#E6E0E9', onSurfaceVariant: '#CAC4D0', surfaceContainer: '#211F26', surfaceContainerHigh: '#2B2930', error: '#F2B8B5', onError: '#601410', outline: '#938F99', outlineVariant: '#49454F' };
  const light = { primary: '#8B5A2B', onPrimary: '#FFFFFF', secondaryContainer: '#F3DFC9', onSecondaryContainer: '#2B1708', surface: '#FFF8F4', onSurface: '#221A14', onSurfaceVariant: '#52443A', surfaceContainer: '#FAEBE0', surfaceContainerHigh: '#F4E5DA', error: '#BA1A1A', onError: '#FFFFFF', outline: '#847469', outlineVariant: '#D7C3B6' };
  const isDark = q.has('dark');
  addEventListener('load', () => setTimeout(() => Otzaria.emit('plugin.boot', { theme: { mode: isDark ? 'dark' : 'light', colorScheme: isDark ? dark : light, typography: { fontFamily: 'FrankRuhlCLM' } }, permissions: q.has('nobg') ? [] : ['app.run_on_startup', 'app.startup_contributions', 'app.background_keep_alive'] }), 50));
})();
