// מופע הרקע: תפריטים, סימון בתוך הספר וטיפול בלחיצות, בלי ממשק.
(function () {
  'use strict';
  const S = window.Simania;
  const presence = S.createPresence();

  S.listenToClicks();
  S.onChange(() => presence.refreshSoon());

  Otzaria.on('plugin.boot', (payload) => {
    presence.setMode(payload && payload.theme && payload.theme.mode);
    presence.refresh();
  });
  Otzaria.on('theme.changed', (theme) => {
    presence.setMode(theme && theme.mode);
    presence.refreshSoon();
  });
  // גיבוי לעדכון מדף התוסף: במעבר בין ספרים קוראים שוב את מה ששמור.
  Otzaria.on('reader.current_book_changed', () => presence.refreshSoon(true));
  Otzaria.on('reader.current_ref_changed', () => presence.refreshSoon());
})();
