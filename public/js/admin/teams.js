// 관리자: 팀 결과(구글 설문지의 '응답' 탭처럼 질문별 / 응답별), 팀 정보 고치기·삭제
import { h, when, short } from '../core/dom.js';
import { api } from '../core/api.js';
import { rich, plainOf } from '../core/rich.js';
import { pad2, teamLabel } from '../core/team.js';
import { head, field, submitter, actionButton, poll, go, render, flash } from '../core/ui.js';
import { adminOnly, adminBar } from './common.js';
import { pdfButton } from './pdf.js';

// 질문 하나에 달린 답들 [[응답, 답], …]
const answersFor = (d, qid) => d.responses.map((r) => [r, r.items.find((it) => it.id === qid)?.a]).filter(([, a]) => a);

let mode = 'question'; // 보기 방식은 화면을 옮겨도 기억한다
function resultsBlock(url, data) {
  const who = (r) => h('span', { class: 'who' }, `응답 ${r.user}`);
  const body = (d, open) => {
    if (!d.count) return h('p', { class: 'sub empty' }, '아직 제출된 평가가 없어요. 새 평가가 들어오면 자동으로 표시돼요.');
    if (mode === 'question') {
      return d.questions.map((qn, i) => {
        const rows = answersFor(d, qn.id);
        return h('article', { class: 'card qcard' },
          h('span', { class: 'qnum' }, `질문 ${i + 1}`), rich(qn.question), h('p', { class: 'sub n' }, `답변 ${rows.length}개`),
          rows.map(([r, a]) => h('div', { class: 'answer' }, who(r), h('p', { class: 'pre' }, a))));
      });
    }
    const num = new Map(d.questions.map((qn, i) => [qn.id, i + 1]));
    return d.responses.map((r) => h('details', { 'data-user': r.user, open: open.has(String(r.user)) },
      h('summary', {}, h('span', {}, `응답 ${r.user}`), h('span', { class: 'sub' }, when(r.createdAt))),
      h('div', { class: 'answers' }, r.items.map((it) =>
        h('div', { class: 'answer' }, h('b', {}, `질문 ${num.get(it.id)} · ${short(plainOf(it.q))}`), h('p', { class: 'pre' }, it.a || '—'))))));
  };
  const count = h('p', { class: 'count' });
  const list = h('div', {});
  const tabs = [['question', '질문별'], ['user', '응답별']].map(([key, label]) =>
    h('button', { type: 'button', onclick: () => { mode = key; paint(data); } }, label));
  function paint(d) {
    data = d;
    const open = new Set([...list.querySelectorAll('details[open]')].map((el) => el.dataset.user));
    count.textContent = `평가 ${d.count}개`;
    tabs.forEach((t, i) => t.setAttribute('aria-pressed', String((i === 0) === (mode === 'question'))));
    list.replaceChildren(...[body(d, open)].flat());
  }
  paint(data);
  // 새 평가가 있을 때만 다시 그린다(펼쳐 둔 응답·스크롤이 흔들리지 않게)
  poll(list, async () => { const d = await api('GET', url); if (d.count !== data.count) paint(d); });
  return [
    h('section', { class: 'card' }, count, h('p', { class: 'sub' }, '익명으로 받은 평가 수예요. 새 평가는 자동으로 추가돼요.')),
    h('section', { class: 'section' }, h('div', { class: 'seg', role: 'group', 'aria-label': '보기 방식' }, tabs), list),
  ];
}

export function viewTeam(teamId) {
  return adminOnly(async () => {
    const url = `/api/admin/teams/${teamId}`;
    const data = await api('GET', url);
    const { class: c, team } = data;
    const name = h('input', { id: 'name', maxlength: 40, required: true, value: team.name });
    const intro = h('textarea', { id: 'intro', maxlength: 600, value: team.intro });
    const s = submitter('팀 정보 저장하기', '저장하는 중…', async () => {
      await api('PUT', url, { name: name.value, intro: intro.value });
      flash('팀 정보를 저장했어요.'); render();
    });
    return [
      adminBar([[c.name, `/admin/classes/${c.id}`], [pad2(team.no)]]),
      head(c.name, teamLabel(team), team.intro),
      resultsBlock(url, data),
      h('div', { class: 'section' },
        pdfButton('이 팀 평가 PDF 다운로드', async () => ({ title: `${c.name} · ${teamLabel(team)} 평가 결과`, teams: [await api('GET', url)] }))),
      h('details', { class: 'section' },
        h('summary', {}, '팀 정보 고치기 · 삭제'),
        h('div', { class: 'details-body' },
          h('form', { onsubmit: s.onsubmit },
            field('name', '팀 이름', name),
            field('intro', '팀 · 앱 소개', intro, { optional: true }),
            s.block),
          actionButton('이 팀 삭제하기', 'danger', `${teamLabel(team)} 팀과 받은 평가 ${data.count}개를 모두 삭제할까요? 되돌릴 수 없어요.`, async () => {
            await api('DELETE', url, {}); flash('팀을 삭제했어요.'); go(`/admin/classes/${c.id}`, true);
          }))),
    ];
  });
}
