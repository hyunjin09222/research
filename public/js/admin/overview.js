// 관리자 첫 화면: 클래스 목록 + 설문지 목록
import { h } from '../core/dom.js';
import { api } from '../core/api.js';
import { head } from '../core/ui.js';
import { adminOnly, adminBar } from './common.js';

export function viewAdmin() {
  return adminOnly(async (me) => {
    if (location.search) history.replaceState(null, '', '/admin'); // 로그인 오류 코드(?e=) 지우기
    const { classes, surveys } = await api('GET', '/api/admin/overview');
    const row = (href, title, hint) => h('a', { class: 'btn choice', href }, h('span', {}, title, h('span', { class: 'hint' }, hint)));
    return [
      adminBar([]),
      head(null, '관리자', me.nickname ? `${me.nickname} 님으로 들어와 있어요.` : null),
      h('section', {},
        h('h2', {}, `클래스 ${classes.length}`),
        h('div', { class: 'stack' },
          classes.map((c) => row(`/admin/classes/${c.id}`, c.name,
            `${c.school} · ${c.surveyTitle ? `설문지: ${c.surveyTitle}` : '설문지 없음'} · 팀 ${c.teams} · 평가 ${c.responses}`)),
          h('a', { class: 'btn primary', href: '/admin/classes/new' }, '+ 새 클래스 만들기'))),
      h('section', { class: 'section' },
        h('h2', {}, `설문지 ${surveys.length}`),
        h('div', { class: 'stack' },
          surveys.map((s) => row(`/admin/surveys/${s.id}`, s.title,
            `질문 ${s.items}개 · ${s.classes ? `클래스 ${s.classes}곳에서 사용 중` : '연결된 클래스 없음'}`)),
          h('a', { class: 'btn', href: '/admin/surveys/new' }, '+ 새 설문지 만들기'))),
    ];
  });
}
