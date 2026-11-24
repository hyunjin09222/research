// 위지윅으로 쓴 질문 보여 주기. 저장된 HTML 에서 허용한 태그·속성만 새로 만들어 붙인다
// (스크립트·이벤트 속성·스타일은 모두 버린다). 서버의 보안 헤더(CSP)도 인라인 스크립트를 한 번 더 막는다.
import { h } from './dom.js';

const RICH_TAGS = new Set(['P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'UL', 'OL', 'LI', 'A', 'H3', 'H4', 'BLOCKQUOTE']);
const DROP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'IFRAME', 'OBJECT', 'EMBED', 'NOSCRIPT', 'SVG', 'MATH', 'HEAD', 'TITLE', 'META', 'LINK']);
const parse = (html) => new DOMParser().parseFromString(`<body>${html || ''}</body>`, 'text/html').body; // 스크립트가 실행되지 않는 별도 문서

export function richNodes(html, doc = document) {
  const out = doc.createDocumentFragment();
  (function walk(from, to) {
    for (const n of from.childNodes) {
      if (n.nodeType === 3) { to.append(doc.createTextNode(n.data)); continue; }
      if (n.nodeType !== 1 || DROP_TAGS.has(n.tagName)) continue;
      // 붙여넣은 글의 div 는 문단으로 바꾸고, 그 밖의 모르는 태그는 껍데기만 벗긴다.
      const tag = n.tagName === 'DIV' ? 'P' : n.tagName;
      if (!RICH_TAGS.has(tag)) { walk(n, to); continue; }
      const el = doc.createElement(tag);
      if (tag === 'A') {
        const href = (n.getAttribute('href') || '').trim();
        if (/^(https?:|mailto:)/i.test(href)) { el.setAttribute('href', href); el.setAttribute('target', '_blank'); el.setAttribute('rel', 'noopener noreferrer'); }
      }
      walk(n, el);
      to.append(el);
    }
  })(parse(html), out);
  return out;
}

export const rich = (html, cls = '') => h('div', { class: `rich ${cls}` }, richNodes(html));
export const cleanHtml = (html) => { const d = h('div'); d.append(richNodes(html)); return d.innerHTML; };
export const plainOf = (html) => parse(html).textContent.replace(/\s+/g, ' ').trim();
