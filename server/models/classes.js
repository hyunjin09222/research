// 클래스: 학교 · 이름 · 입장 암호 · 연결된 설문지. 공유 주소는 /c/<code>.
const crypto = require('node:crypto');
const { db } = require('../db');
const { MAX } = require('../config');
const { fail, text, now } = require('../http');
const surveys = require('./surveys');

const q = {
  // 메인 화면 목록(학교 · 이름만)
  publicList: db.prepare('SELECT code, school, name FROM classes ORDER BY school, name, id'),
  // 관리자 첫 화면: 팀 수·평가 수를 한 번에 센다
  adminList: db.prepare(`SELECT c.id, c.code, c.school, c.name, s.title AS survey_title,
      (SELECT COUNT(*) FROM teams t WHERE t.class_id = c.id) AS teams,
      (SELECT COUNT(*) FROM teams t JOIN responses r ON r.team_id = t.id WHERE t.class_id = c.id) AS responses
    FROM classes c LEFT JOIN surveys s ON s.id = c.survey_id ORDER BY c.school, c.name, c.id`),
  byId: db.prepare('SELECT * FROM classes WHERE id = ?'),
  byCode: db.prepare('SELECT * FROM classes WHERE code = ?'),
  insert: db.prepare(`INSERT INTO classes (code, school, name, password, description, survey_id, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`),
  update: db.prepare('UPDATE classes SET school = ?, name = ?, password = ?, description = ?, survey_id = ?, updated_at = ? WHERE id = ?'),
  setPassword: db.prepare('UPDATE classes SET password = ?, updated_at = ? WHERE id = ?'),
  setSurvey: db.prepare('UPDATE classes SET survey_id = ?, updated_at = ? WHERE id = ?'),
  remove: db.prepare('DELETE FROM classes WHERE id = ?'), // 팀·응답도 함께 지워진다(ON DELETE CASCADE)
};

// 공유 주소용 클래스 코드: 헷갈리는 글자(0/o, 1/l/i)를 뺀 8글자
const CODE_CHARS = 'abcdefghjkmnpqrstuvwxyz23456789';
function newCode() {
  for (;;) {
    const code = Array.from(crypto.randomBytes(8), (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
    if (!q.byCode.get(code)) return code;
  }
}

function readPassword(v) {
  const pw = text(v, MAX.password);
  if (pw.length < 4) throw fail(400, '입장 암호를 4글자 이상 적어주세요.');
  return pw;
}
function readSurveyId(v) {
  if (v == null || v === '') return null;
  const id = Number(v);
  if (!surveys.exists(id)) throw fail(400, '선택한 설문지를 찾을 수 없어요.');
  return id;
}
function readFields(body) {
  const f = {
    school: text(body.school, MAX.school), name: text(body.name, MAX.className),
    description: text(body.description, MAX.classDesc),
  };
  if (!f.school) throw fail(400, '학교 이름을 적어주세요.');
  if (!f.name) throw fail(400, '클래스 이름을 적어주세요.');
  f.password = readPassword(body.password);
  f.surveyId = readSurveyId(body.surveyId);
  return f;
}

// 관리자에게 보내는 모양(암호 포함) / 누구나 보는 모양
const adminOut = (c) => ({ id: c.id, code: c.code, school: c.school, name: c.name, password: c.password, description: c.description, surveyId: c.survey_id });
const publicOut = (c) => ({ code: c.code, school: c.school, name: c.name });

module.exports = {
  byId: (id) => q.byId.get(id),
  byCode: (code) => q.byCode.get(code),
  adminOut, publicOut,
  publicList: () => q.publicList.all().map(publicOut),
  adminList: () => q.adminList.all().map((c) => ({
    id: c.id, code: c.code, school: c.school, name: c.name, surveyTitle: c.survey_title || null, teams: c.teams, responses: c.responses,
  })),
  survey: (c) => surveys.full(c.survey_id),
  readFields,
  create(f) {
    const t = now();
    return Number(q.insert.run(newCode(), f.school, f.name, f.password, f.description, f.surveyId, t, t).lastInsertRowid);
  },
  update(id, f) { q.update.run(f.school, f.name, f.password, f.description, f.surveyId, now(), id); },
  setPassword(id, v) { q.setPassword.run(readPassword(v), now(), id); },
  setSurvey(id, v) { q.setSurvey.run(readSurveyId(v), now(), id); },
  remove(id) { q.remove.run(id); },
};
