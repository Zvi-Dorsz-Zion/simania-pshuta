const test = require('node:test'); const assert = require('node:assert');
require('./mock.js'); require('../js/core.js');
const S = globalThis.Simania;
const wait = (ms = 700) => new Promise((r) => setTimeout(r, ms));
const lines = () => ['<h2>דף ב</h2>', '<b>מֵאֵימָתַי</b> קורין את שמע בערבין משעה שהכהנים נכנסים לאכול', 'אלו מציאות שלו ואלו חייב להכריז אלו מציאות שלו', 'שורה שלישית עם עוד כמה מילים', 'סוף'];
const books = () => [{ uid: 'id:1', id: 1, type: 'text', source: 'library', title: 'ברכות', lines: lines(), ref: (i) => `ברכות שורה ${i}` }, { uid: 'id:2', id: 2, type: 'pdf', source: 'library', title: 'ברכות' }];
const click = (index, over = {}) => { const s = { id: 1, type: 'text', source: 'library', bookId: 'ברכות', bookUid: 'id:1', bookTitle: 'ברכות', sectionIndex: index, currentRef: 'כותרת', ...over }; return { selection: s, currentRef: s.currentRef, currentBook: s.bookTitle, currentIndex: index }; };
const setup = (o = {}) => (globalThis.Otzaria = createMock({ books: books(), ...o }));
const marks = (m) => JSON.parse(m.store.get('marks') || '{}');

test('הסימנייה זזה ולא נוספת', async () => {
  const m = setup();
  assert.equal((await S.markHere(click(1), 'learn')).status, 'created');
  const r = await S.markHere(click(3), 'learn');
  assert.equal(r.status, 'moved');
  assert.equal(Object.keys(marks(m)).length, 1);
  assert.equal(r.mark.index, 3); assert.equal(r.mark.previous.index, 1); assert.equal(r.mark.ref, 'ברכות שורה 3');
});
test('כמה חזרות במקביל, וחזרה חדשה נוצרת כשכולן בשימוש', async () => {
  const m = setup();
  await S.markHere(click(3), 'learn');
  const names = []; for (let i = 0; i < 4; i++) names.push((await S.startReview(click(2))).type.name);
  assert.deepEqual(names, ['חזרה א׳', 'חזרה ב׳', 'חזרה ג׳', 'חזרה ד׳']);
  assert.equal(Object.keys(marks(m)).length, 5);
  const r = Object.values(marks(m)).filter((x) => x.index === 2).map((x) => x.range.start.grapheme);
  assert.equal(new Set(r.slice(0, 3)).size, 3, 'מילים שונות לכל חזרה');
});
test('לחיצות מהירות לא דורסות זו את זו', async () => {
  const m = setup();
  await Promise.all([S.markHere(click(1), 'learn'), S.markHere(click(2), 'review-1'), S.startReview(click(3)), S.startReview(click(3))]);
  assert.equal(Object.keys(marks(m)).length, 4);
});
test('סימון בספר: עוגן תקין, כולל תגיות וניקוד, מעבר, הסרה וכיבוי', async () => {
  const m = setup(); const p = S.createPresence();
  await S.markHere(click(1), 'learn'); await p.refresh();
  assert.equal(m.highlights.size, 1);
  assert.match([...m.highlights.values()][0].range.exactText, /קורין את$/);
  await S.markHere(click(2), 'learn'); await p.refresh();
  assert.equal(m.highlights.size, 1); assert.equal([...m.highlights.values()][0].sectionIndex, 2);
  const light = [...m.highlights.values()][0].style.backgroundColor;
  p.setMode('dark'); await p.refresh(); assert.notEqual([...m.highlights.values()][0].style.backgroundColor, light);
  await S.mutate((s) => { s.settings.markInBook = false; }); await p.refresh(); assert.equal(m.highlights.size, 0);
});
test('ביטול מחזיר למקום הקודם, וביטול של סימנייה חדשה מוחק אותה', async () => {
  const m = setup();
  const a = await S.markHere(click(1), 'learn'); const b = await S.markHere(click(3), 'learn');
  await S.restore(b.key, b.before); assert.equal(marks(m)[b.key].index, 1);
  await S.restore(a.key, a.before); assert.deepEqual(marks(m), {});
});
test('חזרה למקום הקודם מהדף, הלוך ושוב', async () => {
  const m = setup(); await S.markHere(click(1), 'learn'); const { key } = await S.markHere(click(3), 'learn');
  await S.stepBack(key); assert.equal(marks(m)[key].index, 1); await S.stepBack(key); assert.equal(marks(m)[key].index, 3);
});
test('PDF וספר טקסט באותו שם נשמרים בנפרד', async () => {
  const m = setup(); await S.markHere(click(1), 'learn');
  const r = await S.markHere(click(7, { id: 2, type: 'pdf', bookUid: 'id:2', pageNumber: 7, currentRef: 'עמוד 7' }), 'learn');
  assert.equal(r.status, 'created'); assert.equal(r.mark.range, null); assert.equal(Object.keys(marks(m)).length, 2);
});
test('אחרי עדכון ספרייה הפסקה נמצאת במקומה החדש', async () => {
  const m = setup(); const { key } = await S.markHere(click(2), 'learn');
  m.books[0].lines.unshift('חדש', 'חדש נוסף');
  assert.equal((await S.goTo(key)).status, 'opened');
  assert.equal(m.log.filter((l) => l[0] === 'reader.openBook').at(-1)[1].index, 4); assert.equal(marks(m)[key].index, 4);
  m.books[0].lines = m.books[0].lines.map(() => 'אחר לגמרי');
  assert.equal((await S.goTo(key)).status, 'opened-unsure');
});
test('ספר שזהותו השתנתה נפתח לפי שם; ספר חסר מדווח', async () => {
  const m = setup(); const { key } = await S.markHere(click(2), 'learn');
  m.books[0].uid = 'id:9'; m.books[0].id = 9; assert.equal((await S.goTo(key)).status, 'opened');
  m.books.length = 0; assert.equal((await S.goTo(key)).status, 'not-found');
});
test('כשל בקריאת האחסון לא מוחק סימניות', async () => {
  const m = setup({ failRead: true, store: { marks: { x: 1 } } });
  await assert.rejects(S.markHere(click(1), 'learn')); assert.equal(m.store.get('marks'), '{"x":1}');
});
test('לחיצות מהתפריט והסרגל', async () => {
  const m = setup(); S.listenToClicks(); const last = () => m.log.filter((l) => l[0].startsWith('ui.')).at(-1);
  m.emit('simania.mark', { ...click(1), param: 'learn' }); await wait();
  assert.match(last()[1].message, /^לימוד: ברכות שורה 1/);
  const bar = { currentBook: 'ברכות', bookUid: 'id:1', currentId: 1, currentType: 'text', currentSource: 'library', currentIndex: 0 };
  m.emit('simania.go', { ...bar, param: 'learn' }); await wait(); assert.equal(m.log.at(-1)[0], 'reader.openBook');
  m.emit('simania.go', { ...bar, param: 'review-1' }); await wait(); assert.match(last()[1].message, /אין עדיין/);
  const key = Object.keys(marks(m))[0];
  m.emit('simania.remove', { selection: { clickedHighlights: [{ highlightId: S.highlightId(key), pluginId: 'x' }] } }); await wait();
  assert.deepEqual(marks(m), {}); m.emit('simania.undo', { payload: last()[1].tapPayload }); await wait(); assert.equal(marks(m)[key].index, 1);
});
test('סוגים: מחיקה מוחקת סימניות, האחרון נשאר, ויש תקרה', async () => {
  const m = setup(); await S.markHere(click(1), 'review-1');
  await S.mutate((s) => S.removeType(s, 'review-1')); assert.deepEqual(marks(m), {});
  await S.mutate((s) => { S.removeType(s, 'review-2'); assert.equal(S.removeType(s, 'learn'), false); for (let i = 0; i < 40; i++) S.addType(s, { review: true }); assert.equal(s.types.length, S.MAX_TYPES); assert.equal(new Set(s.types.map((t) => t.id)).size, S.MAX_TYPES); });
  const p = S.createPresence(); await p.refresh(); assert.equal(m.menus.size, 3);
});
test('בחירת טקסט קצרה מסמנת את המילים שנבחרו', async () => {
  setup(); const range = (await S.markHere(click(2), 'learn')).mark.range;
  const r = await S.markHere(click(0, { sections: [{ sectionIndex: 1 }, { sectionIndex: 2, sourceRange: range }] }), 'review-1');
  assert.equal(r.mark.index, 2); assert.equal(r.mark.range.exactText, range.exactText);
});
test('סוג שנוסף נשאר בתפריטים גם כשהתוסף כבוי, וחוזר אחרי איפוס', async () => {
  const startup = require('../manifest.json').contributes.startup;
  const m = setup({ manifest: structuredClone([...startup.contextMenuItems, ...startup.toolbarItems]) });
  const p = S.createPresence();
  await S.mutate((s) => S.addType(s, { review: true })); await p.refresh();
  const titles = () => JSON.stringify([m.manifest.get('simania-mark'), m.manifest.get('simania-go')]).split('חזרה ג׳').length - 1;
  assert.equal(titles(), 2); assert.equal(m.menus.size, 0, 'שום פריט לא תלוי במופע החי');
  assert.deepEqual(m.manifest.get('simania-mark').contexts, startup.contextMenuItems[0].contexts);
  m.manifest.set('simania-mark', startup.contextMenuItems[0]); p.refreshSoon(true); await wait(); assert.equal(titles(), 2);
});
test('דף שאינו אחראי על הסימון לא צובע בספר', async () => {
  const m = setup(); await S.markHere(click(1), 'learn'); await S.createPresence(false).refresh();
  assert.equal(m.highlights.size, 0); assert.equal(m.menus.size, 3);
});
test('המניפסט תואם לסוגי ברירת המחדל שבקוד', () => {
  const m = require('../manifest.json');
  assert.deepEqual(m.contributes.startup.contextMenuItems, [S.contextMenuItem(S.DEFAULT_TYPES), S.removeMenuItem()]);
  assert.deepEqual(m.contributes.startup.toolbarItems, [S.toolbarItem(S.DEFAULT_TYPES)]);
  assert.ok(!JSON.stringify(m).includes('keep'));
});
