// ut — 수업용 사용성 테스트. 외부 패키지 없음(Node 24 내장 http · node:sqlite).
// 운영: ut-prod (https://ut.designtree.co.kr), 개발: ut-dev (https://ut.designtree.co.kr:8080)
//
// 하는 일: 관리자가 설문지(질문 여러 개)와 클래스(학교 · 이름 · 입장 암호)를 만들고, 클래스에 설문지를 하나 연결한다.
// 메인 화면의 클래스를 골라 암호를 넣고 들어온 사람은 누구나 팀을 만들고, 팀을 골라 익명으로 평가를 남긴다(수정 불가).
//
// 파일 구성
//   config.js               환경변수 · 입력 길이 제한
//   http.js                 JSON · 쿠키 · 출처 확인 · 압축 도우미
//   db.js                   SQLite 연결 · 표 만들기 · 예전 구조 고치기
//   models/                 surveys · classes · teams(평가 포함): SQL 과 입력 검사
//   auth/admin.js           관리자 카카오 로그인 · 세션
//   auth/class-access.js    클래스 암호 입장
//   routes/public.js        참여자 API      routes/admin.js   관리자 API
//   static.js               화면 파일(해시 주소 · 압축 · 캐시 · 보안 헤더)
const http = require('node:http');
const { PORT, DEV } = require('./config');
const { db } = require('./db');
const { sendJson } = require('./http');
const { handleKakao, loginError } = require('./auth/admin');
const publicApi = require('./routes/public');
const adminApi = require('./routes/admin');
const classes = require('./models/classes');
const { serveIndex, serveAsset, warm } = require('./static');

function apiError(res, err) {
  if (!err.status) console.error(err);
  if (!res.headersSent) sendJson(res, err.status || 500, { error: err.status ? err.message : '처리하지 못했어요. 잠시 뒤 다시 시도해주세요.' });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = url.pathname;
  if (p === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('ok'); }
  if (p.startsWith('/api/')) {
    const handler = p.startsWith('/api/admin/') ? adminApi : publicApi;
    return handler(req, res, url).catch((err) => apiError(res, err));
  }
  if (p.startsWith('/auth/kakao/') && req.method === 'GET') {
    return handleKakao(req, res, url).catch((err) => { console.error(err); if (!res.headersSent) loginError(res, 'network'); });
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }); return res.end(); }
  // 확장자가 없는 주소(/, /admin, /c/<코드> …)는 모두 화면(index.html)이고, 브라우저가 주소를 읽어 화면을 고른다.
  if (!/\.[a-z0-9]+$/i.test(p)) return serveIndex(req, res, url, classes.byCode);
  return serveAsset(req, res, url);
});

warm(); // 화면 파일을 미리 읽고 압축해 둔다
server.keepAliveTimeout = 65_000; // 프록시(OpenLiteSpeed)의 연결 재사용 시간보다 길게
server.listen(PORT, '0.0.0.0', () => console.log(`ut listening on :${PORT}${DEV ? ' (dev)' : ''}`));
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => server.close(() => { db.close(); process.exit(0); }));
