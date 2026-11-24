// 화면 파일 내보내기.
// - public/ 의 파일마다 내용 해시를 매겨 /js/x.js?v=<해시> 주소로 내보낸다. 이 주소는 내용이 바뀌면 함께 바뀌므로
//   브라우저가 1년 동안 캐시해도 된다(immutable). 해시 없이 오면 매번 확인(ETag → 304).
// - 화면 코드(ES 모듈)끼리는 './core/dom.js' 처럼 해시 없이 서로를 부르므로, index.html 에 import map 을 넣어
//   '/js/core/dom.js' → '/js/core/dom.js?v=<해시>' 로 바꿔 부르게 한다. 빌드 도구 없이 캐시를 깨는 방법.
// - 글자 파일(js·css·svg)은 미리 br·gzip 으로 압축해 둔다.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { PUBLIC_DIR, DEV } = require('./config');
const { encodingOf, compress, escapeHtml, originOf } = require('./http');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2',
};
const TEXT = new Set(['.css', '.js', '.json', '.svg', '.txt']);
const TEMPLATE = 'index.html';
// 첫 화면에 바로 필요한 모듈은 미리 받아 두게 한다(관리자 모듈은 관리자 화면에서만 불러온다).
const PRELOAD = (p) => /^\/js\/(main|core\/|pages\/)/.test(p);

function walk(dir, base = '') {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const rel = `${base}/${d.name}`;
    if (d.isDirectory()) return walk(path.join(dir, d.name), rel);
    return d.isFile() && !d.name.startsWith('.') ? [rel] : [];
  });
}

function build() {
  const files = new Map();
  for (const rel of walk(PUBLIC_DIR)) {
    if (rel === `/${TEMPLATE}`) continue;
    const ext = path.extname(rel).toLowerCase();
    const buf = fs.readFileSync(path.join(PUBLIC_DIR, rel));
    const hash = crypto.createHash('sha256').update(buf).digest('base64url').slice(0, 10);
    const f = { buf, hash, type: TYPES[ext] || 'application/octet-stream' };
    if (TEXT.has(ext) && buf.length > 512 && !DEV) { // 운영: 한 번만 최고 압축
      f.br = zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } });
      f.gzip = zlib.gzipSync(buf, { level: 9 });
    }
    files.set(rel, f);
  }
  const url = (p) => (files.has(p) ? `${p}?v=${files.get(p).hash}` : p);
  const imports = {};
  for (const p of files.keys()) if (p.startsWith('/js/')) imports[p] = url(p);
  const importMap = JSON.stringify({ imports });
  const tags = [
    `<link rel="icon" href="${url('/favicon.svg')}" type="image/svg+xml">`,
    `<link rel="stylesheet" href="${url('/css/app.css')}">`,
    `<script type="importmap">${importMap}</script>`,
    ...[...files.keys()].filter(PRELOAD).map((p) => `<link rel="modulepreload" href="${url(p)}">`),
    `<script type="module" src="${url('/js/main.js')}"></script>`,
  ].join('\n  ');
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'sha256-${crypto.createHash('sha256').update(importMap).digest('base64')}'`,
    "style-src 'self' 'unsafe-inline'", // 화면 코드가 요소에 style 속성을 쓴다
    "img-src 'self' data:", "connect-src 'self'", "font-src 'self'",
    "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
  ].join('; ');
  return { files, template: fs.readFileSync(path.join(PUBLIC_DIR, TEMPLATE), 'utf8'), tags, csp, stamp: stampOf() };
}

// 개발 모드에서는 요청마다 파일 목록·수정 시각을 보고, 바뀌었으면 다시 읽는다.
function stampOf() {
  return walk(PUBLIC_DIR).map((rel) => { const s = fs.statSync(path.join(PUBLIC_DIR, rel)); return `${rel}:${s.mtimeMs}:${s.size}`; }).join('|');
}
let cache = null;
function assets() {
  if (!cache || (DEV && stampOf() !== cache.stamp)) cache = build();
  return cache;
}

const SECURITY = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin' };

function send(req, res, buf, headers, pre = {}) {
  const enc = encodingOf(req);
  let body = buf;
  if (enc && pre[enc]) body = pre[enc];
  else if (enc && pre.compressible && buf.length > 512) body = compress(buf, enc);
  if (body !== buf) headers['Content-Encoding'] = enc;
  headers['Content-Length'] = body.length;
  headers.Vary = 'Accept-Encoding';
  res.writeHead(200, { ...SECURITY, ...headers });
  res.end(req.method === 'HEAD' ? undefined : body);
}

// 화면(index.html). 클래스 공유 주소는 SNS 미리보기에 클래스 이름이 나오도록 제목과 og 태그를 채운다.
function serveIndex(req, res, url, classByCode) {
  const a = assets();
  const m = url.pathname.match(/^\/c\/([a-z0-9]{4,16})(?:\/|$)/);
  const c = m && classByCode(m[1]);
  const title = c ? `${c.name} · 사용성 테스트` : '사용성 테스트';
  const desc = c ? `${c.school} ${c.name} — 팀을 고르고 사용성 테스트 평가를 남겨주세요.` : '수업용 사용성 테스트 평가';
  const head = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(desc)}">`,
    c && `<meta property="og:type" content="website">`,
    c && `<meta property="og:title" content="${escapeHtml(title)}">`,
    c && `<meta property="og:description" content="${escapeHtml(desc)}">`,
    c && `<meta property="og:url" content="${escapeHtml(`${originOf(req)}/c/${c.code}`)}">`,
    a.tags,
  ].filter(Boolean).join('\n  ');
  const html = Buffer.from(a.template.replace('<!--ut:head-->', head));
  send(req, res, html, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-cache', 'Content-Security-Policy': a.csp }, { compressible: true });
}

// 그 밖의 파일. ?v=<해시> 가 맞으면 오래 캐시, 아니면 ETag 로 확인.
function serveAsset(req, res, url) {
  let rel;
  try { rel = path.posix.normalize(decodeURIComponent(url.pathname)); } catch { res.writeHead(400); return res.end(); }
  const f = assets().files.get(rel);
  if (!f) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY }); return res.end('Not Found'); }
  const etag = `"${f.hash}"`;
  const cacheControl = DEV ? 'no-cache'
    : url.searchParams.get('v') === f.hash ? 'public, max-age=31536000, immutable' : 'no-cache';
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, { ETag: etag, 'Cache-Control': cacheControl }); return res.end(); }
  send(req, res, f.buf, { 'Content-Type': f.type, 'Cache-Control': cacheControl, ETag: etag }, { br: f.br, gzip: f.gzip, compressible: TEXT.has(path.extname(rel)) });
}

module.exports = { serveIndex, serveAsset, warm: assets };
