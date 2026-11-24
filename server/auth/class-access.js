// 클래스 입장(암호). 암호를 맞히면 클래스별 입장 쿠키를 준다.
// 쿠키 값은 (클래스 코드 + 지금 암호)의 서명이라 DB 를 따로 보지 않고 확인할 수 있고, 암호를 바꾸면 모두 다시 입력해야 한다.
const crypto = require('node:crypto');
const { SECRET } = require('../db');
const { ENTER_DAYS, MAX } = require('../config');
const { fail, text, getCookie, setCookie, clientIp } = require('../http');
const { currentAdmin } = require('./admin');

const cookieName = (c) => `utc_${c.code}`;
const tokenOf = (c) => crypto.createHmac('sha256', SECRET).update(`${c.code}:${c.password}`).digest('base64url');
// 길이와 상관없이 같은 시간에 비교한다(글자를 하나씩 맞혀 보는 공격 방지)
const same = (a, b) => crypto.timingSafeEqual(
  crypto.createHash('sha256').update(String(a)).digest(), crypto.createHash('sha256').update(String(b)).digest());

// 암호가 없는 클래스, 입장 쿠키가 맞는 사람, 관리자는 들어갈 수 있다(쿠키 확인이 가장 싸서 먼저 본다).
const canEnter = (req, c) => !c.password || same(getCookie(req, cookieName(c)), tokenOf(c)) || Boolean(currentAdmin(req));

// 암호를 마구 넣어 보는 것을 막는다: 같은 IP·클래스에서 10분에 10번까지.
const WINDOW = 10 * 60_000, LIMIT = 10;
const tries = new Map();
setInterval(() => { const t = Date.now(); for (const [k, e] of tries) if (e.until < t) tries.delete(k); }, WINDOW).unref();

function enter(req, res, c, password) {
  const key = `${clientIp(req)}|${c.code}`, t = Date.now();
  const e = tries.get(key);
  if (!e || e.until < t) tries.set(key, { n: 1, until: t + WINDOW });
  else if (++e.n > LIMIT) throw fail(429, '암호를 너무 많이 틀렸어요. 10분 뒤에 다시 시도해주세요.');
  if (c.password && !same(text(password, MAX.password), c.password)) throw fail(403, '암호가 맞지 않아요.');
  tries.delete(key);
  setCookie(res, cookieName(c), tokenOf(c), ENTER_DAYS * 86400);
}

module.exports = { canEnter, enter };
