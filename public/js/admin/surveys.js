// 관리자: 설문지 만들기·고치기·삭제. 제목·설명 + 질문(위지윅)/답변(텍스트) 쌍 여러 개.
import { h } from '../core/dom.js';
import { api } from '../core/api.js';
import { head, field, submitter, actionButton, go, flash } from '../core/ui.js';
import { adminOnly, adminBar } from './common.js';
import { richEditor } from './editor.js';

// 질문 카드 목록(추가·삭제·위아래 이동)
function itemList(initial) {
  const wrap = h('div', {});
  const items = [];
  const renumber = () => items.forEach((it, i) => {
    it.num.textContent = `질문 ${i + 1}`;
    it.up.disabled = i === 0; it.down.disabled = i === items.length - 1; it.del.disabled = items.length === 1;
  });
  const move = (it, d) => {
    const i = items.indexOf(it), j = i + d;
    [items[i], items[j]] = [items[j], items[i]];
    wrap.replaceChildren(...items.map((x) => x.card));
    renumber(); it.card.scrollIntoView({ block: 'nearest' });
  };
  function add(src, focus) {
    const it = { id: src?.id ?? null, editor: richEditor(src?.question ?? '', '질문 내용') };
    it.req = h('input', { type: 'checkbox', checked: src ? src.required : true });
    it.num = h('span', { class: 'qnum' });
    it.up = h('button', { class: 'btn sm', type: 'button', 'aria-label': '위로', onclick: () => move(it, -1) }, '↑');
    it.down = h('button', { class: 'btn sm', type: 'button', 'aria-label': '아래로', onclick: () => move(it, 1) }, '↓');
    it.del = h('button', { class: 'btn sm danger', type: 'button', onclick: () => {
      if (!it.editor.empty() && !confirm('이 질문을 지울까요?')) return;
      items.splice(items.indexOf(it), 1); it.card.remove(); renumber();
    } }, '삭제');
    it.card = h('article', { class: 'card qcard' },
      h('div', { class: 'row' }, it.num, h('div', { class: 'btns' }, it.up, it.down, it.del)),
      it.editor.el,
      h('div', { class: 'fake-answer' }, '답변 (참여자가 글로 적어요)'),
      h('label', { class: 'check' }, it.req, '꼭 답해야 하는 질문'));
    items.push(it); wrap.append(it.card); renumber();
    if (focus) { it.card.scrollIntoView({ block: 'center' }); it.card.querySelector('.rte-area').focus(); }
  }
  (initial?.length ? initial : [null]).forEach((x) => add(x));
  return {
    el: wrap, add,
    values() {
      const empty = items.findIndex((it) => it.editor.empty());
      if (empty >= 0) throw new Error(`질문 ${empty + 1}이 비어 있어요.`);
      return items.map((it) => ({ id: it.id, question: it.editor.value(), required: it.req.checked }));
    },
  };
}

export function viewSurvey(surveyId) {
  return adminOnly(async () => {
    const data = surveyId ? await api('GET', `/api/admin/surveys/${surveyId}`) : null;
    const sv = data?.survey;
    const title = h('input', { id: 'title', maxlength: 80, required: true, value: sv?.title ?? '' });
    const desc = h('textarea', { id: 'sdesc', class: 'short', maxlength: 1000, value: sv?.description ?? '' });
    const list = itemList(sv?.items);
    const s = submitter(sv ? '설문지 저장하기' : '설문지 만들기', '저장하는 중…', async () => {
      const body = { title: title.value, description: desc.value, items: list.values() };
      const r = sv ? await api('PUT', `/api/admin/surveys/${sv.id}`, body) : await api('POST', '/api/admin/surveys', body);
      flash('설문지를 저장했어요.');
      go(`/admin/surveys/${r.survey.id}`, true);
    });
    const used = data?.classes || [];
    return [
      adminBar([[sv ? sv.title : '새 설문지']]),
      head('설문지', sv ? '설문지 고치기' : '새 설문지 만들기', '질문마다 참여자가 글로 답을 적어요. 질문은 굵게·목록·링크 등으로 꾸밀 수 있어요.'),
      used.length && h('p', { class: 'note gap' }, `이 설문지를 쓰는 클래스: ${used.join(', ')}. 질문을 고쳐도 이미 받은 평가는 제출 당시 질문과 함께 남아요.`),
      h('form', { onsubmit: s.onsubmit },
        field('title', '설문지 제목', title),
        field('sdesc', '설문지 설명', desc, { optional: true, hint: '참여자가 질문 위에서 읽어요.' }),
        h('div', { class: 'section' }, h('h2', {}, '질문'), list.el,
          h('button', { class: 'btn add-item', type: 'button', onclick: () => list.add(null, true) }, '+ 질문 추가')),
        s.block),
      sv && h('div', { class: 'stack section' },
        actionButton('설문지 삭제하기', 'danger', `‘${sv.title}’ 설문지를 삭제할까요? 되돌릴 수 없어요.`, async () => {
          await api('DELETE', `/api/admin/surveys/${sv.id}`, {}); flash('설문지를 삭제했어요.'); go('/admin', true);
        })),
    ];
  });
}
