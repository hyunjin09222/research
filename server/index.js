// ut — 수업용 사용성 테스트 페이지. 정적 파일(public/) + SQLite(node:sqlite) API. 외부 패키지 없음.
// 운영: ut-prod (https://ut.designtree.co.kr), 개발: ut-dev (https://ut.designtree.co.kr:8080)
//
// 구조: 클래스(수업) → 팀 → 응답. 학생은 공통 링크에서 클래스를 고르고, 클래스 안에서 팀 등록·평가·조회를 한다.
// 관리자(카카오 로그인)는 클래스를 추가·삭제하고, 기존(미지정) 팀을 클래스에 배정한다.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const NO_CACHE = process.env.NO_CACHE === '1'; // 개발 모드: 저장 즉시 반영되도록 캐시 끔

// 관리자 로그인: 디자인 트리와 "같은 카카오 앱 키"를 쓰되, 로그인·세션은 디자인 트리와 완전히 독립적이다.
// (UT 가 직접 카카오 OAuth 를 돌려, 허용된 관리자 이메일이면 UT 자체 세션 쿠키를 발급한다. 디자인 트리 쿠키는 읽지 않는다.)
const KAKAO = {
  key: process.env.KAKAO_REST_API_KEY || '',
  secret: process.env.KAKAO_CLIENT_SECRET || '',
  redirectUri: process.env.KAKAO_REDIRECT_URI || '', // 카카오 콘솔에 등록된 UT 전용 콜백 주소여야 한다
  authOrigin: (process.env.KAKAO_AUTH_ORIGIN || 'https://kauth.kakao.com').replace(/\/$/, ''),
  apiOrigin: (process.env.KAKAO_API_ORIGIN || 'https://kapi.kakao.com').replace(/\/$/, ''),
};
// 관리자로 허용할 이메일(카카오가 인증한 이메일과 대조). 기본값은 요청대로 luvuxd@gmail.com.
const ADMIN_EMAILS = (process.env.ADMIN_EMAILS || 'luvuxd@gmail.com').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const COOKIE_SECURE = process.env.COOKIE_SECURE !== '0'; // http 로 로컬 테스트할 때만 0
const ADMIN_COOKIE = 'ut_admin';        // UT 자체 관리자 세션 쿠키
const STATE_COOKIE = 'ut_oauth';        // OAuth CSRF 방지용 state 쿠키
const ADMIN_HOURS = 12;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

const MAX = { className: 40, appName: 40, intro: 600, task: 300, answer: 3000, id: 64, qtag: 40, qtext: 500 };
const MAX_BODY = 64 * 1024;
const UPLOAD_BODY = 8 * 1024 * 1024;   // 이미지 포함 등록·수정 요청 허용 크기(base64 포함)
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 저장 이미지 원본 바이트 상한
const IMAGE_TYPES = { 'image/png': true, 'image/jpeg': true };

// 참여자에게 보여줄 기본 질문지(클래스를 만들면 이 4개로 시작하고, 관리자가 클래스마다 수정할 수 있다).
const QUESTION_COUNT = 4;
const DEFAULT_QUESTIONS = [
  { tag: '기획 & 컨셉', text: 'AI가 스스로 하는 일과 사용자가 개입할 수 있는 부분이 균형을 이루는지, 어떤 새로운 경험을 제안하는지 기획과 디자인 컨셉에서 잘 드러나는지 평가해주세요.' },
  { tag: '시각화', text: 'UI·UX 및 GUI 디자인 전반(인터페이스, 인터랙션, 색상·폰트·브랜딩 컬러 등 그래픽 요소)에 대해 자유롭게 의견을 작성해주세요.' },
  { tag: '사용성', text: '앱Task를 수행하는 과정에서 사용자 흐름(UX Flow)이 직관적으로 느껴졌는지, 혹은 이해하기 어렵거나 불편했던 점이 있었다면 자유롭게 작성해주세요.' },
  { tag: '창의력', text: '이 기획&디자인에 대한 창의성 및 독창성 , 그리고 활용성에 대해 개인적인 생각을 자유롭게 적어주세요.' },
];

// 클래스를 새로 만들면 자동으로 들어가는 '작성 예시' 팀(SODO). 이미지는 server/seed/sodo.jpg 에서 읽는다.
// (클래스를 삭제했다가 다시 만들어도 예시와 이미지가 항상 들어가도록, 생성 시·시작 시 자동으로 채운다)
const SAMPLE_IMAGE = (() => {
  try { return fs.readFileSync(path.join(__dirname, 'seed', 'sodo.jpg')); } catch { return null; }
})();
const SAMPLE_TEAM = {
  appName: '소통도우미 SODO',
  intro: '감정을 인지하는 다양한 AI 기술을 기반으로 상대방과의 대화에 도움을 받을 수 있는 앱이에요. 대화 분석부터 이벤트 알림까지, 고민을 줄이고 편안하게 소통하도록 도와줘요.',
  task1: '최근 대화 상대의 ‘오늘의 감정’을 확인하고 추천 대화법을 살펴보세요.',
  task2: '대화 내용을 분석해 감정 리포트를 받아보세요.',
  task3: '다가오는 약속·이벤트 알림을 설정해 보세요.',
  imageType: 'image/jpeg',
};

// ── 데이터베이스 ──────────────────────────────────────────────────────────
fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, 'ut.db'));
db.exec('PRAGMA journal_mode = WAL;');

// 새 스키마: 클래스 / 팀(클래스별 번호) / 응답(팀 내부 id 참조).
const SCHEMA_TEAMS = `CREATE TABLE teams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  class_id INTEGER REFERENCES classes(id),   -- NULL = 아직 클래스에 배정 안 된 기존 팀
  team_no INTEGER NOT NULL,                   -- 클래스 안에서의 표시·주소 번호
  app_name TEXT NOT NULL, intro TEXT NOT NULL,
  task1 TEXT NOT NULL, task2 TEXT NOT NULL, task3 TEXT NOT NULL DEFAULT '',
  image BLOB, image_type TEXT,                 -- 앱 소개 이미지 1장(가로형). NULL 이면 없음
  is_example INTEGER NOT NULL DEFAULT 0,        -- 1 = '작성 예시' 팀(목록·평가에서 제외, team_no 0)
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  UNIQUE (class_id, team_no)
)`;
const SCHEMA_RESPONSES = `CREATE TABLE responses (
  id INTEGER PRIMARY KEY,
  team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,                        -- 팀별 제출 순서 → 'User 1', 'User 2' …
  a1 TEXT NOT NULL, a2 TEXT NOT NULL, a3 TEXT NOT NULL, a4 TEXT NOT NULL,
  submission_id TEXT NOT NULL UNIQUE,          -- 같은 제출을 다시 보내도 한 번만 저장
  created_at TEXT NOT NULL,
  UNIQUE (team_id, seq)
)`;

db.exec(`CREATE TABLE IF NOT EXISTS classes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  deleted_at TEXT,                             -- NULL = 사용 중, 값 있으면 '삭제됨'(데이터는 보존, 입장 차단)
  questions TEXT                               -- 참여자 질문지(JSON). NULL 이면 기본 질문지 사용
);`);
// 예전에 만든 classes 테이블에는 questions 칸이 없을 수 있으니 채워 넣는다.
if (!db.prepare('PRAGMA table_info(classes)').all().some((c) => c.name === 'questions')) {
  db.exec('ALTER TABLE classes ADD COLUMN questions TEXT');
}

const teamCols = db.prepare('PRAGMA table_info(teams)').all();
if (teamCols.length === 0) {
  // 새 DB: 새 스키마 그대로 만든다.
  db.exec(SCHEMA_TEAMS);
  db.exec(SCHEMA_RESPONSES);
} else if (!teamCols.some((c) => c.name === 'class_id')) {
  // 옛 DB(team_no 가 PK): 데이터를 보존하며 새 스키마로 옮긴다. 기존 팀은 class_id = NULL(미지정).
  console.log('[migrate] 옛 teams/responses → 클래스 지원 스키마로 이전');
  db.exec('PRAGMA foreign_keys = OFF;');
  db.exec('BEGIN');
  try {
    db.exec(SCHEMA_TEAMS.replace('CREATE TABLE teams', 'CREATE TABLE teams_new'));
    // 기존 team_no 를 새 내부 id 로 그대로 쓴다(응답 연결이 깨지지 않게).
    db.exec(`INSERT INTO teams_new (id, class_id, team_no, app_name, intro, task1, task2, task3, created_at, updated_at)
      SELECT team_no, NULL, team_no, app_name, intro, task1, task2, task3, created_at, updated_at FROM teams;`);
    db.exec(SCHEMA_RESPONSES.replace('CREATE TABLE responses', 'CREATE TABLE responses_new').replace('REFERENCES teams(id)', 'REFERENCES teams_new(id)'));
    db.exec(`INSERT INTO responses_new (id, team_id, seq, a1, a2, a3, a4, submission_id, created_at)
      SELECT id, team_no, seq, a1, a2, a3, a4, submission_id, created_at FROM responses;`);
    db.exec('DROP TABLE responses;');
    db.exec('DROP TABLE teams;');
    db.exec('ALTER TABLE teams_new RENAME TO teams;');
    db.exec('ALTER TABLE responses_new RENAME TO responses;');
    db.exec('COMMIT');
  } catch (err) { db.exec('ROLLBACK'); throw err; }
}
db.exec('PRAGMA foreign_keys = ON;');
// 기존 teams 테이블에 앱 소개 이미지 칸이 없으면 추가.
{
  const tc = db.prepare('PRAGMA table_info(teams)').all().map((c) => c.name);
  if (!tc.includes('image')) db.exec('ALTER TABLE teams ADD COLUMN image BLOB');
  if (!tc.includes('image_type')) db.exec('ALTER TABLE teams ADD COLUMN image_type TEXT');
  if (!tc.includes('is_example')) db.exec('ALTER TABLE teams ADD COLUMN is_example INTEGER NOT NULL DEFAULT 0');
}

const q = {
  classesActive: db.prepare('SELECT id, name FROM classes WHERE deleted_at IS NULL ORDER BY id'),
  classGet: db.prepare('SELECT * FROM classes WHERE id = ?'),
  classInsert: db.prepare('INSERT INTO classes (name, created_at, questions) VALUES (?, ?, ?)'),
  classDupe: db.prepare('SELECT id FROM classes WHERE name = ? AND deleted_at IS NULL'),
  classSoftDelete: db.prepare('UPDATE classes SET deleted_at = ? WHERE id = ? AND deleted_at IS NULL'),
  updateQuestions: db.prepare('UPDATE classes SET questions = ? WHERE id = ?'),
  classesAdmin: db.prepare(`SELECT c.id, c.name,
      (SELECT COUNT(*) FROM teams t WHERE t.class_id = c.id AND t.is_example = 0) AS teamCount,
      (SELECT COUNT(*) FROM responses r JOIN teams t ON t.id = r.team_id WHERE t.class_id = c.id AND t.is_example = 0) AS responseCount
    FROM classes c WHERE c.deleted_at IS NULL ORDER BY c.id`),
  unassigned: db.prepare(`SELECT t.id, t.app_name,
      (SELECT COUNT(*) FROM responses r WHERE r.team_id = t.id) AS n
    FROM teams t WHERE t.class_id IS NULL ORDER BY t.id`),
  maxTeamNo: db.prepare('SELECT COALESCE(MAX(team_no), 0) AS n FROM teams WHERE class_id = ?'),
  assignTeam: db.prepare('UPDATE teams SET class_id = ?, team_no = ? WHERE id = ? AND class_id IS NULL'),

  teamListByClass: db.prepare(`SELECT t.team_no, t.app_name, COUNT(r.id) AS n FROM teams t
    LEFT JOIN responses r ON r.team_id = t.id
    WHERE t.class_id = ? AND t.is_example = 0 GROUP BY t.id ORDER BY t.team_no`),
  // 이미지 BLOB 은 무거우니 평소 조회에선 빼고, image_type 으로 유무만 본다.
  teamByClassNo: db.prepare('SELECT id, class_id, team_no, app_name, intro, task1, task2, task3, image_type, is_example, created_at, updated_at FROM teams WHERE class_id = ? AND team_no = ?'),
  teamById: db.prepare('SELECT id, class_id, team_no, app_name, intro, task1, task2, task3, image_type, is_example, created_at, updated_at FROM teams WHERE id = ?'),
  exampleOfClass: db.prepare('SELECT id, class_id, team_no, app_name, intro, task1, task2, task3, image_type, is_example, created_at, updated_at FROM teams WHERE class_id = ? AND is_example = 1 ORDER BY id LIMIT 1'),
  imageOf: db.prepare('SELECT image, image_type FROM teams WHERE id = ?'),
  setImage: db.prepare('UPDATE teams SET image = ?, image_type = ? WHERE id = ?'),
  // 팀 번호는 클래스 안에서 등록 순서대로 1, 2, 3 … (예시 팀 team_no 0 은 제외해 실제 팀이 01 부터 시작).
  insertTeam: db.prepare(`INSERT INTO teams (class_id, team_no, app_name, intro, task1, task2, task3, created_at, updated_at)
    SELECT ?, COALESCE(MAX(team_no), 0) + 1, ?, ?, ?, ?, ?, ?, ? FROM teams WHERE class_id = ? AND is_example = 0`),
  insertExample: db.prepare(`INSERT INTO teams (class_id, team_no, app_name, intro, task1, task2, task3, image, image_type, is_example, created_at, updated_at)
    VALUES (?, 0, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`),
  updateTeam: db.prepare('UPDATE teams SET app_name = ?, intro = ?, task1 = ?, task2 = ?, task3 = ?, updated_at = ? WHERE id = ?'),
  deleteResponses: db.prepare('DELETE FROM responses WHERE team_id = ?'),
  deleteTeam: db.prepare('DELETE FROM teams WHERE id = ?'),

  responses: db.prepare('SELECT seq, a1, a2, a3, a4, created_at FROM responses WHERE team_id = ? ORDER BY seq'),
  bySubmission: db.prepare('SELECT team_id FROM responses WHERE submission_id = ?'),
  insertResponse: db.prepare(`INSERT INTO responses (team_id, seq, a1, a2, a3, a4, submission_id, created_at)
    SELECT ?1, COALESCE(MAX(seq), 0) + 1, ?2, ?3, ?4, ?5, ?6, ?7 FROM responses WHERE team_id = ?1`),
};

// 클래스에 '작성 예시'(SODO) 팀이 없으면 이미지까지 넣어 준다(이미 있으면 건너뜀).
function seedExampleTeam(classId) {
  if (q.exampleOfClass.get(classId)) return;
  const now = new Date().toISOString();
  const s = SAMPLE_TEAM;
  const img = SAMPLE_IMAGE;
  q.insertExample.run(classId, s.appName, s.intro, s.task1, s.task2, s.task3, img, img ? s.imageType : null, now, now);
}
// 시작할 때, 예시가 빠진 활성 클래스에 한 번 채워 넣는다(이 기능 전에 만든 클래스 대비).
for (const c of q.classesActive.all()) seedExampleTeam(c.id);

// ── 도우미 ────────────────────────────────────────────────────────────────
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const fail = (status, error) => Object.assign(new Error(error), { status });

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readJson(req, maxBytes = MAX_BODY) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > maxBytes) { reject(fail(413, '내용이 너무 큽니다. 이미지 크기를 줄여주세요.')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!body || typeof body !== 'object') throw new Error();
        resolve(body);
      } catch { reject(fail(400, '요청 형식이 올바르지 않아요.')); }
    });
    req.on('error', reject);
  });
}

function readTeamFields(body) {
  const f = {
    appName: text(body.appName, MAX.appName), intro: text(body.intro, MAX.intro),
    task1: text(body.task1, MAX.task), task2: text(body.task2, MAX.task), task3: text(body.task3, MAX.task),
  };
  if (!f.appName || !f.intro || !f.task1 || !f.task2) throw fail(400, '앱 이름, 앱 소개, Task 1과 2는 꼭 적어주세요.');
  return f;
}

// 요청의 이미지 지정을 해석한다.
//  - body.image: data URL(data:image/png;base64,...) → 새 이미지로 교체
//  - body.removeImage === true → 이미지 제거
//  - 둘 다 없으면 null(변경 없음)
// 반환: undefined(변경 없음) | { buf: null } (제거) | { buf: Buffer, type } (교체)
function parseImageChange(body) {
  if (body.removeImage === true) return { buf: null, type: null };
  const v = body.image;
  if (typeof v !== 'string' || !v) return undefined;
  const m = /^data:([^;,]+);base64,([A-Za-z0-9+/=]+)$/.exec(v);
  if (!m || !IMAGE_TYPES[m[1]]) throw fail(400, '이미지는 PNG 또는 JPG 형식만 올릴 수 있어요.');
  let buf;
  try { buf = Buffer.from(m[2], 'base64'); } catch { throw fail(400, '이미지를 읽지 못했어요. 다시 시도해주세요.'); }
  if (!buf.length) throw fail(400, '이미지를 읽지 못했어요. 다시 시도해주세요.');
  if (buf.length > MAX_IMAGE_BYTES) throw fail(413, '이미지 용량이 너무 큽니다. 더 작은 이미지를 올려주세요.');
  return { buf, type: m[1] };
}
// 팀 저장 후 이미지 변경을 반영한다.
function applyImageChange(teamId, change) {
  if (change === undefined) return;        // 변경 없음
  q.setImage.run(change.buf, change.type, teamId);
}
// 이름·소개·태스크·이미지 수정(진행자·관리자 공용). 비밀번호는 없다.
async function updateTeamFromBody(req, team) {
  const body = await readJson(req, UPLOAD_BODY);
  const f = readTeamFields(body);
  const img = parseImageChange(body);
  q.updateTeam.run(f.appName, f.intro, f.task1, f.task2, f.task3, new Date().toISOString(), team.id);
  applyImageChange(team.id, img);
  return publicTeam(q.teamById.get(team.id));
}

// 클래스에 저장된 질문지를 꺼낸다. 비어 있거나 깨졌으면 기본 질문지로 대체.
function classQuestions(c) {
  try {
    const a = JSON.parse(c.questions);
    if (Array.isArray(a) && a.length === QUESTION_COUNT && a.every((x) => x && x.tag && x.text)) {
      return a.map((x) => ({ tag: String(x.tag), text: String(x.text) }));
    }
  } catch {}
  return DEFAULT_QUESTIONS;
}
const publicClass = (c) => ({ id: c.id, name: c.name, questions: classQuestions(c) });
const publicTeam = (t) => ({
  teamNo: t.team_no, appName: t.app_name, intro: t.intro,
  tasks: [t.task1, t.task2, t.task3].filter(Boolean),
  hasImage: Boolean(t.image_type),
});
function teamResults(team) {
  const responses = q.responses.all(team.id).map((r) => ({
    user: r.seq, answers: [r.a1, r.a2, r.a3, r.a4], createdAt: r.created_at,
  }));
  return { team: publicTeam(team), count: responses.length, responses };
}
// 삭제되지 않은(입장 가능한) 클래스만 통과시킨다.
function activeClass(cid) {
  const c = q.classGet.get(cid);
  if (!c || c.deleted_at) throw fail(404, '삭제되었거나 없는 클래스예요.');
  return c;
}

// ── 관리자 세션 / 쿠키 ─────────────────────────────────────────────────────
function getCookie(req, name) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return '';
}
function setCookie(res, name, value, maxAge, extra = '') {
  const parts = [`${name}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAge}`];
  if (COOKIE_SECURE) parts.push('Secure');
  if (extra) parts.push(extra);
  const prev = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', [...(Array.isArray(prev) ? prev : prev ? [prev] : []), parts.join('; ')]);
}
// 다른 사이트가 관리자 브라우저의 쿠키를 이용해 요청을 보내는 것(CSRF)을 막는다.
function checkOrigin(req) {
  const { origin } = req.headers;
  if (!origin) return;
  let host = '';
  try { host = new URL(origin).host; } catch {}
  if (host !== req.headers.host) throw fail(403, '허용되지 않는 요청이에요.');
}
const clientIp = (req) => String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress || '';
const isAdminEmail = (email) => !!email && ADMIN_EMAILS.includes(email.toLowerCase());

const adminSessions = new Map(); // 토큰 → { email, nickname, expires }
function currentAdmin(req) {
  const token = getCookie(req, ADMIN_COOKIE);
  const s = token && adminSessions.get(token);
  if (!s) return null;
  if (s.expires < Date.now()) { adminSessions.delete(token); return null; }
  return s;
}
function requireAdmin(req) {
  const admin = currentAdmin(req);
  if (!admin) throw fail(401, '관리자 로그인이 필요해요.');
  return admin;
}

// ── 카카오 OAuth (디자인 트리와 같은 앱 키, 콜백·세션은 UT 전용) ──────────────
function kakaoRedirectUri(req) {
  if (KAKAO.redirectUri) return KAKAO.redirectUri;
  const proto = (req.headers['x-forwarded-proto'] || (COOKIE_SECURE ? 'https' : 'http')).split(',')[0].trim();
  return `${proto}://${req.headers.host}/auth/kakao/callback`;
}
function redirect(res, location) { res.writeHead(302, { Location: location, 'Cache-Control': 'no-store' }); res.end(); }
function adminError(res, code) { redirect(res, '/#/admin?e=' + code); }

async function handleKakao(req, res, url) {
  if (url.pathname === '/auth/kakao/login') {
    if (!KAKAO.key) return adminError(res, 'config');
    const state = crypto.randomBytes(16).toString('hex');
    setCookie(res, STATE_COOKIE, state, 600);
    const p = new URLSearchParams({ client_id: KAKAO.key, redirect_uri: kakaoRedirectUri(req), response_type: 'code', state });
    return redirect(res, `${KAKAO.authOrigin}/oauth/authorize?${p}`);
  }
  if (url.pathname === '/auth/kakao/callback') {
    const saved = getCookie(req, STATE_COOKIE);
    setCookie(res, STATE_COOKIE, '', 0);
    if (!saved || url.searchParams.get('state') !== saved) return adminError(res, 'state');
    const code = url.searchParams.get('code');
    if (!code) return adminError(res, 'denied');
    let email, nickname;
    try {
      const body = new URLSearchParams({ grant_type: 'authorization_code', client_id: KAKAO.key, redirect_uri: kakaoRedirectUri(req), code });
      if (KAKAO.secret) body.set('client_secret', KAKAO.secret);
      const tr = await fetch(`${KAKAO.authOrigin}/oauth/token`, {
        method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded;charset=utf-8' },
        body, signal: AbortSignal.timeout(8000),
      });
      const tk = await tr.json();
      if (!tk.access_token) return adminError(res, 'token');
      const mr = await fetch(`${KAKAO.apiOrigin}/v2/user/me`, { headers: { authorization: `Bearer ${tk.access_token}` }, signal: AbortSignal.timeout(8000) });
      const me = await mr.json();
      const acc = me.kakao_account || {};
      email = acc.email && acc.is_email_valid && acc.is_email_verified ? String(acc.email).toLowerCase() : null;
      nickname = acc.profile?.nickname || me.properties?.nickname || '';
    } catch { return adminError(res, 'network'); }
    if (!isAdminEmail(email)) return adminError(res, 'notadmin');
    const token = crypto.randomBytes(32).toString('base64url');
    adminSessions.set(token, { email, nickname: String(nickname), expires: Date.now() + ADMIN_HOURS * 3600_000 });
    setCookie(res, ADMIN_COOKIE, token, ADMIN_HOURS * 3600);
    return redirect(res, '/#/admin');
  }
  res.writeHead(404); res.end();
}

// ── 관리자 API ──────────────────────────────────────────────────────────────
async function handleAdmin(req, res, url) {
  const { method } = req;
  const p = url.pathname;
  if (method !== 'GET') checkOrigin(req);

  if (p === '/api/admin/me' && method === 'GET') {
    const admin = currentAdmin(req);
    return sendJson(res, 200, { admin: Boolean(admin), nickname: admin?.nickname || null, kakao: Boolean(KAKAO.key) });
  }
  if (p === '/api/admin/logout' && method === 'POST') {
    adminSessions.delete(getCookie(req, ADMIN_COOKIE));
    setCookie(res, ADMIN_COOKIE, '', 0);
    return sendJson(res, 200, { admin: false });
  }

  requireAdmin(req);

  // 클래스 목록(+미지정 팀)
  if (p === '/api/admin/classes' && method === 'GET') {
    return sendJson(res, 200, {
      classes: q.classesAdmin.all().map((c) => ({ id: c.id, name: c.name, teamCount: c.teamCount, responseCount: c.responseCount })),
      unassigned: q.unassigned.all().map((t) => ({ id: t.id, appName: t.app_name, count: t.n })),
    });
  }
  // 클래스 추가
  if (p === '/api/admin/classes' && method === 'POST') {
    const name = text((await readJson(req)).name, MAX.className);
    if (!name) throw fail(400, '클래스 이름을 입력해주세요.');
    if (q.classDupe.get(name)) throw fail(409, '같은 이름의 클래스가 이미 있어요.');
    const { lastInsertRowid } = q.classInsert.run(name, new Date().toISOString(), JSON.stringify(DEFAULT_QUESTIONS));
    seedExampleTeam(Number(lastInsertRowid));   // 새 클래스에 '작성 예시'(SODO, 이미지 포함) 자동 추가
    return sendJson(res, 201, { class: publicClass(q.classGet.get(Number(lastInsertRowid))) });
  }
  // 클래스 삭제(소프트 삭제: 목록·입장에서 빠지고, 팀·답변 데이터는 보존)
  const cm = p.match(/^\/api\/admin\/classes\/(\d{1,9})$/);
  if (cm && method === 'DELETE') {
    const { changes } = q.classSoftDelete.run(new Date().toISOString(), Number(cm[1]));
    if (!changes) throw fail(404, '이미 삭제되었거나 없는 클래스예요.');
    return sendJson(res, 200, { ok: true });
  }
  // 미지정(기존) 팀을 클래스에 배정
  const am = p.match(/^\/api\/admin\/classes\/(\d{1,9})\/adopt$/);
  if (am && method === 'POST') {
    const cls = activeClass(Number(am[1]));
    const body = await readJson(req);
    const ids = Array.isArray(body.teamIds) ? body.teamIds.map(Number).filter((n) => Number.isInteger(n) && n > 0) : [];
    if (!ids.length) throw fail(400, '옮길 팀을 선택해주세요.');
    let next = q.maxTeamNo.get(cls.id).n;
    let moved = 0;
    db.exec('BEGIN');
    try {
      for (const id of ids) {
        const r = q.assignTeam.run(cls.id, next + 1, id); // 미지정 팀만 바뀐다
        if (r.changes) { next += 1; moved += 1; }
      }
      db.exec('COMMIT');
    } catch (err) { db.exec('ROLLBACK'); throw err; }
    return sendJson(res, 200, { moved });
  }

  // 참여자 질문지 수정(클래스별)
  const qm = p.match(/^\/api\/admin\/classes\/(\d{1,9})\/questions$/);
  if (qm && method === 'PUT') {
    const cls = activeClass(Number(qm[1]));
    const arr = (await readJson(req)).questions;
    if (!Array.isArray(arr) || arr.length !== QUESTION_COUNT) throw fail(400, `질문은 ${QUESTION_COUNT}개여야 해요.`);
    const qs = arr.map((x) => ({ tag: text(x && x.tag, MAX.qtag), text: text(x && x.text, MAX.qtext) }));
    if (qs.some((x) => !x.tag || !x.text)) throw fail(400, '각 질문의 제목과 내용을 모두 입력해주세요.');
    q.updateQuestions.run(JSON.stringify(qs), cls.id);
    return sendJson(res, 200, { class: publicClass(q.classGet.get(cls.id)) });
  }

  // 클래스 안의 팀 관리(앱 수정 / 팀 삭제) — 조회·응답보기는 공개 API 를 쓴다.
  const tm = p.match(/^\/api\/admin\/classes\/(\d{1,9})\/teams\/(\d{1,6})$/);
  if (tm) {
    const cls = activeClass(Number(tm[1]));
    const team = q.teamByClassNo.get(cls.id, Number(tm[2]));
    if (!team) throw fail(404, '등록되지 않은 팀이에요.');
    if (method === 'PUT') return sendJson(res, 200, { team: await updateTeamFromBody(req, team) });
    if (method === 'DELETE') {
      db.exec('BEGIN');
      try { q.deleteResponses.run(team.id); q.deleteTeam.run(team.id); db.exec('COMMIT'); }
      catch (err) { db.exec('ROLLBACK'); throw err; }
      return sendJson(res, 200, { ok: true });
    }
    throw fail(405, '지원하지 않는 요청이에요.');
  }

  throw fail(404, '없는 주소예요.');
}

// ── 공개(학생) API : 클래스 선택 + 클래스별 팀/응답 ──────────────────────────
async function handleClasses(req, res, url) {
  const { method } = req;
  // 클래스 선택 화면용 목록
  if (url.pathname === '/api/classes' && method === 'GET') {
    return sendJson(res, 200, { classes: q.classesActive.all().map(publicClass) });
  }
  const parts = url.pathname.split('/').filter(Boolean); // api / classes / cid [/ teams [/ no [/ responses]]]
  const cid = Number(parts[2]);
  if (!Number.isInteger(cid)) throw fail(404, '없는 주소예요.');
  const cls = activeClass(cid);
  const classInfo = publicClass(cls);

  // /api/classes/:cid — 클래스 정보
  if (parts.length === 3) {
    if (method === 'GET') return sendJson(res, 200, { class: classInfo });
    throw fail(405, '지원하지 않는 요청이에요.');
  }

  // /api/classes/:cid/example — 작성 예시 팀(없으면 null)
  if (parts[3] === 'example' && parts.length === 4) {
    if (method === 'GET') {
      const ex = q.exampleOfClass.get(cls.id);
      return sendJson(res, 200, { class: classInfo, team: ex ? publicTeam(ex) : null });
    }
    throw fail(405, '지원하지 않는 요청이에요.');
  }
  if (parts[3] !== 'teams') throw fail(404, '없는 주소예요.');

  // /api/classes/:cid/teams — 팀 목록 / 등록
  if (parts.length === 4) {
    if (method === 'GET') {
      return sendJson(res, 200, { class: classInfo, teams: q.teamListByClass.all(cls.id).map((t) => ({ teamNo: t.team_no, appName: t.app_name, count: t.n })) });
    }
    if (method === 'POST') {
      const body = await readJson(req, UPLOAD_BODY);
      const f = readTeamFields(body);
      const img = parseImageChange(body);
      const now = new Date().toISOString();
      const { lastInsertRowid } = q.insertTeam.run(cls.id, f.appName, f.intro, f.task1, f.task2, f.task3, now, now, cls.id);
      applyImageChange(Number(lastInsertRowid), img);
      return sendJson(res, 201, { class: classInfo, team: publicTeam(q.teamById.get(Number(lastInsertRowid))) });
    }
    throw fail(405, '지원하지 않는 요청이에요.');
  }

  // /api/classes/:cid/teams/:no [/responses|/image]
  const teamNo = Number(parts[4]);
  if (!Number.isInteger(teamNo)) throw fail(404, '없는 주소예요.');
  const team = q.teamByClassNo.get(cls.id, teamNo);
  if (!team) throw fail(404, '등록되지 않은 팀이에요.');
  const sub = parts[5]; // undefined | 'responses' | 'image'
  if (sub && sub !== 'responses' && sub !== 'image') throw fail(404, '없는 주소예요.');
  if (parts.length > (sub ? 6 : 5)) throw fail(404, '없는 주소예요.');
  // 예시 팀은 일반 팀처럼 조회·평가하지 못한다(이미지만 허용). 미리보기는 /example 로.
  if (team.is_example && sub !== 'image') throw fail(404, '등록되지 않은 팀이에요.');

  // 앱 소개 이미지(가로형 1장) — 누구나 볼 수 있다.
  if (sub === 'image' && method === 'GET') {
    const row = q.imageOf.get(team.id);
    if (!row || !row.image) throw fail(404, '이미지가 없어요.');
    res.writeHead(200, { 'Content-Type': row.image_type, 'Content-Length': row.image.length, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    return res.end(Buffer.from(row.image));
  }

  // 팀 정보 조회 / 수정(진행자: 비밀번호 없이 이름·소개·이미지·태스크 수정)
  if (!sub && method === 'GET') return sendJson(res, 200, { class: classInfo, team: publicTeam(team) });

  if (sub === 'responses' && method === 'GET') return sendJson(res, 200, { class: classInfo, ...teamResults(team) });
  if (sub === 'responses' && method === 'POST') {
    const body = await readJson(req);
    const submissionId = text(body.submissionId, MAX.id);
    if (submissionId.length < 16) throw fail(400, '요청 형식이 올바르지 않아요.');
    const answers = Array.from({ length: 4 }, (_, i) => text(Array.isArray(body.answers) ? body.answers[i] : '', MAX.answer));
    if (answers.some((a) => !a)) throw fail(400, '네 가지 항목을 모두 작성해주세요.');
    try {
      q.insertResponse.run(team.id, ...answers, submissionId, new Date().toISOString());
    } catch (err) {
      if (!q.bySubmission.get(submissionId)) throw err; // 이미 저장된 제출을 다시 보낸 경우만 성공으로 본다
    }
    return sendJson(res, 201, { ok: true });
  }
  throw fail(405, '지원하지 않는 요청이에요.');
}

async function handleApi(req, res, url) {
  if (url.pathname.startsWith('/api/admin/')) return handleAdmin(req, res, url);
  if (url.pathname === '/api/classes' || url.pathname.startsWith('/api/classes/')) return handleClasses(req, res, url);
  throw fail(404, '없는 주소예요.');
}

// ── 서버 ──────────────────────────────────────────────────────────────────
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    return res.end('ok');
  }
  if (url.pathname.startsWith('/api/')) {
    return handleApi(req, res, url).catch((err) => {
      if (!err.status) console.error(err);
      if (!res.headersSent) sendJson(res, err.status || 500, { error: err.status ? err.message : '저장하지 못했어요. 잠시 뒤 다시 시도해주세요.' });
    });
  }
  if (url.pathname.startsWith('/auth/kakao/') && req.method === 'GET') {
    return handleKakao(req, res, url).catch((err) => { if (!err.status) console.error(err); if (!res.headersSent) adminError(res, 'network'); });
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    return res.end();
  }
  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch { res.writeHead(400); return res.end(); }
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.join(PUBLIC_DIR, path.normalize(rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) { res.writeHead(403); return res.end(); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }
    const ext = path.extname(file).toLowerCase();
    res.writeHead(200, {
      'Content-Type': TYPES[ext] || 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': NO_CACHE ? 'no-store' : ext === '.html' ? 'no-cache' : 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
});

server.listen(PORT, '0.0.0.0', () => console.log(`ut listening on :${PORT}${NO_CACHE ? ' (no-cache)' : ''}`));
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => server.close(() => { db.close(); process.exit(0); }));
