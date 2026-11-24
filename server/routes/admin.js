// 관리자 API. /me 와 /logout 말고는 모두 관리자 로그인이 필요하다.
const classes = require('../models/classes');
const surveys = require('../models/surveys');
const teams = require('../models/teams');
const { currentAdmin, requireAdmin, logout, kakaoReady } = require('../auth/admin');
const { fail, sendJson, readJson, checkOrigin } = require('../http');

const notAllowed = () => fail(405, '지원하지 않는 요청이에요.');

function classDetail(c) {
  return { class: classes.adminOut(c), survey: classes.survey(c), teams: teams.list(c.id), surveys: surveys.titles() };
}

module.exports = async function adminApi(req, res, url) {
  const { method } = req;
  const p = url.pathname.slice('/api/admin'.length);
  if (method !== 'GET') checkOrigin(req);

  // 지금 관리자로 로그인돼 있는지
  if (p === '/me' && method === 'GET') {
    const admin = currentAdmin(req);
    return sendJson(res, 200, { admin: Boolean(admin), nickname: admin?.nickname || null, kakao: kakaoReady() });
  }
  // 로그아웃: UT 세션만 지운다(디자인 트리 로그인에는 영향 없음)
  if (p === '/logout' && method === 'POST') { logout(req, res); return sendJson(res, 200, { admin: false }); }

  requireAdmin(req);

  // 첫 화면: 클래스 목록 + 설문지 목록
  if (p === '/overview' && method === 'GET') return sendJson(res, 200, { classes: classes.adminList(), surveys: surveys.list() });

  // ── 클래스
  if (p === '/classes' && method === 'POST') {
    const id = classes.create(classes.readFields(await readJson(req)));
    return sendJson(res, 201, { class: classes.adminOut(classes.byId(id)) });
  }
  let m = p.match(/^\/classes\/(\d{1,9})(\/results)?$/);
  if (m) {
    const c = classes.byId(Number(m[1]));
    if (!c) throw fail(404, '없는 클래스예요.');
    if (m[2]) { // 클래스 전체 결과(PDF 용)
      if (method !== 'GET') throw notAllowed();
      const survey = classes.survey(c);
      return sendJson(res, 200, { class: classes.adminOut(c), survey, teams: teams.list(c.id).map((t) => teams.results(t, survey)) });
    }
    if (method === 'GET') return sendJson(res, 200, classDetail(c));
    if (method === 'PUT') {
      const body = await readJson(req);
      if (body.mapOnly) classes.setSurvey(c.id, body.surveyId);             // 클래스 화면의 설문지 선택 상자
      else if (body.passwordOnly) classes.setPassword(c.id, body.password); // 클래스 화면의 '암호 바꾸기'
      else classes.update(c.id, classes.readFields(body));
      return sendJson(res, 200, { class: classes.adminOut(classes.byId(c.id)) });
    }
    if (method === 'DELETE') { classes.remove(c.id); return sendJson(res, 200, { ok: true }); }
    throw notAllowed();
  }

  // ── 팀(결과 보기, 고치기, 삭제)
  m = p.match(/^\/teams\/(\d{1,9})$/);
  if (m) {
    const t = teams.get(Number(m[1]));
    if (!t) throw fail(404, '없는 팀이에요.');
    const c = classes.byId(t.class_id);
    if (method === 'GET') return sendJson(res, 200, { class: classes.adminOut(c), ...teams.results(t, classes.survey(c)) });
    if (method === 'PUT') {
      teams.update(t.id, teams.readFields(await readJson(req)));
      return sendJson(res, 200, { team: teams.out(teams.get(t.id)) });
    }
    if (method === 'DELETE') { teams.remove(t.id); return sendJson(res, 200, { ok: true }); }
    throw notAllowed();
  }

  // ── 설문지
  if (p === '/surveys' && method === 'POST') {
    const id = surveys.create(surveys.readFields(await readJson(req)));
    return sendJson(res, 201, { survey: surveys.full(id) });
  }
  m = p.match(/^\/surveys\/(\d{1,9})$/);
  if (m) {
    const id = Number(m[1]);
    if (!surveys.exists(id)) throw fail(404, '없는 설문지예요.');
    if (method === 'GET') return sendJson(res, 200, { survey: surveys.full(id), classes: surveys.usedBy(id) });
    if (method === 'PUT') {
      surveys.update(id, surveys.readFields(await readJson(req)));
      return sendJson(res, 200, { survey: surveys.full(id), classes: surveys.usedBy(id) });
    }
    if (method === 'DELETE') { surveys.remove(id); return sendJson(res, 200, { ok: true }); }
    throw notAllowed();
  }
  throw fail(404, '없는 주소예요.');
};
