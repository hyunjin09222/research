// 팀과 익명 평가(응답)
const { db } = require('../db');
const { MAX } = require('../config');
const { fail, text, now } = require('../http');

const q = {
  list: db.prepare(`SELECT t.id, t.no, t.name, t.intro, COUNT(r.id) AS n FROM teams t
    LEFT JOIN responses r ON r.team_id = t.id WHERE t.class_id = ? GROUP BY t.id ORDER BY t.no`),
  count: db.prepare('SELECT COUNT(*) AS n FROM teams WHERE class_id = ?'),
  get: db.prepare('SELECT * FROM teams WHERE id = ?'),
  // 팀 번호는 클래스 안에서 만든 순서대로(번호 매기기와 저장이 한 문장이라 동시에 만들어도 겹치지 않는다)
  insert: db.prepare(`INSERT INTO teams (class_id, no, name, intro, created_at)
    SELECT ?1, COALESCE(MAX(no), 0) + 1, ?2, ?3, ?4 FROM teams WHERE class_id = ?1`),
  update: db.prepare('UPDATE teams SET name = ?, intro = ? WHERE id = ?'),
  remove: db.prepare('DELETE FROM teams WHERE id = ?'),
  responses: db.prepare('SELECT seq, items, created_at FROM responses WHERE team_id = ? ORDER BY seq'),
  bySubmission: db.prepare('SELECT team_id FROM responses WHERE submission_id = ?'),
  // 순서 매기기와 저장을 한 문장으로 처리해, 동시에 제출해도 순서가 겹치지 않는다
  insertResponse: db.prepare(`INSERT INTO responses (team_id, seq, items, submission_id, created_at)
    SELECT ?1, COALESCE(MAX(seq), 0) + 1, ?2, ?3, ?4 FROM responses WHERE team_id = ?1`),
};

const out = (t) => ({ id: t.id, no: t.no, name: t.name, intro: t.intro, ...(t.n != null && { count: t.n }) });

function readFields(body) {
  const f = { name: text(body.name, MAX.teamName), intro: text(body.intro, MAX.teamIntro) };
  if (!f.name) throw fail(400, '팀 이름을 적어주세요.');
  return f;
}

// 팀 결과: 지금 설문의 질문 순서대로 묶고, 설문에서 빠진 예전 질문의 답도 뒤에 붙여 잃지 않는다.
function results(team, survey) {
  const responses = q.responses.all(team.id).map((r) => ({ user: r.seq, items: JSON.parse(r.items), createdAt: r.created_at }));
  const questions = (survey?.items || []).map((i) => ({ id: i.id, question: i.question }));
  const seen = new Set(questions.map((x) => x.id));
  for (const r of responses) for (const it of r.items) {
    if (!seen.has(it.id)) { seen.add(it.id); questions.push({ id: it.id, question: it.q }); }
  }
  return { team: out(team), count: responses.length, questions, responses };
}

// 익명 평가 저장. 작성자 정보는 받지도 저장하지도 않는다. 제출 당시의 질문을 함께 남긴다.
function submit(team, survey, body) {
  if (!survey || !survey.items.length) throw fail(400, '이 클래스에는 아직 설문지가 연결되지 않았어요.');
  const submissionId = text(body.submissionId, MAX.id);
  if (submissionId.length < 16) throw fail(400, '요청 형식이 올바르지 않아요.');
  const answers = body.answers && typeof body.answers === 'object' ? body.answers : {};
  const items = survey.items.map((it) => ({ id: it.id, q: it.question, a: text(answers[it.id], MAX.answer) }));
  if (survey.items.some((it, i) => it.required && !items[i].a)) throw fail(400, '필수 질문에 모두 답해주세요.');
  if (items.every((it) => !it.a)) throw fail(400, '답을 하나 이상 적어주세요.');
  try {
    q.insertResponse.run(team.id, JSON.stringify(items), submissionId, now());
  } catch (err) {
    if (!q.bySubmission.get(submissionId)) throw err; // 이미 저장된 제출을 다시 보낸 경우만 성공으로 본다
  }
}

module.exports = {
  get: (id) => q.get.get(id),
  list: (classId) => q.list.all(classId).map(out),
  out, readFields, results, submit,
  create(classId, f) {
    if (q.count.get(classId).n >= MAX.teamsPerClass) throw fail(400, '이 클래스에는 더 이상 팀을 만들 수 없어요.');
    return out(q.get.get(Number(q.insert.run(classId, f.name, f.intro, now()).lastInsertRowid)));
  },
  update(id, f) { q.update.run(f.name, f.intro, id); },
  remove(id) { q.remove.run(id); },
};
