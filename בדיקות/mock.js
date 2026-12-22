// אוצריא מדומה לבדיקות: אחסון, שני ספרים, ובדיקת עוגנים לפי הכללים שבקוד התוכנה.
(function (root) {
  const seg = new Intl.Segmenter('he', { granularity: 'grapheme' });
  const g = (t) => [...seg.segment(t)].map((s) => s.segment);
  const off = (t) => ({ grapheme: g(t).length, codePoint: [...t].length, utf16: t.length });
  const ctx = (t) => ({ raw: t, normalized: t, maxGraphemes: 30, actualGraphemes: g(t).length, truncatedAtBoundary: true });

  function check(cond, code) { if (!cond) { const e = new Error(code); e.code = code; throw e; } }

  root.createMock = function (opts = {}) {
    const store = new Map(Object.entries(opts.store || {}).map(([k, v]) => [k, JSON.stringify(v)]));
    const books = opts.books;
    const log = [], listeners = {}, highlights = new Map(), menus = new Map();
    const manifest = new Map((opts.manifest || []).map((item) => [item.id, item]));
    const find = (p) => books.find((b) => (p.bookUid ? b.uid === p.bookUid : p.id != null ? b.id === p.id && (!p.type || p.type === b.type) : b.title === p.bookId && (!p.type || p.type === b.type)));
    const words = (raw) => {
      // הטקסט המוצג = השמור בלי תגיות; מיפוי לפי מיקום תווים.
      const out = []; let rendered = ''; const map = [];
      for (let i = 0; i < raw.length;) { if (raw[i] === '<') { i = raw.indexOf('>', i) + 1; continue; } map.push(i); rendered += raw[i++]; }
      for (const m of rendered.matchAll(/[\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7א-ת]+/g)) {
        const s = map[m.index], e = map[m.index + m[0].length - 1] + 1;
        out.push({ layer: 'rendered', text: m[0], sourceRange: { type: 'text-range-v1', schemaVersion: 1, layer: 'source', sourceTextHash: 'a'.repeat(64), start: off(raw.slice(0, s)), end: off(raw.slice(0, e)), exactText: raw.slice(s, e), beforeText: ctx(g(raw.slice(0, s)).slice(-30).join('')), afterText: ctx(g(raw.slice(e)).slice(0, 30).join('')), occurrenceIndexInSection: 0, occurrenceCountInSection: 1 } });
      }
      return { out, rendered };
    };
    const api = {
      'storage.get': ({ key }) => { if (opts.failRead) check(false, 'error.internal'); return store.has(key) ? JSON.parse(store.get(key)) : null; },
      'storage.set': ({ key, value }) => { check(value != null, 'error.invalid_params'); store.set(key, JSON.stringify(value)); return true; },
      'reader.getSectionTextMap': (p) => {
        const b = find(p); check(b && b.lines && b.lines[p.sectionIndex] !== undefined, 'error.not_found');
        const raw = b.lines[p.sectionIndex], w = words(raw);
        const r = { currentRef: b.ref ? b.ref(p.sectionIndex) : null };
        if (p.layer === 'source') r.sourceText = raw; else r.renderedText = w.rendered;
        if (p.includeWords) r.words = w.out.slice(0, p.limit);
        return r;
      },
      'reader.setHighlight': (p) => {
        check(/^[A-Za-z0-9._-]{1,128}$/.test(p.highlightId), 'id');
        check(Object.keys(p).every((k) => ['highlightId', 'bookId', 'bookUid', 'sectionIndex', 'currentRef', 'range', 'style', 'metadata'].includes(k)), 'unknown field');
        const r = p.range, x = r.exactText;
        check(r.layer === 'source' && x && r.end.grapheme - r.start.grapheme === g(x).length && r.end.codePoint - r.start.codePoint === [...x].length && r.end.utf16 - r.start.utf16 === x.length, 'anchor offsets');
        for (const c of [r.beforeText, r.afterText]) check(g(c.raw).length === c.actualGraphemes && c.actualGraphemes <= c.maxGraphemes, 'context');
        highlights.set(p.highlightId, p); return p;
      },
      'reader.clearHighlight': ({ highlightId }) => { check(highlights.delete(highlightId), 'error.highlight_not_found'); return true; },
      'reader.addContextMenuItem': (p) => { check(p.children === undefined || p.children.length <= 30, 'children'); menus.set(p.id, p); return true; },
      'reader.addToolbarItem': (p) => { check(p.children.length <= 20 && new Set(p.children.map((c) => c.id)).size === p.children.length, 'children'); menus.set(p.id, p); return true; },
      ...Object.fromEntries(['ContextMenuItem', 'ToolbarItem'].map((kind) => [`reader.update${kind}`, ({ id, patch }) => {
        // כמו באוצריא: העדכון נכנס לפריט שהמופע רשם, ואחרת לפריט מהמניפסט.
        const target = menus.has(id) ? menus : manifest;
        check(target.has(id), 'error.not_found');
        target.set(id, { ...target.get(id), ...patch, id }); return true;
      }])),
      'reader.openBook': (p) => { const b = find(p); return !!b; },
      'ui.showSuccess': () => true, 'ui.showError': () => true, 'ui.showMessage': () => true,
    };
    const mock = {
      store, log, highlights, menus, manifest, books,
      call: async (method, payload) => {
        log.push([method, payload]);
        await new Promise((r) => setTimeout(r, 0));
        try { check(api[method], `error.unknown_method ${method}`); return { success: true, data: JSON.parse(JSON.stringify(api[method](JSON.parse(JSON.stringify(payload || {}))) ?? null)) }; }
        catch (e) { return { success: false, error: { code: e.code || 'error', message: e.message } }; }
      },
      on: (e, cb) => (listeners[e] ||= []).push(cb), off() {},
      emit: (e, d) => (listeners[e] || []).forEach((cb) => cb(d)),
    };
    return mock;
  };
})(typeof window !== 'undefined' ? window : globalThis);
