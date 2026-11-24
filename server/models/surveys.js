// 설문지: 제목·설명 + 질문(위지윅 HTML)/답(텍스트) 쌍 여러 개
const { db, tx } = require('../db');
const { MAX } = require('../config');
const { fail, text, now } = require('../http');

const q = {
  list: db.prepare(`SELECT s.id, s.title,
      (SELECT COUNT(*) FROM survey_items i WHERE i.survey_id = s.id) AS items,
      (SELECT COUNT(*) FROM classes c WHERE c.survey_id = s.id) AS classes
    FROM surveys s ORDER BY s.id DESC`),
  titles: db.prepare('SELECT id, title FROM surveys ORDER BY id DESC'),
  get: db.prepare('SELECT * FROM surveys WHERE id = ?'),
  items: db.prepare('SELECT id, question, required FROM survey_items WHERE survey_id = ? ORDER BY position, id'),
  insert: db.prepare('INSERT INTO surveys (title, description, created_at, updated_at) VALUES (?, ?, ?, ?)'),
  update: db.prepare('UPDATE surveys SET title = ?, description = ?, updated_at = ? WHERE id = ?'),
  remove: db.prepare('DELETE FROM surveys WHERE id = ?'),
  insertItem: db.prepare('INSERT INTO survey_items (survey_id, position, question, required) VALUES (?, ?, ?, ?)'),
  updateItem: db.prepare('UPDATE survey_items SET position = ?, question = ?, required = ? WHERE id = ? AND survey_id = ?'),
  removeItem: db.prepare('DELETE FROM survey_items WHERE id = ?'),
  usedBy: db.prepare('SELECT name FROM classes WHERE survey_id = ? ORDER BY id'),
};

const plain = (html) => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').trim();

// 질문까지 담은 설문지(없으면 null)
function full(id) {
  const s = id && q.get.get(id);
  if (!s) return null;
  return {
    id: s.id, title: s.title, description: s.description,
    items: q.items.all(s.id).map((i) => ({ id: i.id, question: i.question, required: Boolean(i.required) })),
  };
}

function readFields(body) {
  const f = { title: text(body.title, MAX.surveyTitle), description: text(body.description, MAX.surveyDesc) };
  if (!f.title) throw fail(400, '설문지 제목을 적어주세요.');
  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) throw fail(400, '질문을 하나 이상 추가해주세요.');
  if (items.length > MAX.items) throw fail(400, `질문은 ${MAX.items}개까지 넣을 수 있어요.`);
  f.items = items.map((it, i) => {
    const question = typeof it?.question === 'string' ? it.question.trim() : '';
    if (!plain(question)) throw fail(400, `질문 ${i + 1}이 비어 있어요.`);
    if (question.length > MAX.question) throw fail(400, `질문 ${i + 1}이 너무 길어요.`);
    return { id: Number.isInteger(it.id) ? it.id : null, question, required: it.required !== false };
  });
  return f;
}

// 질문 목록을 통째로 저장한다: id 가 있으면 고치고, 없으면 새로 넣고, 빠진 질문은 지운다.
function saveItems(surveyId, items) {
  const existing = new Set(q.items.all(surveyId).map((i) => i.id));
  const keep = new Set();
  items.forEach((it, pos) => {
    if (it.id && existing.has(it.id)) { q.updateItem.run(pos, it.question, it.required ? 1 : 0, it.id, surveyId); keep.add(it.id); }
    else q.insertItem.run(surveyId, pos, it.question, it.required ? 1 : 0);
  });
  for (const id of existing) if (!keep.has(id)) q.removeItem.run(id);
}

module.exports = {
  full,
  exists: (id) => Boolean(q.get.get(id)),
  list: () => q.list.all().map((s) => ({ id: s.id, title: s.title, items: s.items, classes: s.classes })),
  titles: () => q.titles.all().map((s) => ({ id: s.id, title: s.title })),
  usedBy: (id) => q.usedBy.all(id).map((c) => c.name),
  readFields,
  create(f) {
    return tx(() => {
      const t = now();
      const id = Number(q.insert.run(f.title, f.description, t, t).lastInsertRowid);
      saveItems(id, f.items.map((it) => ({ ...it, id: null })));
      return id;
    });
  },
  update(id, f) { tx(() => { q.update.run(f.title, f.description, now(), id); saveItems(id, f.items); }); },
  remove(id) {
    const names = module.exports.usedBy(id);
    if (names.length) throw fail(409, `이 설문지를 쓰는 클래스가 있어요: ${names.join(', ')}. 클래스에서 다른 설문지로 바꾼 뒤 삭제해주세요.`);
    q.remove.run(id);
  },
};
