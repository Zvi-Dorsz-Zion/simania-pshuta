// דף התוסף: רשימת הספרים שאוחזים בהם, והגדרות.
(function () {
  'use strict';
  const S = window.Simania;
  const $ = (id) => document.getElementById(id);
  const SVG = 'http://www.w3.org/2000/svg';

  let state = null;
  let mode = 'light';
  let presence = null;

  // ── עזרים ───────────────────────────────────────────────────────────

  function el(tag, props, ...children) {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(props || {})) {
      if (name === 'class') node.className = value;
      else if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
      else if (value !== null && value !== undefined) node.setAttribute(name, value);
    }
    node.append(...children.filter((child) => child !== null && child !== undefined));
    return node;
  }

  function icon(name) {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(SVG, 'use');
    use.setAttribute('href', `#i-${name}`);
    svg.append(use);
    return svg;
  }

  const iconButton = (name, label, onclick) =>
    el('button', { type: 'button', class: 'btn btn-icon', 'aria-label': label, title: label, onclick }, icon(name));

  function paintColor(node, colorId) {
    node.style.setProperty('--mark-color', S.colorById(colorId)[mode]);
    node.style.setProperty('--mark-ink', mode === 'dark' ? '#FFFFFF' : '#1F1F1F');
    return node;
  }

  const failed = () => S.notify('error', 'הפעולה נכשלה, נסו שוב');
  const act = (work) => () => Promise.resolve().then(work).catch(failed);

  // ── תאריך עברי ──────────────────────────────────────────────────────

  function gematria(number) {
    const units = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'];
    const tens = ['', 'י', 'כ', 'ל'];
    const text = number === 15 ? 'טו' : number === 16 ? 'טז' : tens[Math.floor(number / 10)] + units[number % 10];
    return text.length > 1 ? `${text.slice(0, -1)}״${text.slice(-1)}` : `${text}׳`;
  }

  function dateLabel(time) {
    const day = (value) => new Date(value).setHours(0, 0, 0, 0);
    const days = Math.round((day(Date.now()) - day(time)) / 86400000);
    if (days === 0) return 'היום';
    if (days === 1) return 'אתמול';
    const parts = new Intl.DateTimeFormat('he-u-ca-hebrew-nu-latn', { day: 'numeric', month: 'long' }).formatToParts(time);
    const part = (type) => (parts.find((p) => p.type === type) || {}).value || '';
    return `${gematria(Number(part('day')))} ב${part('month')}`;
  }

  // ── רשימת הסימניות ──────────────────────────────────────────────────

  function groupByBook() {
    const books = new Map();
    for (const [key, mark] of Object.entries(state.marks)) {
      const type = S.typeById(state, mark.typeId);
      if (!type) continue;
      const id = mark.book.uid || `${mark.book.type}:${mark.book.title}`;
      if (!books.has(id)) books.set(id, { title: mark.book.title, pdf: mark.book.type === 'pdf', latest: 0, marks: [] });
      const book = books.get(id);
      book.latest = Math.max(book.latest, mark.updatedAt);
      book.marks.push({ key, mark, type, order: state.types.indexOf(type) });
    }
    const list = [...books.values()].sort((a, b) => b.latest - a.latest);
    list.forEach((book) => book.marks.sort((a, b) => a.order - b.order));
    return list;
  }

  function markRow({ key, mark, type }) {
    const place = S.where(mark);
    return el(
      'div',
      { class: 'mark' },
      el(
        'button',
        { type: 'button', class: 'open', title: 'פתיחת הספר במקום', onclick: act(async () => S.reportGo(await S.goTo(key))) },
        paintColor(el('span', { class: 'tag' }, type.name), type.color),
        el(
          'span',
          { class: 'place' },
          el('span', { class: 'place-ref' }, place),
          mark.snippet ? el('span', { class: 'place-text' }, mark.snippet) : null,
        ),
        el('span', { class: 'date' }, dateLabel(mark.updatedAt)),
      ),
      mark.previous
        ? iconButton('undo', `החזרה למקום הקודם: ${S.where({ ...mark, ...mark.previous })}`, act(() => S.stepBack(key)))
        : null,
      iconButton('delete', `הסרת סימניית ${type.name}`, act(() => removeWithUndo(key))),
    );
  }

  async function removeWithUndo(key) {
    const result = await S.removeMark(key);
    if (result.status !== 'removed') return;
    S.notify('success', `סימניית "${result.type ? result.type.name : ''}" הוסרה · לחצו כאן לביטול`, {
      tapEvent: 'simania.undo',
      tapPayload: { key, before: result.mark },
    });
  }

  function message(title, body, action) {
    return el('div', { class: 'state' }, icon('bookmark'), el('h2', {}, title), el('p', {}, body), action || null);
  }

  function renderList() {
    const books = groupByBook();
    $('list').replaceChildren(
      ...(books.length
        ? books.map((book) =>
            el('section', { class: 'book' }, el('h2', {}, book.title + (book.pdf ? ' (PDF)' : '')), ...book.marks.map(markRow)),
          )
        : [message('עדיין אין סימניות', 'בתוך ספר, לחצו לחיצה ימנית על הפסקה ובחרו "למדתי עד כאן".')]),
    );
  }

  // ── הגדרות ──────────────────────────────────────────────────────────

  let shownTypes = '';
  const typesSignature = () => JSON.stringify([state.types, mode]);

  function typeRow(type) {
    const input = el('input', { class: 'input', type: 'text', maxlength: S.MAX_NAME, value: type.name, 'aria-label': 'שם הסימנייה' });
    input.addEventListener('change', act(async () => {
      const name = S.cleanName(input.value);
      if (!name) {
        input.value = type.name;
        return;
      }
      // השם כבר מוצג בשדה. בלי ציור מחדש, הלחיצה שסיימה את ההקלדה לא תלך לאיבוד.
      input.value = name;
      const current = S.typeById(state, type.id);
      if (current) current.name = name;
      shownTypes = typesSignature();
      await S.mutate((fresh) => {
        const target = S.typeById(fresh, type.id);
        if (target) target.name = name;
      });
    }));

    const swatches = el('div', { class: 'swatches', role: 'radiogroup', 'aria-label': `צבע של ${type.name}` });
    for (const color of S.PALETTE) {
      const chosen = color.id === type.color;
      swatches.append(
        paintColor(
          el(
            'button',
            {
              type: 'button', class: 'swatch', role: 'radio', title: color.name,
              'aria-label': color.name, 'aria-checked': String(chosen), 'data-focus': `${type.id}:${color.id}`,
              onclick: act(() => S.mutate((fresh) => {
                const target = S.typeById(fresh, type.id);
                if (target) target.color = color.id;
              })),
            },
            icon('check'),
          ),
          color.id,
        ),
      );
    }

    return el(
      'div',
      { class: 'type' },
      el(
        'div',
        { class: 'type-head' },
        input,
        state.types.length > 1 ? iconButton('delete', `מחיקת הסוג ${type.name}`, act(() => deleteType(type))) : null,
      ),
      swatches,
    );
  }

  async function deleteType(row) {
    const type = S.typeById(state, row.id) || row;
    const count = Object.values(state.marks).filter((mark) => mark.typeId === type.id).length;
    if (count) {
      const body = count === 1 ? 'יימחק גם המקום ששמור בספר אחד.' : `יימחקו גם המקומות השמורים ב-${count} ספרים.`;
      if (!(await confirmDelete(`למחוק את "${type.name}"?`, body))) return;
    }
    await S.mutate((fresh) => S.removeType(fresh, type.id));
  }

  function confirmDelete(title, body) {
    const dialog = $('confirm');
    $('confirm-title').textContent = title;
    $('confirm-body').textContent = body;
    return new Promise((resolve) => {
      dialog.returnValue = '';
      dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), { once: true });
      dialog.showModal();
      $('confirm-cancel').focus();
    });
  }

  function renderSettings() {
    $('mark-in-book').checked = state.settings.markInBook;
    if (typesSignature() === shownTypes) return;
    shownTypes = typesSignature();
    // הציור מחדש לא יעביר את המיקוד של מי שעובד במקלדת.
    const focused = document.activeElement && document.activeElement.getAttribute('data-focus');
    $('types').replaceChildren(...state.types.map(typeRow));
    const full = state.types.length >= S.MAX_TYPES;
    $('add-review').hidden = full;
    $('add-type').hidden = full;
    if (focused) {
      const target = $('types').querySelector(`[data-focus="${focused}"]`);
      if (target) target.focus();
    }
  }

  function toggleSettings(open) {
    $('settings').hidden = !open;
    $('scrim').hidden = !open;
    $(open ? 'close-settings' : 'open-settings').focus();
  }

  const addType = (review) => act(async () => {
    await S.mutate((fresh) => S.addType(fresh, { review }));
    await rendering;
    const rows = $('types').querySelectorAll('.input');
    const last = rows[rows.length - 1];
    if (last) {
      last.scrollIntoView({ block: 'center' });
      last.focus();
      last.select();
    }
  });

  // ── טעינה וחיבור ────────────────────────────────────────────────────

  async function render() {
    try {
      state = await S.loadState();
    } catch (_) {
      const retry = el('button', { type: 'button', class: 'btn', onclick: () => render() }, 'נסו שוב');
      $('list').replaceChildren(message('הטעינה נכשלה', 'לא הצלחתי לקרוא את הסימניות השמורות.', retry));
      return;
    }
    renderList();
    renderSettings();
  }

  let rendering = Promise.resolve();
  const refresh = () => {
    rendering = rendering.then(render);
    if (presence) presence.refreshSoon();
    return rendering;
  };

  $('open-settings').addEventListener('click', () => toggleSettings(true));
  $('close-settings').addEventListener('click', () => toggleSettings(false));
  $('scrim').addEventListener('click', () => toggleSettings(false));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !$('settings').hidden && !$('confirm').open) toggleSettings(false);
  });
  $('confirm-cancel').addEventListener('click', () => $('confirm').close(''));
  $('confirm-ok').addEventListener('click', () => $('confirm').close('ok'));
  $('add-review').addEventListener('click', addType(true));
  $('add-type').addEventListener('click', addType(false));
  $('mark-in-book').addEventListener('change', (event) => {
    const checked = event.target.checked;
    S.mutate((fresh) => { fresh.settings.markInBook = checked; }).catch(failed);
  });

  S.listenToClicks();

  function useTheme(theme) {
    if (!theme) return;
    mode = theme.mode === 'dark' ? 'dark' : 'light';
    window.applyTheme(theme);
    if (presence) presence.setMode(mode);
  }

  Otzaria.on('plugin.boot', (payload) => {
    const permissions = (payload && payload.permissions) || [];
    const hasBackground = permissions.includes('app.run_on_startup') && permissions.includes('app.startup_contributions');
    presence = S.createPresence(!hasBackground);
    $('background-note').hidden = hasBackground;
    useTheme(payload && payload.theme);
    S.onChange(refresh);
    refresh();
  });
  Otzaria.on('theme.changed', (theme) => {
    useTheme(theme);
    refresh();
  });
  Otzaria.on('plugin.resumed', refresh);
})();
