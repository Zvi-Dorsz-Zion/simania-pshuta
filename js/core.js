// הליבה של "סימניה פשוטה": שמירה, הזזת סימנייה, מעבר למקום, תפריטים וסימון בספר.
// הקובץ משותף לדף התוסף ולמופע הרקע, ולכן אין בו שום נגיעה ב-DOM.
(function (root) {
  'use strict';

  const KEYS = { types: 'types', marks: 'marks', settings: 'settings' };
  const MAX_TYPES = 15; // הסרגל של אוצריא מקבל עד 20 פריטים בתפריט
  const MAX_NAME = 20;
  const WORDS_IN_MARK = 3;
  const MAX_SELECTION_MARK = 60;
  const RELOCATE_RADIUS = 25;
  const CHANNEL = 'simania-pshuta';
  const LETTERS = 'אבגדהוזחטיכלמנסעפצקרשת';

  // לכל צבע גוון לרקע בהיר וגוון לרקע כהה. צבע האותיות נקבע על ידי אוצריא.
  const PALETTE = [
    { id: 'green', name: 'ירוק', light: '#CDE8D0', dark: '#2F5E3D' },
    { id: 'blue', name: 'כחול', light: '#CFE2F7', dark: '#2C5280' },
    { id: 'orange', name: 'כתום', light: '#FBDDBF', dark: '#80501F' },
    { id: 'purple', name: 'סגול', light: '#E3D7F5', dark: '#5B4387' },
    { id: 'yellow', name: 'צהוב', light: '#F8EDB0', dark: '#695B17' },
    { id: 'rose', name: 'ורוד', light: '#F8D3DC', dark: '#813E53' },
    { id: 'teal', name: 'טורקיז', light: '#C4E8E6', dark: '#1F5F60' },
    { id: 'gray', name: 'אפור', light: '#DCDFE3', dark: '#50565E' },
  ];

  const DEFAULT_TYPES = [
    { id: 'learn', name: 'לימוד', color: 'green', review: false },
    { id: 'review-1', name: 'חזרה א׳', color: 'blue', review: true },
    { id: 'review-2', name: 'חזרה ב׳', color: 'orange', review: true },
  ];

  const DEFAULT_SETTINGS = { markInBook: true };

  // ── תקשורת עם אוצריא ────────────────────────────────────────────────

  async function call(method, payload) {
    const response = await root.Otzaria.call(method, payload || {});
    if (!response || response.success === false) {
      const info = (response && response.error) || {};
      const error = new Error(info.message || info.code || 'הקריאה נכשלה');
      error.code = info.code || '';
      throw error;
    }
    return response.data;
  }

  const quiet = (promise) => promise.catch(() => null);

  function notify(kind, message, extra) {
    const method = kind === 'error' ? 'ui.showError' : kind === 'info' ? 'ui.showMessage' : 'ui.showSuccess';
    return quiet(call(method, Object.assign({ message }, extra)));
  }

  // ── מצב שמור ────────────────────────────────────────────────────────

  // כשל בקריאה נזרק הלאה ואינו נחשב "ריק", כדי שלא נדרוס סימניות קיימות.
  async function loadState() {
    const types = await call('storage.get', { key: KEYS.types });
    const marks = await call('storage.get', { key: KEYS.marks });
    const settings = await call('storage.get', { key: KEYS.settings });
    return {
      types: Array.isArray(types) && types.length ? types : DEFAULT_TYPES.map((t) => ({ ...t })),
      marks: marks && typeof marks === 'object' && !Array.isArray(marks) ? marks : {},
      settings: { ...DEFAULT_SETTINGS, ...(settings || {}) },
    };
  }

  let queue = Promise.resolve();

  // כל שינוי קורא מחדש את המצב ורץ אחרי קודמו, כדי ששתי לחיצות מהירות לא ידרסו זו את זו.
  function mutate(change) {
    const run = queue.then(async () => {
      const state = await loadState();
      const before = {};
      for (const name of Object.keys(KEYS)) before[name] = JSON.stringify(state[name]);
      const result = await change(state);
      for (const name of Object.keys(KEYS)) {
        if (JSON.stringify(state[name]) !== before[name]) {
          await call('storage.set', { key: KEYS[name], value: state[name] });
        }
      }
      announce();
      return result;
    });
    queue = run.catch(() => {});
    return run;
  }

  // ── עדכון בין דף התוסף למופע הרקע ───────────────────────────────────

  let channel = null;
  const changeListeners = [];

  function announce() {
    for (const listener of changeListeners) listener();
    try {
      if (channel) channel.postMessage('changed');
    } catch (_) {
      // בלי ערוץ, מופע הרקע מתעדכן במעבר הבא בין ספרים.
    }
  }

  function onChange(listener) {
    changeListeners.push(listener);
    if (channel || typeof root.BroadcastChannel !== 'function') return;
    try {
      channel = new root.BroadcastChannel(CHANNEL);
      channel.onmessage = () => changeListeners.forEach((l) => l());
    } catch (_) {
      channel = null;
    }
  }

  // ── סוגי סימניות ────────────────────────────────────────────────────

  const typeById = (state, id) => state.types.find((t) => t.id === id) || null;
  const colorById = (id) => PALETTE.find((c) => c.id === id) || PALETTE[0];

  function cleanName(name) {
    return String(name || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
  }

  function freeColor(state) {
    const used = new Set(state.types.map((t) => t.color));
    return (PALETTE.find((c) => !used.has(c.id)) || PALETTE[state.types.length % PALETTE.length]).id;
  }

  function addType(state, { name, review }) {
    if (state.types.length >= MAX_TYPES) return null;
    let label = cleanName(name);
    if (!label) {
      const names = new Set(state.types.map((t) => t.name));
      const base = review ? 'חזרה' : 'סימנייה';
      const letter = [...LETTERS].find((l) => !names.has(`${base} ${l}׳`)) || String(state.types.length + 1);
      label = letter.length === 1 && LETTERS.includes(letter) ? `${base} ${letter}׳` : `${base} ${letter}`;
    }
    const ids = new Set(state.types.map((t) => t.id));
    let n = 1;
    while (ids.has(`${review ? 'review' : 'mark'}-${n}`)) n++;
    const type = { id: `${review ? 'review' : 'mark'}-${n}`, name: label, color: freeColor(state), review: !!review };
    // סימניות של סוג שנמחק בעבר לא יתחברו לסוג חדש שקיבל את אותו מזהה.
    dropMarksOfType(state, type.id);
    state.types.push(type);
    return type;
  }

  function dropMarksOfType(state, typeId) {
    for (const key of Object.keys(state.marks)) {
      if (state.marks[key].typeId === typeId) delete state.marks[key];
    }
  }

  function removeType(state, typeId) {
    if (state.types.length <= 1) return false;
    state.types = state.types.filter((t) => t.id !== typeId);
    dropMarksOfType(state, typeId);
    return true;
  }

  // ── זיהוי הספר והמקום ───────────────────────────────────────────────

  const pick = (...values) => values.find((v) => v !== undefined && v !== null && v !== '');

  function bookFrom(payload) {
    const p = payload || {};
    const s = p.selection || {};
    const title = pick(s.bookTitle, s.currentBook, p.currentBook, s.bookId, p.currentBookId);
    if (!title) return null;
    const book = {
      uid: pick(s.bookUid, p.bookUid) || null,
      id: pick(s.id, p.id, p.currentId) ?? null,
      type: pick(s.type, p.type, p.currentType) || null,
      source: pick(s.source, p.source, p.currentSource) || null,
      title: String(title),
    };
    return book;
  }

  const bookKey = (book) => book.uid || `${book.source || ''}:${book.type || ''}:${book.title}`;
  const markKey = (typeId, book) => `${typeId}|${bookKey(book)}`;

  function sameBook(a, b) {
    if (a.uid && b.uid) return a.uid === b.uid;
    if (a.id != null && b.id != null) return a.id === b.id && a.type === b.type && (a.source || '') === (b.source || '');
    return a.title === b.title && (!a.type || !b.type || a.type === b.type);
  }

  function findMark(state, typeId, book) {
    const key = Object.keys(state.marks).find(
      (k) => state.marks[k].typeId === typeId && sameBook(state.marks[k].book, book),
    );
    return key ? { key, mark: state.marks[key] } : null;
  }

  function placeFrom(payload) {
    const s = (payload && payload.selection) || {};
    // בבחירה של כמה פסקאות "עד כאן" הוא הפסקה האחרונה.
    const part = Array.isArray(s.sections) && s.sections.length ? s.sections[s.sections.length - 1] : s;
    const index = pick(s.pageNumber, part.sectionIndex, s.sectionIndex, payload.currentIndex);
    if (!Number.isInteger(index) || index < 0) return null;
    return {
      index,
      ref: pick(part.currentRef, s.currentRef, payload.currentRef) || '',
      selection: part.sourceRange || null,
    };
  }

  // ── טקסט הפסקה ──────────────────────────────────────────────────────

  const tidy = (text) => String(text || '').replace(/\u2060/g, '').replace(/\s+/g, ' ').trim();

  // טביעת אצבע לזיהוי הפסקה אחרי עדכון ספרייה: אותיות בלבד, בלי תגיות, ניקוד ופיסוק.
  function fingerprint(source) {
    return String(source || '')
      .replace(/<[^>]*>/g, '')
      .replace(/&[a-z#0-9]+;/gi, '')
      .replace(/[^א-תa-z0-9]/gi, '')
      .slice(0, 60);
  }

  const textBook = (book) => book.type !== 'pdf';

  const sectionArgs = (book, index) => {
    const args = { bookId: book.title, sectionIndex: index };
    if (book.uid) args.bookUid = book.uid;
    return args;
  };

  const readSource = (book, index) =>
    call('reader.getSectionTextMap', { ...sectionArgs(book, index), layer: 'source', limit: 1 });

  const readWords = (book, index) =>
    call('reader.getSectionTextMap', {
      ...sectionArgs(book, index),
      layer: 'rendered',
      includeWords: true,
      limit: (MAX_TYPES + 1) * WORDS_IN_MARK,
    });

  // עוגן אחד מתחילת המילה הראשונה ועד סוף האחרונה, מול הטקסט השמור.
  function joinWords(words, sourceText) {
    const first = words[0].sourceRange;
    const last = words[words.length - 1].sourceRange;
    const exactText = sourceText.slice(first.start.utf16, last.end.utf16);
    if (!exactText) return null;
    const range = {
      type: 'text-range-v1',
      schemaVersion: 1,
      layer: 'source',
      start: first.start,
      end: last.end,
      exactText,
      beforeText: first.beforeText,
      afterText: last.afterText,
      occurrenceIndexInSection: 0,
      occurrenceCountInSection: 1,
    };
    if (first.sourceTextHash) range.sourceTextHash = first.sourceTextHash;
    return range;
  }

  const overlaps = (a, b) => a.start.grapheme < b.end.grapheme && b.start.grapheme < a.end.grapheme;

  // כמה סימניות באותה פסקה מקבלות מילים שונות, כדי שכל הצבעים ייראו.
  function chooseRange(words, sourceText, taken) {
    const usable = (words || []).filter((w) => w.layer === 'rendered' && w.sourceRange);
    let fallback = null;
    for (let i = 0; i < usable.length; i += WORDS_IN_MARK) {
      const range = joinWords(usable.slice(i, i + WORDS_IN_MARK), sourceText);
      if (!range) continue;
      if (!fallback) fallback = range;
      if (!taken.some((other) => overlaps(range, other))) return range;
    }
    return fallback;
  }

  function takenRanges(state, book, index, exceptKey) {
    return Object.keys(state.marks)
      .filter((key) => key !== exceptKey)
      .map((key) => state.marks[key])
      .filter((mark) => mark.index === index && mark.range && sameBook(mark.book, book))
      .map((mark) => mark.range);
  }

  // פרטי הפסקה משפרים את הסימנייה, אבל כשל בקריאתם לא מונע את השמירה.
  async function describeSection(state, book, index, exceptKey, selection) {
    if (!textBook(book)) return {};
    const source = await quiet(readSource(book, index));
    const rendered = await quiet(readWords(book, index));
    const sourceText = (source && source.sourceText) || '';
    const taken = takenRanges(state, book, index, exceptKey);
    let range = null;
    if (selection && selection.layer === 'source' && selection.exactText && selection.exactText.length <= MAX_SELECTION_MARK) {
      range = selection;
    } else if (rendered && sourceText) {
      range = chooseRange(rendered.words, sourceText, taken);
    }
    return {
      range,
      ref: pick(source && source.currentRef, rendered && rendered.currentRef) || '',
      snippet: tidy(rendered && rendered.renderedText).slice(0, 90),
      probe: fingerprint(sourceText),
    };
  }

  // ── פעולות על סימניות ───────────────────────────────────────────────

  const position = (mark) => ({
    index: mark.index,
    ref: mark.ref,
    snippet: mark.snippet,
    probe: mark.probe,
    range: mark.range,
    updatedAt: mark.updatedAt,
  });

  function markHere(payload, typeId, now) {
    return mutate(async (state) => {
      const type = typeById(state, typeId);
      if (!type) return { status: 'no-type' };
      return placeMark(state, payload, type, now);
    });
  }

  // חזרה נוספת: סוג החזרה הראשון שעוד לא בשימוש בספר, ואם כולם בשימוש נוצר חדש.
  function startReview(payload, now) {
    return mutate(async (state) => {
      const book = bookFrom(payload);
      if (!book || !placeFrom(payload)) return { status: 'no-place' };
      let type = state.types.find((t) => t.review && !findMark(state, t.id, book));
      if (!type) type = addType(state, { review: true });
      if (!type) return { status: 'too-many' };
      return placeMark(state, payload, type, now);
    });
  }

  async function placeMark(state, payload, type, now) {
    const book = bookFrom(payload);
    const place = placeFrom(payload);
    if (!book || !place) return { status: 'no-place' };
    const existing = findMark(state, type.id, book);
    const key = existing ? existing.key : markKey(type.id, book);
    const details = await describeSection(state, book, place.index, key, place.selection);
    const previous = existing ? existing.mark : null;
    const mark = {
      typeId: type.id,
      book,
      index: place.index,
      ref: details.ref || place.ref,
      snippet: details.snippet || '',
      probe: details.probe || '',
      range: details.range || null,
      updatedAt: now || Date.now(),
      previous: previous && previous.index !== place.index ? position(previous) : (previous && previous.previous) || null,
    };
    state.marks[key] = mark;
    return { status: previous ? 'moved' : 'created', key, mark, type, before: previous };
  }

  // מחזיר סימנייה בדיוק למצב שהיה לפני הפעולה. before ריק = הסימנייה לא הייתה קיימת.
  function restore(key, before) {
    return mutate((state) => {
      if (before) {
        if (!typeById(state, before.typeId)) return { status: 'no-type' };
        state.marks[key] = before;
      } else {
        delete state.marks[key];
      }
      return { status: 'restored', mark: before || null };
    });
  }

  // "החזר למקום הקודם" מדף התוסף. לחיצה שנייה מחזירה קדימה.
  function stepBack(key) {
    return mutate((state) => {
      const mark = state.marks[key];
      if (!mark || !mark.previous) return { status: 'missing' };
      const current = position(mark);
      Object.assign(mark, mark.previous, { previous: current });
      return { status: 'restored', mark };
    });
  }

  function removeMark(key) {
    return mutate((state) => {
      const mark = state.marks[key];
      if (!mark) return { status: 'missing' };
      const type = typeById(state, mark.typeId);
      delete state.marks[key];
      return { status: 'removed', key, mark, type };
    });
  }

  // ── מעבר למקום ──────────────────────────────────────────────────────

  async function matchesAt(mark, index) {
    const section = await quiet(readSource(mark.book, index));
    if (!section) return null;
    return fingerprint(section.sourceText) === mark.probe;
  }

  // אחרי עדכון ספרייה השורות עלולות לזוז: מחפשים את אותה פסקה בסביבה הקרובה.
  async function locate(mark) {
    if (!textBook(mark.book) || !mark.probe) return { index: mark.index, sure: true };
    const here = await matchesAt(mark, mark.index);
    if (here !== false) return { index: mark.index, sure: true };
    for (let d = 1; d <= RELOCATE_RADIUS; d++) {
      for (const index of [mark.index - d, mark.index + d]) {
        if (index >= 0 && (await matchesAt(mark, index))) return { index, sure: true, shifted: true };
      }
    }
    return { index: mark.index, sure: false };
  }

  async function openAt(book, index) {
    const attempts = [];
    if (book.uid) attempts.push({ bookUid: book.uid });
    if (book.id != null) attempts.push({ id: book.id, type: book.type || undefined, source: book.source || undefined });
    attempts.push({ bookId: book.title, type: book.type || undefined });
    for (const identity of attempts) {
      const opened = await quiet(
        call('reader.openBook', { ...JSON.parse(JSON.stringify(identity)), index, navigateToPositionIfReused: true }),
      );
      if (opened === true) return true;
    }
    return false;
  }

  async function goTo(key) {
    const state = await loadState();
    const mark = state.marks[key];
    if (!mark) return { status: 'missing' };
    const found = await locate(mark);
    if (!(await openAt(mark.book, found.index))) return { status: 'not-found', mark };
    if (found.shifted) {
      await mutate(async (fresh) => {
        const current = fresh.marks[key];
        if (!current || current.index !== mark.index) return;
        const details = await describeSection(fresh, current.book, found.index, key, null);
        current.index = found.index;
        current.range = details.range || null;
        if (details.ref) current.ref = details.ref;
      });
    }
    return { status: found.sure ? 'opened' : 'opened-unsure', mark };
  }

  // ── סימון בתוך הספר ─────────────────────────────────────────────────

  function hash(text) {
    let a = 0x811c9dc5;
    let b = 0x1000193;
    for (let i = 0; i < text.length; i++) {
      a = Math.imul(a ^ text.charCodeAt(i), 0x01000193) >>> 0;
      b = Math.imul(b + text.charCodeAt(i), 0x85ebca6b) >>> 0;
      b = (b ^ (b >>> 13)) >>> 0;
    }
    return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
  }

  const highlightId = (key) => `sp-${hash(key)}`;

  function createPainter() {
    const drawn = new Map(); // מזהה סימון -> חתימה של מה שמצויר
    let running = Promise.resolve();

    async function paint(state, mode) {
      const wanted = new Map();
      if (state.settings.markInBook) {
        for (const [key, mark] of Object.entries(state.marks)) {
          const type = typeById(state, mark.typeId);
          if (!type || !mark.range) continue;
          const color = colorById(type.color)[mode === 'dark' ? 'dark' : 'light'];
          const request = {
            highlightId: highlightId(key),
            bookId: mark.book.title,
            sectionIndex: mark.index,
            range: mark.range,
            style: { backgroundColor: color, opacity: 1, borderRadius: 4, priority: 10 },
          };
          if (mark.book.uid) request.bookUid = mark.book.uid;
          wanted.set(request.highlightId, request);
        }
      }
      for (const id of [...drawn.keys()]) {
        if (wanted.has(id)) continue;
        await quiet(call('reader.clearHighlight', { highlightId: id }));
        drawn.delete(id);
      }
      let sent = 0;
      for (const [id, request] of wanted) {
        const signature = JSON.stringify(request);
        if (drawn.get(id) === signature) continue;
        // אוצריא מגבילה פרץ ל-50 קריאות; מפזרים כשיש הרבה סימניות.
        if (++sent % 30 === 0) await new Promise((resolve) => setTimeout(resolve, 400));
        if (await quiet(call('reader.setHighlight', request))) drawn.set(id, signature);
      }
    }

    return (state, mode) => {
      running = running.then(() => paint(state, mode)).catch(() => {});
      return running;
    };
  }

  // ── תפריטים ─────────────────────────────────────────────────────────

  function contextMenuItem(types) {
    return {
      id: 'simania-mark',
      type: 'submenu',
      title: 'למדתי עד כאן',
      icon: 'bookmark_24_regular',
      contexts: ['reader-book', 'reader-selection', 'reader-page-shape-selection', 'reader-pdf', 'reader-pdf-selection'],
      children: [
        ...types.map((type) => ({
          id: `mark-${type.id}`,
          title: type.name,
          icon: 'bookmark_24_regular',
          onClickEvent: 'simania.mark',
          param: type.id,
        })),
        { id: 'mark-separator', type: 'separator' },
        { id: 'mark-new-review', title: 'חזרה נוספת', icon: 'bookmark_add_24_regular', onClickEvent: 'simania.newReview' },
      ],
    };
  }

  const removeMenuItem = () => ({
    id: 'simania-remove',
    title: 'הסר את הסימנייה',
    icon: 'bookmark_off_24_regular',
    contexts: ['reader-highlight'],
    onClickEvent: 'simania.remove',
  });

  function toolbarItem(types) {
    return {
      id: 'simania-go',
      type: 'menu',
      title: 'סימניה פשוטה',
      icon: 'bookmark_multiple_24_regular',
      contexts: ['reader-text', 'reader-pdf'],
      children: [
        ...types.map((type) => ({
          id: `go-${type.id}`,
          title: `עבור אל: ${type.name}`,
          icon: 'bookmark_24_regular',
          onClickEvent: 'simania.go',
          param: type.id,
        })),
        { id: 'go-all', title: 'כל הסימניות', icon: 'list_24_regular', openPlugin: true },
      ],
    };
  }

  // עדכון הפריט שהוצהר במניפסט נשאר גם אחרי שהתוסף נכבה, ופריט שנרשם מהקוד נעלם איתו.
  // לכן רושמים מהקוד רק כשאין פריט מהמניפסט (בלי ההרשאה להוספת רכיבים).
  async function putItem(kind, item) {
    const { id, ...patch } = item;
    try {
      await call(`reader.update${kind}`, { id, patch });
    } catch (error) {
      if (!/not_found/.test(`${error.code} ${error.message}`)) throw error;
      await call(`reader.add${kind}`, item);
    }
  }

  function createMenus() {
    let current = '';
    return async (state, force) => {
      const signature = JSON.stringify(state.types.map((t) => [t.id, t.name]));
      if (signature === current && !force) return;
      current = signature;
      try {
        await putItem('ContextMenuItem', contextMenuItem(state.types));
        await putItem('ContextMenuItem', removeMenuItem());
        await putItem('ToolbarItem', toolbarItem(state.types));
      } catch (_) {
        current = ''; // ננסה שוב בעדכון הבא; עד אז מוצגים הפריטים מהמניפסט
      }
    };
  }

  // ── תגובה ללחיצות ───────────────────────────────────────────────────

  const where = (mark) => mark.ref || (mark.book.type === 'pdf' ? `עמוד ${mark.index}` : mark.book.title);

  function reportMark(result) {
    if (result.status === 'created' || result.status === 'moved') {
      const text = `${result.type.name}: ${where(result.mark)}`;
      return notify('success', `${text} · לחצו כאן לביטול`, {
        tapEvent: 'simania.undo',
        tapPayload: { key: result.key, before: result.before },
      });
    }
    if (result.status === 'too-many') return notify('error', `אפשר להגדיר עד ${MAX_TYPES} סוגי סימניות`);
    if (result.status === 'no-type') return notify('error', 'סוג הסימנייה הזה כבר לא קיים');
    return notify('error', 'לא הצלחתי לזהות את המקום בספר');
  }

  function reportGo(result) {
    if (result.status === 'opened') return null;
    if (result.status === 'opened-unsure') {
      return notify('info', 'הספר השתנה מאז הסימון, וייתכן שהמקום אינו מדויק');
    }
    if (result.status === 'not-found') return notify('error', `הספר "${result.mark.book.title}" לא נמצא בספרייה`);
    return notify('error', 'הסימנייה לא נמצאה');
  }

  async function goFromToolbar(payload) {
    const state = await loadState();
    const type = typeById(state, payload.param);
    const book = bookFrom(payload);
    if (!type) return notify('error', 'סוג הסימנייה הזה כבר לא קיים');
    const found = book && findMark(state, type.id, book);
    if (!found) return notify('info', `אין עדיין סימניית "${type.name}" בספר הזה`);
    return reportGo(await goTo(found.key));
  }

  async function removeFromBook(payload) {
    const clicked = ((payload.selection && payload.selection.clickedHighlights) || []).map((c) => c.highlightId);
    const state = await loadState();
    const key = Object.keys(state.marks).find((k) => clicked.includes(highlightId(k)));
    // התפריט מופיע גם על סימון של תוסף אחר, ואז אין מה להסיר.
    if (!key) return notify('info', 'הסימון הזה אינו של סימניה פשוטה');
    const result = await removeMark(key);
    if (result.status !== 'removed') return null;
    return notify('success', `סימניית "${result.type ? result.type.name : ''}" הוסרה · לחצו כאן לביטול`, {
      tapEvent: 'simania.undo',
      tapPayload: { key, before: result.mark },
    });
  }

  async function undo(payload) {
    const data = payload && payload.payload;
    if (!data || !data.key) return null;
    const result = await restore(data.key, data.before);
    return notify(result.status === 'restored' ? 'info' : 'error', result.status === 'restored' ? 'הפעולה בוטלה' : 'סוג הסימנייה הזה כבר לא קיים');
  }

  // הטיפול בלחיצות נרשם גם בדף וגם ברקע; אוצריא מוסרת כל לחיצה למופע אחד בלבד.
  function listenToClicks() {
    const handle = (event, action) =>
      root.Otzaria.on(event, (payload) => {
        Promise.resolve()
          .then(() => action(payload || {}))
          .catch(() => notify('error', 'הפעולה נכשלה, נסו שוב'));
      });
    handle('simania.mark', async (p) => reportMark(await markHere(p, p.param)));
    handle('simania.newReview', async (p) => reportMark(await startReview(p)));
    handle('simania.go', goFromToolbar);
    handle('simania.remove', removeFromBook);
    handle('simania.undo', undo);
  }

  // הסימון בספר שייך למופע אחד בלבד: הרקע, ובהיעדר הרשאת רקע דף התוסף (draw).
  // את התפריטים שני המופעים מעדכנים, כי הרקע עשוי להיות כבוי בזמן שינוי בהגדרות.
  function createPresence(draw = true) {
    const paint = createPainter();
    const menus = createMenus();
    let mode = 'light';
    let timer = null;
    let forceMenus = false;
    const refresh = async () => {
      const state = await loadState();
      const force = forceMenus;
      forceMenus = false;
      await menus(state, force);
      if (draw) await paint(state, mode);
    };
    return {
      refresh: () => quiet(refresh()),
      // resetMenus: אוצריא מחזירה את פריטי המניפסט כשמשנים משהו במסך התוספים.
      refreshSoon(resetMenus = false) {
        forceMenus = forceMenus || resetMenus;
        clearTimeout(timer);
        timer = setTimeout(() => quiet(refresh()), 300);
      },
      setMode(next) {
        mode = next === 'dark' ? 'dark' : 'light';
      },
    };
  }

  root.Simania = {
    PALETTE, MAX_TYPES, MAX_NAME,
    call, notify, loadState, mutate, onChange,
    typeById, colorById, cleanName, addType, removeType,
    markHere, startReview, stepBack, removeMark, restore, goTo, where,
    reportGo, listenToClicks, createPresence, highlightId, fingerprint,
    contextMenuItem, removeMenuItem, toolbarItem, DEFAULT_TYPES,
  };
})(typeof window !== 'undefined' ? window : globalThis);
