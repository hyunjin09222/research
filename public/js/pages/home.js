// 메인: 학교별 클래스 목록 → 고르면 암호를 넣고 들어간다.
import { h } from '../core/dom.js';
import { api } from '../core/api.js';
import { topBar, head, field, submitter, render } from '../core/ui.js';

export async function viewHome() {
  const { classes } = await api('GET', '/api/classes');
  const bySchool = Map.groupBy ? Map.groupBy(classes, (c) => c.school) : classes.reduce((m, c) => m.set(c.school, [...(m.get(c.school) || []), c]), new Map());
  return [
    topBar(),
    head(null, '사용성 테스트', '우리 클래스를 골라 암호를 넣고 들어가세요. 클래스에서 우리 팀을 만들고, 다른 팀의 앱을 평가할 수 있어요.'),
    classes.length
      ? [...bySchool].map(([school, list]) => h('section', { class: 'school' },
          h('h2', {}, school || '학교 미정'),
          h('div', { class: 'stack' }, list.map((c) => h('a', { class: 'btn choice', href: `/c/${c.code}` }, h('span', {}, c.name))))))
      : h('p', { class: 'sub' }, '아직 열린 클래스가 없어요.'),
  ];
}

// 클래스 입장: 암호를 맞히면 서버가 이 브라우저에 입장 쿠키를 준다(30일). 그 뒤 같은 주소를 다시 그린다.
export function viewClassEnter(c) {
  const pw = h('input', { id: 'pw', type: 'password', maxlength: 40, required: true, autocomplete: 'off', autocapitalize: 'off' });
  const s = submitter('입장하기', '확인하는 중…', async () => {
    await api('POST', `/api/classes/${c.code}/enter`, { password: pw.value });
    render();
  });
  setTimeout(() => pw.focus(), 0);
  return [
    topBar([[c.name]]),
    head(c.school, c.name, '이 클래스는 암호를 넣어야 들어갈 수 있어요. 암호는 선생님께 받아주세요.'),
    h('form', { onsubmit: s.onsubmit }, field('pw', '클래스 암호', pw), s.block),
  ];
}
