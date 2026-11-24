// 관리자 로그인: UT 가 직접 카카오 OAuth 를 돌려, 허용된 관리자 이메일이면 UT 자체 세션 쿠키를 발급한다.
// 디자인 트리와 같은 카카오 앱 키를 쓰지만 디자인 트리 쿠키는 읽지 않는다(세션은 완전히 따로).
const crypto = require('node:crypto');
const { db } = require('../db');
const { KAKAO, ADMIN_EMAILS, ADMIN_HOURS } = require('../config');
const { fail, getCookie, setCookie, redirect, originOf } = require('../http');

const ADMIN_COOKIE = 'ut_admin';  // UT 관리자 세션 쿠키
const STATE_COOKIE = 'ut_oauth';  // OAuth CSRF 방지용 state 쿠키

// 세션은 DB 에 두어 컨테이너를 다시 띄워도 로그인이 유지된다. 쿠키 값 대신 해시만 저장한다.
const q = {
  get: db.prepare('SELECT email, nickname, expires FROM admin_sessions WHERE token_hash = ?'),
  put: db.prepare('INSERT INTO admin_sessions (token_hash, email, nickname, expires) VALUES (?, ?, ?, ?)'),
  del: db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?'),
  purge: db.prepare('DELETE FROM admin_sessions WHERE expires < ?'),
};
const hashToken = (t) => crypto.createHash('sha256').update(t).digest('hex');
const isAdminEmail = (email) => !!email && ADMIN_EMAILS.includes(email.toLowerCase());

function currentAdmin(req) {
  if (req.admin !== undefined) return req.admin; // 한 요청 안에서는 한 번만 확인
  const token = getCookie(req, ADMIN_COOKIE);
  let s = token ? q.get.get(hashToken(token)) : null;
  // 기한이 지났거나 허용 목록에서 빠진 이메일의 세션은 지운다
  if (s && (s.expires < Date.now() || !isAdminEmail(s.email))) { q.del.run(hashToken(token)); s = null; }
  return (req.admin = s || null);
}
function requireAdmin(req) {
  const admin = currentAdmin(req);
  if (!admin) throw fail(401, '관리자 로그인이 필요해요.');
  return admin;
}
function logout(req, res) {
  const token = getCookie(req, ADMIN_COOKIE);
  if (token) q.del.run(hashToken(token));
  setCookie(res, ADMIN_COOKIE, '', 0);
}

// ── 카카오 OAuth ──
const callbackUri = (req) => KAKAO.redirectUri || `${originOf(req)}/auth/kakao/callback`;
const loginError = (res, code) => redirect(res, `/admin?e=${code}`);

async function fetchKakaoUser(req, code) {
  const body = new URLSearchParams({ grant_type: 'authorization_code', client_id: KAKAO.key, redirect_uri: callbackUri(req), code });
  if (KAKAO.secret) body.set('client_secret', KAKAO.secret);
  const tr = await fetch(`${KAKAO.authOrigin}/oauth/token`, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded;charset=utf-8' },
    body, signal: AbortSignal.timeout(8000),
  });
  const tk = await tr.json();
  if (!tk.access_token) return null;
  const mr = await fetch(`${KAKAO.apiOrigin}/v2/user/me`, { headers: { authorization: `Bearer ${tk.access_token}` }, signal: AbortSignal.timeout(8000) });
  const me = await mr.json();
  const acc = me.kakao_account || {};
  return {
    // 카카오가 인증한 이메일만 믿는다
    email: acc.email && acc.is_email_valid && acc.is_email_verified ? String(acc.email).toLowerCase() : null,
    nickname: String(acc.profile?.nickname || me.properties?.nickname || ''),
  };
}

async function handleKakao(req, res, url) {
  // 로그인 시작: state 쿠키를 심고 카카오 인증 페이지로 보낸다.
  if (url.pathname === '/auth/kakao/login') {
    if (!KAKAO.key) return loginError(res, 'config');
    const state = crypto.randomBytes(16).toString('hex');
    setCookie(res, STATE_COOKIE, state, 600);
    const p = new URLSearchParams({ client_id: KAKAO.key, redirect_uri: callbackUri(req), response_type: 'code', state });
    return redirect(res, `${KAKAO.authOrigin}/oauth/authorize?${p}`);
  }
  // 콜백: state 확인 → 코드 교환 → 이메일 확인 → 허용 목록이면 UT 세션 발급.
  if (url.pathname === '/auth/kakao/callback') {
    const saved = getCookie(req, STATE_COOKIE);
    setCookie(res, STATE_COOKIE, '', 0);
    if (!saved || url.searchParams.get('state') !== saved) return loginError(res, 'state');
    const code = url.searchParams.get('code');
    if (!code) return loginError(res, 'denied');
    let user;
    try { user = await fetchKakaoUser(req, code); } catch { return loginError(res, 'network'); }
    if (!user) return loginError(res, 'token');
    if (!isAdminEmail(user.email)) return loginError(res, 'notadmin');
    const token = crypto.randomBytes(32).toString('base64url');
    q.purge.run(Date.now());
    q.put.run(hashToken(token), user.email, user.nickname, Date.now() + ADMIN_HOURS * 3600_000);
    setCookie(res, ADMIN_COOKIE, token, ADMIN_HOURS * 3600);
    return redirect(res, '/admin');
  }
  res.writeHead(404); res.end();
}

module.exports = { currentAdmin, requireAdmin, logout, handleKakao, loginError, kakaoReady: () => Boolean(KAKAO.key) };
