// 참여자 API (로그인 없음). 클래스 목록을 빼면 모두 클래스 암호를 넣고 들어온 사람만 쓸 수 있다.
//   GET  /api/classes                          메인 화면 클래스 목록(학교 · 이름)
//   POST /api/classes/:code/enter              암호 확인 → 입장 쿠키
//   GET  /api/classes/:code                    클래스 + 설문지 + 팀 목록
//   GET  /api/classes/:code/teams              팀 목록만(10초마다 부르는 가벼운 새로고침용)
//   POST /api/classes/:code/teams              팀 만들기
//   POST /api/classes/:code/teams/:id/responses 익명 평가 제출
const classes = require('../models/classes');
const teams = require('../models/teams');
const { canEnter, enter } = require('../auth/class-access');
const { fail, sendJson, readJson, checkOrigin } = require('../http');

const ROUTE = /^\/api\/classes\/([a-z0-9]{4,16})(?:\/(enter)|\/(teams)(?:\/(\d{1,9})\/(responses))?)?$/;

module.exports = async function publicApi(req, res, url) {
  const { method } = req;
  if (url.pathname === '/api/classes' && method === 'GET') return sendJson(res, 200, { classes: classes.publicList() });

  const m = url.pathname.match(ROUTE);
  if (!m) throw fail(404, '없는 주소예요.');
  const [, code, isEnter, isTeams, teamId, isResponses] = m;
  const c = classes.byCode(code);
  if (!c) throw fail(404, '없는 클래스예요. 주소를 다시 확인해주세요.');
  if (method !== 'GET') checkOrigin(req);

  if (isEnter) {
    if (method !== 'POST') throw fail(405, '지원하지 않는 요청이에요.');
    enter(req, res, c, (await readJson(req)).password);
    return sendJson(res, 200, { ok: true });
  }
  if (!canEnter(req, c)) return sendJson(res, 401, { error: '클래스 암호를 입력해주세요.', needPassword: true, class: classes.publicOut(c) });

  if (!isTeams && method === 'GET') {
    return sendJson(res, 200, { class: { ...classes.publicOut(c), description: c.description }, survey: classes.survey(c), teams: teams.list(c.id) });
  }
  if (isTeams && !teamId) {
    if (method === 'GET') return sendJson(res, 200, { teams: teams.list(c.id) });
    if (method === 'POST') return sendJson(res, 201, { team: teams.create(c.id, teams.readFields(await readJson(req))) });
  }
  if (isResponses && method === 'POST') {
    const team = teams.get(Number(teamId));
    if (!team || team.class_id !== c.id) throw fail(404, '없는 팀이에요.');
    teams.submit(team, classes.survey(c), await readJson(req));
    return sendJson(res, 201, { ok: true });
  }
  throw fail(405, '지원하지 않는 요청이에요.');
};
