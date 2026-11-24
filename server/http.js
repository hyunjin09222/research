// HTTP 도우미: JSON 주고받기, 쿠키, 요청 출처 확인, 압축.
const zlib = require('node:zlib');
const { COOKIE_SECURE, MAX_BODY } = require('./config');

const fail = (status, error) => Object.assign(new Error(error), { status });
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const now = () => new Date().toISOString();
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// 브라우저가 받을 수 있는 압축 방식(br 우선)
function encodingOf(req) {
  const ae = String(req?.headers['accept-encoding'] || '');
  return /\bbr\b/.test(ae) ? 'br' : /\bgzip\b/.test(ae) ? 'gzip' : null;
}
const compress = (buf, enc) => (enc === 'br'
  ? zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } })
  : zlib.gzipSync(buf, { level: 6 }));

// JSON 응답. 1KB 가 넘으면 압축해서 보낸다(관리자 결과 화면처럼 큰 응답).
function sendJson(res, status, body) {
  let buf = Buffer.from(JSON.stringify(body));
  const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'Accept-Encoding' };
  const enc = buf.length > 1024 && encodingOf(res.req);
  if (enc) { buf = compress(buf, enc); headers['Content-Encoding'] = enc; }
  headers['Content-Length'] = buf.length;
  res.writeHead(status, headers);
  res.end(buf);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(fail(413, '내용이 너무 길어요.')); req.destroy(); return; }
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

function getCookie(req, name) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return '';
}
function setCookie(res, name, value, maxAge) {
  const parts = [`${name}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAge}`];
  if (COOKIE_SECURE) parts.push('Secure');
  const prev = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', [...(Array.isArray(prev) ? prev : prev ? [prev] : []), parts.join('; ')]);
}

// 다른 사이트가 이 사이트 쿠키를 이용해 요청을 보내는 것(CSRF)을 막는다. 값을 바꾸는 요청마다 부른다.
function checkOrigin(req) {
  const { origin } = req.headers;
  if (!origin) return;
  let host = '';
  try { host = new URL(origin).host; } catch {}
  if (host !== req.headers.host) throw fail(403, '허용되지 않는 요청이에요.');
}

function redirect(res, location) { res.writeHead(302, { Location: location, 'Cache-Control': 'no-store' }); res.end(); }
// 프록시(OpenLiteSpeed)가 붙인 X-Forwarded-For 의 마지막 값이 실제 접속 주소다.
const clientIp = (req) => String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress || '';
const originOf = (req) => {
  const proto = (req.headers['x-forwarded-proto'] || (COOKIE_SECURE ? 'https' : 'http')).split(',')[0].trim();
  return `${proto}://${req.headers.host}`;
};

module.exports = {
  fail, text, now, escapeHtml, encodingOf, compress, sendJson, readJson,
  getCookie, setCookie, checkOrigin, redirect, clientIp, originOf,
};
