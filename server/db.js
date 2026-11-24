// 데이터베이스: SQLite(node:sqlite) 연결, 표 만들기, 예전 구조 고치기.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { DATA_DIR } = require('./config');

fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, 'ut.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 3000;');

const columns = (table) => db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);

// 예전 버전(클래스 없이 팀 번호 + 고정 질문 4개)의 표는 새 구조와 맞지 않아 지운다. (운영에는 이 데이터가 없다)
if (columns('teams').includes('team_no')) db.exec('DROP TABLE IF EXISTS responses; DROP TABLE IF EXISTS teams;');

db.exec(`
  CREATE TABLE IF NOT EXISTS surveys (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  -- 설문의 질문. 질문은 위지윅 HTML, 답은 텍스트. 질문을 고쳐도 id 가 유지돼 결과가 같은 질문으로 묶인다.
  CREATE TABLE IF NOT EXISTS survey_items (
    id INTEGER PRIMARY KEY,
    survey_id INTEGER NOT NULL REFERENCES surveys(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    question TEXT NOT NULL,
    required INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS classes (
    id INTEGER PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,          -- 공유 주소 /c/<code>. 순서대로 매기지 않아 다른 클래스 주소를 짐작할 수 없다
    school TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
    password TEXT NOT NULL DEFAULT '',  -- 학생에게 알려 주는 입장 암호(관리자가 다시 볼 수 있게 그대로 저장)
    survey_id INTEGER REFERENCES surveys(id),
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS teams (
    id INTEGER PRIMARY KEY,
    class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
    no INTEGER NOT NULL,                -- 클래스 안에서 만든 순서 → '01팀', '02팀' …
    name TEXT NOT NULL, intro TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    UNIQUE (class_id, no)
  );
  -- 익명 응답. 작성자 정보는 저장하지 않는다. 제출 당시의 질문을 함께 저장해, 설문을 나중에 고쳐도 결과가 흐트러지지 않는다.
  CREATE TABLE IF NOT EXISTS responses (
    id INTEGER PRIMARY KEY,
    team_id INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
    seq INTEGER NOT NULL,               -- 팀별 제출 순서 → '응답 1', '응답 2' …
    items TEXT NOT NULL,                -- JSON [{ id, q, a }]
    submission_id TEXT NOT NULL UNIQUE, -- 같은 제출을 다시 보내도 한 번만 저장
    created_at TEXT NOT NULL,
    UNIQUE (team_id, seq)
  );
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS admin_sessions (
    token_hash TEXT PRIMARY KEY,        -- 쿠키 값 그대로가 아니라 SHA-256 만 저장한다
    email TEXT NOT NULL, nickname TEXT NOT NULL, expires INTEGER NOT NULL
  );
`);
// 학교·암호 칸이 없던 때 만든 클래스 표에 칸을 더한다(빈 값 → 암호 없이 열림, 관리자가 고쳐 저장하면 채워진다).
for (const col of ['school', 'password']) {
  if (!columns('classes').includes(col)) db.exec(`ALTER TABLE classes ADD COLUMN ${col} TEXT NOT NULL DEFAULT ''`);
}
db.exec(`
  CREATE INDEX IF NOT EXISTS survey_items_by_survey ON survey_items (survey_id, position);
  CREATE INDEX IF NOT EXISTS classes_by_survey ON classes (survey_id);
  CREATE INDEX IF NOT EXISTS classes_by_school ON classes (school, name);
`);

function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (err) { db.exec('ROLLBACK'); throw err; }
}

// 쿠키 서명용 비밀값. 처음 한 번 만들어 DB 에 둔다(재시작해도 클래스 입장 상태가 유지된다).
const SECRET = (() => {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'secret'").get();
  if (row) return row.value;
  const v = crypto.randomBytes(32).toString('hex');
  db.prepare("INSERT INTO settings (key, value) VALUES ('secret', ?)").run(v);
  return v;
})();

module.exports = { db, tx, SECRET };
