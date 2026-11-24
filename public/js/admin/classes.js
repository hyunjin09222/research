// 관리자: 클래스 만들기·고치기·삭제, 공유 주소, 입장 암호, 설문지 연결, 팀 목록
import { h } from '../core/dom.js';
import { api } from '../core/api.js';
import { teamRows } from '../core/team.js';
import { head, field, submitter, actionButton, go, render, flash } from '../core/ui.js';
import { adminOnly, adminBar, surveySelect } from './common.js';
import { pdfButton } from './pdf.js';
import { shareButton } from './share.js';

export function viewClassForm(classId) {
  return adminOnly(async () => {
    const data = classId ? await api('GET', `/api/admin/classes/${classId}`) : { surveys: (await api('GET', '/api/admin/overview')).surveys };
    const c = data.class;
    const school = h('input', { id: 'school', maxlength: 60, required: true, value: c?.school ?? '' });
    const name = h('input', { id: 'name', maxlength: 60, required: true, value: c?.name ?? '' });
    const pw = h('input', { id: 'pw', maxlength: 40, minlength: 4, required: true, autocomplete: 'off', value: c?.password ?? '' });
    const desc = h('textarea', { id: 'desc', class: 'short', maxlength: 1000, value: c?.description ?? '' });
    const survey = surveySelect('survey', data.surveys, c?.surveyId);
    const s = submitter(c ? '저장하기' : '클래스 만들기', '저장하는 중…', async () => {
      const body = { school: school.value, name: name.value, password: pw.value, description: desc.value, surveyId: survey.value || null };
      const r = c ? await api('PUT', `/api/admin/classes/${c.id}`, body) : await api('POST', '/api/admin/classes', body);
      flash(c ? '저장했어요.' : '클래스를 만들었어요. 아래 주소와 입장 암호를 학생들에게 알려 주세요.');
      go(`/admin/classes/${r.class.id}`, true);
    });
    return [
      adminBar(c ? [[c.name, `/admin/classes/${c.id}`], ['수정']] : [['새 클래스']]),
      head(null, c ? '클래스 수정하기' : '새 클래스 만들기'),
      h('form', { onsubmit: s.onsubmit },
        field('school', '학교', school, { hint: '예) 디자인트리고등학교' }),
        field('name', '클래스 이름', name, { hint: '예) 2026 UX 디자인 3반' }),
        field('pw', '입장 암호', pw, { hint: '4글자 이상. 학생들이 클래스에 들어갈 때 넣어요. 바꾸면 이미 들어온 사람도 새 암호를 넣어야 해요.' }),
        field('desc', '클래스 설명', desc, { optional: true, hint: '참여자가 클래스 화면 맨 위에서 읽어요.' }),
        field('survey', '평가 설문지', survey, { hint: data.surveys.length ? '이 클래스의 모든 팀이 이 설문지로 평가받아요.' : '아직 만든 설문지가 없어요. 설문지를 만든 뒤 연결해도 돼요.' }),
        s.block),
    ];
  });
}

// 입장 암호 보기 + 바로 다시 정하기. 바꾸면 이미 들어온 사람도 새 암호를 넣어야 한다.
function passwordBlock(c) {
  const box = h('div', { class: 'pw-box' });
  const showView = () => box.replaceChildren(h('div', { class: 'row' },
    h('p', {}, '입장 암호 ', h('b', { class: 'pw' }, c.password || '(없음)')),
    h('button', { class: 'btn sm', type: 'button', onclick: showEdit }, '암호 바꾸기')));
  function showEdit() {
    const pw = h('input', { id: 'newpw', maxlength: 40, minlength: 4, required: true, autocomplete: 'off', value: c.password, 'aria-label': '새 입장 암호' });
    const msg = h('p', { class: 'msg', role: 'alert' });
    const save = h('button', { class: 'btn sm primary', type: 'submit' }, '저장');
    box.replaceChildren(h('form', { onsubmit: async (e) => {
      e.preventDefault();
      if (pw.value.trim() === c.password) return showView();
      if (!confirm('암호를 바꾸면 이미 들어온 사람도 새 암호를 넣어야 해요. 바꿀까요?')) return;
      save.disabled = true; msg.textContent = '';
      try {
        const r = await api('PUT', `/api/admin/classes/${c.id}`, { passwordOnly: true, password: pw.value });
        c.password = r.class.password; showView();
      } catch (err) { msg.textContent = err.message; save.disabled = false; }
    } },
      h('label', { for: 'newpw' }, '새 입장 암호', h('span', { class: 'hint' }, '4글자 이상')), pw,
      h('div', { class: 'btns' }, save, h('button', { class: 'btn sm', type: 'button', onclick: showView }, '취소')),
      msg));
    pw.focus(); pw.select();
  }
  showView();
  return box;
}

// 클래스 주소 카드: 주소 · 입장 암호. 오른쪽 위 공유 아이콘을 누르면 공유 팝업(URL 복사 · SNS)이 열린다.
function shareBlock(c) {
  return h('section', { class: 'card' },
    h('div', { class: 'row' }, h('h2', {}, '클래스 주소'), shareButton(c)),
    h('p', { class: 'sub' }, '주소와 입장 암호를 함께 알려 주세요. 암호를 넣고 들어온 사람은 누구나 팀을 만들고 평가를 남길 수 있어요.'),
    h('input', { readonly: true, value: `${location.origin}/c/${c.code}`, 'aria-label': '클래스 주소', onfocus: (e) => e.target.select() }),
    passwordBlock(c),
    h('div', { class: 'btns' }, h('a', { class: 'btn sm', href: `/c/${c.code}`, target: '_blank', rel: 'noopener' }, '학생 화면 열어 보기')));
}

export function viewClass(classId) {
  return adminOnly(async () => {
    const url = `/api/admin/classes/${classId}`;
    const { class: c, survey, teams, surveys } = await api('GET', url);
    // 설문지 연결은 고르기만 하면 바로 저장된다.
    const sel = surveySelect('map', surveys, c.surveyId);
    const mapMsg = h('p', { class: 'sub tight', role: 'status' });
    sel.addEventListener('change', async () => {
      sel.disabled = true; mapMsg.textContent = '저장하는 중…';
      try { await api('PUT', url, { mapOnly: true, surveyId: sel.value || null }); flash('설문지 연결을 바꿨어요.'); render(); }
      catch (err) { mapMsg.textContent = err.message; sel.disabled = false; }
    });
    const total = teams.reduce((n, t) => n + t.count, 0);
    return [
      adminBar([[c.name]]),
      head(c.school, c.name, c.description),
      shareBlock(c),
      h('section', { class: 'card' },
        h('label', { for: 'map' }, '평가 설문지', h('span', { class: 'hint' }, '고르면 바로 연결돼요. 이미 받은 평가는 그대로 남아요.')),
        sel, mapMsg,
        survey && h('p', { class: 'tight' }, h('a', { class: 'link', href: `/admin/surveys/${survey.id}` }, `‘${survey.title}’ 질문 ${survey.items.length}개 보기 · 고치기`))),
      h('section', { class: 'section' },
        h('h2', {}, '팀 목록'),
        h('p', { class: 'sub list-meta' }, `팀 ${teams.length}개 · 평가 ${total}개`),
        teamRows(teams, (t) => `/admin/teams/${t.id}`)),
      h('div', { class: 'stack section' },
        pdfButton('클래스 전체 평가 PDF 다운로드', async () => {
          const d = await api('GET', `${url}/results`);
          return { title: `${d.class.name} 평가 결과`, teams: d.teams };
        }),
        h('a', { class: 'btn', href: `/admin/classes/${c.id}/edit` }, '클래스 수정하기'),
        actionButton('클래스 삭제하기', 'danger', `‘${c.name}’ 클래스와 팀 ${teams.length}개, 평가 ${total}개를 모두 삭제할까요? 되돌릴 수 없어요.`, async () => {
          await api('DELETE', url, {}); flash('클래스를 삭제했어요.'); go('/admin', true);
        })),
    ];
  });
}
