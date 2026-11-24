// PDF 내보내기: 외부 라이브러리 없이, 정리한 문서를 새 창으로 띄우고 브라우저 인쇄(= PDF로 저장)를 부른다.
import { h } from '../core/dom.js';
import { rich } from '../core/rich.js';
import { teamLabel } from '../core/team.js';

const REPORT_CSS = `
  * { box-sizing: border-box; }
  body { font-family: "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif; color: #111; margin: 0; padding: 32px; line-height: 1.6; word-break: keep-all; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  .meta { color: #666; font-size: 13px; margin: 0 0 28px; }
  .team { margin-bottom: 28px; page-break-before: always; }
  .team:first-of-type { page-break-before: avoid; }
  .team > h2 { font-size: 18px; border-bottom: 2px solid #111; padding-bottom: 6px; margin: 0 0 10px; }
  .intro { white-space: pre-wrap; margin: 0 0 8px; }
  .rcount { font-weight: 700; margin: 0 0 12px; }
  .q { border: 1px solid #ddd; border-radius: 8px; padding: 12px 14px; margin-bottom: 10px; }
  .q .tag { font-size: 12px; font-weight: 700; color: #555; margin: 0 0 4px; }
  .q .rich { font-size: 13px; color: #333; margin-bottom: 8px; }
  .q .rich p, .q .rich ul, .q .rich ol { margin: 0 0 4px; }
  .a { padding: 6px 0; border-top: 1px solid #eee; page-break-inside: avoid; }
  .a b { font-size: 11px; color: #888; display: block; }
  .a p { white-space: pre-wrap; margin: 0; }
  .empty { color: #888; }
  @media print { body { padding: 0; } }
`;

const answersFor = (t, qid) => t.responses.map((r) => [r, r.items.find((it) => it.id === qid)?.a]).filter(([, a]) => a);

function openReport(title, teams) {
  const w = window.open('', '_blank');
  if (!w) { alert('새 창이 차단됐어요. 브라우저에서 팝업을 허용한 뒤 다시 시도해주세요.'); return; }
  const d = w.document;
  d.title = title;
  const total = teams.reduce((n, t) => n + t.count, 0);
  const style = d.createElement('style'); style.textContent = REPORT_CSS; d.head.appendChild(style);
  const body = h('div', {},
    h('h1', {}, title),
    h('p', { class: 'meta' }, `${new Date().toLocaleString('ko-KR')} · 팀 ${teams.length} · 전체 평가 ${total}개`),
    teams.map((t) => h('section', { class: 'team' },
      h('h2', {}, teamLabel(t.team)),
      t.team.intro && h('p', { class: 'intro' }, t.team.intro),
      h('p', { class: 'rcount' }, `평가 ${t.count}개`),
      t.count
        ? t.questions.map((qn, i) => h('div', { class: 'q' },
            h('p', { class: 'tag' }, `질문 ${i + 1}`), rich(qn.question),
            answersFor(t, qn.id).map(([r, a]) => h('div', { class: 'a' }, h('b', {}, `응답 ${r.user}`), h('p', {}, a)))))
        : h('p', { class: 'empty' }, '아직 제출된 평가가 없어요.'))));
  d.body.appendChild(d.importNode(body, true));
  w.focus();
  setTimeout(() => w.print(), 350); // 레이아웃이 그려진 뒤 인쇄 대화상자를 연다(여기서 'PDF로 저장' 선택)
}

// 버튼: 누르면 내용을 불러와 PDF(인쇄) 창을 연다. 처리 중에는 비활성화.
export function pdfButton(label, load) {
  const btn = h('button', { class: 'btn', type: 'button', onclick: async () => {
    btn.disabled = true; btn.textContent = '준비하는 중…';
    try { const { title, teams } = await load(); openReport(title, teams); }
    catch (err) { alert(err.message); }
    btn.disabled = false; btn.textContent = label;
  } }, label);
  return btn;
}
