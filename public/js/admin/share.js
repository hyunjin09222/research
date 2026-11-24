// 클래스 공유: 공유 아이콘 → 팝업(URL 복사 · 휴대폰 공유 · SNS)
import { h, enc } from '../core/dom.js';

const SVG = 'http://www.w3.org/2000/svg';
function icon(paths, size = 22) {
  const svg = document.createElementNS(SVG, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  for (const d of paths) { const p = document.createElementNS(SVG, 'path'); p.setAttribute('d', d); svg.append(p); }
  return svg;
}
// 공유 아이콘(점 세 개를 선으로 이은 모양), 닫기(X)
const SHARE_ICON = ['M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', 'M8.6 13.5l6.8 4', 'M15.4 6.5l-6.8 4'];
const CLOSE_ICON = ['M18 6L6 18', 'M6 6l12 12'];

// SNS: [이름, 바탕색, 글자색, 첫 글자, 공유 주소]
const snsList = (link, text) => [
  ['X', '#000000', '#FFFFFF', 'X', `https://twitter.com/intent/tweet?text=${enc(text)}&url=${enc(link)}`],
  ['페이스북', '#1877F2', '#FFFFFF', 'f', `https://www.facebook.com/sharer/sharer.php?u=${enc(link)}`],
  ['라인', '#06C755', '#FFFFFF', 'L', `https://social-plugins.line.me/lineit/share?url=${enc(link)}`],
  ['밴드', '#2DB400', '#FFFFFF', 'B', `https://band.us/plugin/share?body=${enc(`${text}\n${link}`)}&route=${enc(location.host)}`],
];

function openDialog(c) {
  const link = `${location.origin}/c/${c.code}`;
  const text = `${c.school} ${c.name} 사용성 테스트에 참여해주세요.`;
  const status = h('p', { class: 'ok share-status', role: 'status', 'aria-live': 'polite' });
  const input = h('input', { readonly: true, value: link, 'aria-label': '클래스 주소', onfocus: (e) => e.target.select() });
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); }
    catch { input.focus(); input.select(); document.execCommand('copy'); }
    status.textContent = '주소를 복사했어요. 입장 암호도 함께 알려 주세요.';
  };
  const tile = (label, bg, fg, mark, attrs) => h(attrs.href ? 'a' : 'button', { class: 'share-tile', ...attrs },
    h('span', { class: 'share-mark', style: `background:${bg};color:${fg}` }, mark), h('span', {}, label));

  const dialog = h('dialog', { class: 'share-dialog', 'aria-labelledby': 'share-title' },
    h('div', { class: 'row' },
      h('h2', { id: 'share-title' }, '클래스 공유하기'),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': '닫기', onclick: () => dialog.close() }, icon(CLOSE_ICON))),
    h('p', { class: 'sub' }, `${c.school} · ${c.name}`),
    h('div', { class: 'share-copy' }, input, h('button', { class: 'btn sm primary', type: 'button', onclick: copy }, 'URL 복사')),
    status,
    h('div', { class: 'share-grid' },
      // 휴대폰에서는 기기 공유 창(카카오톡·메시지 등 설치된 앱)을 쓸 수 있다
      navigator.share && tile('카카오톡 등', '#FEE500', '#191919', '…', { type: 'button', onclick: () => navigator.share({ title: c.name, text, url: link }).catch(() => {}) }),
      snsList(link, text).map(([label, bg, fg, mark, href]) => tile(label, bg, fg, mark, { href, target: '_blank', rel: 'noopener noreferrer' }))),
    h('p', { class: 'hint share-note' }, '입장 암호는 공유 글에 들어가지 않아요. 학생들에게 따로 알려 주세요.'));
  // 바깥(어두운 부분)을 누르면 닫는다. Esc 로도 닫힌다.
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

// 공유 아이콘 버튼
export const shareButton = (c) => h('button', { class: 'icon-btn share-btn', type: 'button', title: '클래스 공유하기', 'aria-label': '클래스 공유하기', 'aria-haspopup': 'dialog', onclick: () => openDialog(c) }, icon(SHARE_ICON));
