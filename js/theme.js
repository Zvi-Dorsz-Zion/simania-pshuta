// מעביר את ערכת הנושא של אוצריא למשתני CSS. ערכים שלא נשלחו נשארים כמו ב-:root.
(function () {
  'use strict';
  const dashed = (key) => key.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());

  window.applyTheme = function (theme) {
    if (!theme || !theme.colorScheme || !theme.colorScheme.primary) return;
    const style = document.documentElement.style;
    const set = (name, value) => {
      if (value === undefined || value === null || value === '') style.removeProperty(name);
      else style.setProperty(name, String(value));
    };
    for (const [key, value] of Object.entries(theme.colorScheme)) set('--color-' + dashed(key), value);

    const surfaces = theme.surfaces || {};
    set('--surface-panel', surfaces.panel);
    set('--surface-card', surfaces.card);
    set('--surface-top-bar', surfaces.topBar);
    set('--surface-region-border', surfaces.regionBorder);

    const density = theme.density || {};
    set('--top-bar-height', density.topBarHeight != null ? density.topBarHeight + 'px' : null);
    set('--field-height', density.fieldHeight != null ? density.fieldHeight + 'px' : null);

    const type = theme.typography || {};
    set('--font-ui', type.uiFont || (type.uiFontFamily ? `'${type.uiFontFamily}', system-ui, sans-serif` : null));
    set('--font-main', type.fontFamily ? `'${type.fontFamily}', 'David', serif` : null);

    const mode = theme.mode === 'dark' ? 'dark' : 'light';
    style.colorScheme = mode;
    document.documentElement.dataset.themeMode = mode;
  };
})();
