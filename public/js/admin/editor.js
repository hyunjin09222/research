// 위지윅 질문 편집기(관리자만). 굵게·기울임·밑줄·소제목·목록·링크. 붙여넣은 글도 허용한 서식만 남긴다.
import { h } from '../core/dom.js';
import { richNodes, cleanHtml } from '../core/rich.js';

export function richEditor(html, label) {
  const area = h('div', { class: 'rte-area rich', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': label, 'data-placeholder': '질문을 적어주세요' });
  area.append(richNodes(html));
  const exec = (cmd, val) => { area.focus(); document.execCommand(cmd, false, val); };
  const tools = [
    ['B', '굵게', () => exec('bold')], ['I', '기울임', () => exec('italic')], ['U', '밑줄', () => exec('underline')],
    ['제목', '소제목', () => exec('formatBlock', 'h3')], ['본문', '본문', () => exec('formatBlock', 'p')],
    ['• 목록', '글머리 목록', () => exec('insertUnorderedList')], ['1. 목록', '번호 목록', () => exec('insertOrderedList')],
    ['링크', '링크 넣기', () => {
      const url = prompt('링크 주소를 넣어주세요 (https://…)');
      if (url && /^https?:\/\//i.test(url.trim())) exec('createLink', url.trim());
      else if (url) alert('https:// 로 시작하는 주소만 넣을 수 있어요.');
    }],
    ['서식 지우기', '서식 지우기', () => { exec('removeFormat'); exec('unlink'); }],
  ];
  const bar = h('div', { class: 'rte-bar', role: 'toolbar', 'aria-label': `${label} 서식` }, tools.map(([text, title, run]) =>
    // mousedown 기본 동작을 막아야 버튼을 눌러도 글의 선택 영역이 풀리지 않는다.
    h('button', { type: 'button', title, 'aria-label': title, onmousedown: (e) => e.preventDefault(), onclick: run },
      text.length === 1 ? h(text.toLowerCase(), {}, text) : text)));
  area.addEventListener('focus', () => document.execCommand('defaultParagraphSeparator', false, 'p'));
  area.addEventListener('paste', (e) => {
    e.preventDefault();
    const htmlData = e.clipboardData.getData('text/html');
    if (htmlData) document.execCommand('insertHTML', false, cleanHtml(htmlData));
    else document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
  });
  area.addEventListener('drop', (e) => e.preventDefault()); // 이미지 끌어넣기 막음
  return { el: h('div', { class: 'rte' }, bar, area), value: () => cleanHtml(area.innerHTML), empty: () => !area.textContent.trim() };
}
