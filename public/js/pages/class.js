// 클래스(암호를 넣고 들어온 누구나): 팀 목록 · 팀 만들기 · 익명 평가 작성과 제출
import { h, store, newId } from '../core/dom.js';
import { api } from '../core/api.js';
import { rich } from '../core/rich.js';
import { pad2, teamLabel, teamRows } from '../core/team.js';
import { topBar, head, field, submitter, poll, show, go, flash } from '../core/ui.js';

const classBase = (c) => [c.name, `/c/${c.code}`];
const ANON_NOTE = ['작성자 정보는 저장되지 않아요. 누가 작성했는지 아무도 알 수 없어요.', '제출한 평가는 수정할 수 없어요.'];
const anonNote = (title) => h('div', { class: 'note' }, title && h('p', { class: 'note-title' }, title), h('ul', {}, ANON_NOTE.map((t) => h('li', {}, t))));

// 어느 팀에 평가를 냈는지는 서버가 아니라 이 브라우저에만 저장한다(서버는 누가 썼는지 모른다).
const doneKey = (code) => `ut-done-${code}`;
const doneSet = (code) => new Set(store.get(doneKey(code)) || []);
const markDone = (code, teamId) => store.set(doneKey(code), [...doneSet(code).add(teamId)]);

export async function viewClass(code) {
  const data = await api('GET', `/api/classes/${code}`);
  const c = data.class;
  const list = h('div', {});
  const paint = (teams) => {
    const done = doneSet(code);
    list.replaceChildren(
      h('p', { class: 'sub list-meta' }, teams.length ? `팀 ${teams.length}개 · 내가 평가한 팀 ${teams.filter((t) => done.has(t.id)).length}개` : ''),
      teamRows(teams, (t) => `/c/${code}/t/${t.id}`, done));
  };
  paint(data.teams);
  // 다른 사람이 만든 팀과 평가 수를 10초마다 반영한다(팀 목록만 가볍게 받는다).
  poll(list, async () => paint((await api('GET', `/api/classes/${code}/teams`)).teams));
  return [
    topBar([], { base: classBase(c) }),
    head(c.school, c.name, c.description),
    !data.survey && h('p', { class: 'note gap' }, '아직 평가 설문지가 준비되지 않았어요. 팀은 먼저 만들어 둘 수 있어요.'),
    h('section', {}, h('h2', {}, '팀 목록'), list),
    h('div', { class: 'stack section' }, h('a', { class: 'btn primary', href: `/c/${code}/new` }, '+ 우리 팀 만들기')),
  ];
}

export async function viewTeamNew(code) {
  const { class: c } = await api('GET', `/api/classes/${code}`);
  const name = h('input', { id: 'name', maxlength: 40, required: true });
  const intro = h('textarea', { id: 'intro', maxlength: 600 });
  const s = submitter('팀 만들기', '만드는 중…', async () => {
    const { team } = await api('POST', `/api/classes/${code}/teams`, { name: name.value, intro: intro.value });
    flash(`${teamLabel(team)}을 만들었어요.`);
    go(`/c/${code}`);
  });
  return [
    topBar([['팀 만들기']], { base: classBase(c) }),
    head(null, '우리 팀 만들기', '팀 번호는 만든 순서대로 자동으로 정해져요. 만든 팀은 이 클래스의 팀 목록에 바로 보여요.'),
    h('form', { onsubmit: s.onsubmit },
      field('name', '팀 이름', name, { hint: '앱 이름이나 팀 이름을 적어주세요.' }),
      field('intro', '팀 · 앱 소개', intro, { optional: true, hint: '평가하는 사람이 먼저 읽을 내용이에요. 앱 소개나 해볼 일(태스크)을 적어주세요.' }),
      s.block),
  ];
}

export async function viewEvaluate(code, teamId) {
  const data = await api('GET', `/api/classes/${code}`);
  const c = data.class;
  const team = data.teams.find((t) => t.id === teamId);
  if (!team) throw new Error('없는 팀이에요. 팀 목록에서 다시 골라주세요.');
  const top = topBar([[pad2(team.no)]], { base: classBase(c) });
  const intro = team.intro && h('section', { class: 'card gap' }, h('p', { class: 'pre' }, team.intro));
  const back = h('div', { class: 'stack section' }, h('a', { class: 'btn primary', href: `/c/${code}` }, '다른 팀 평가하기'));

  if (doneSet(code).has(team.id)) return [top, head(null, teamLabel(team)), intro, anonNote('이 팀에는 이미 평가를 제출했어요.'), back];
  const { survey } = data;
  if (!survey?.items.length) return [top, head(null, teamLabel(team)), intro, h('p', { class: 'note' }, '아직 평가 설문지가 준비되지 않았어요. 잠시 뒤 다시 들어와 주세요.'), back];

  // 작성 중인 답은 이 기기에 임시 저장해서, 새로고침하거나 제출에 실패해도 사라지지 않게 한다.
  const draftKey = `ut-draft-${code}-${team.id}`;
  const draft = store.get(draftKey) || { id: newId(), answers: {} };
  const areas = survey.items.map((it) => h('textarea', {
    id: `q${it.id}`, maxlength: 5000, required: it.required, value: draft.answers[it.id] || '', placeholder: '의견을 적어주세요',
    oninput: (e) => { draft.answers[it.id] = e.target.value; store.set(draftKey, draft); },
  }));
  const s = submitter('평가 제출하기', '제출하는 중…', async () => {
    if (!confirm('제출한 평가는 수정할 수 없어요. 이대로 제출할까요?')) throw new Error('');
    const answers = Object.fromEntries(survey.items.map((it, i) => [it.id, areas[i].value]));
    await api('POST', `/api/classes/${code}/teams/${team.id}/responses`, { submissionId: draft.id, answers });
    markDone(code, team.id);
    store.del(draftKey);
    show(viewSubmitted(c, team));
  });
  return [
    top,
    head(null, teamLabel(team)),
    intro,
    anonNote(),
    h('form', { class: 'section', onsubmit: s.onsubmit },
      h('header', { class: 'survey-head' }, h('h2', {}, survey.title), survey.description && h('p', { class: 'sub pre' }, survey.description)),
      survey.items.map((it, i) => h('div', { class: 'field' },
        h('label', { for: `q${it.id}` },
          h('span', { class: 'qnum' }, `질문 ${i + 1}`), !it.required && h('span', { class: 'opt' }, '선택'),
          rich(it.question)),
        areas[i])),
      s.block),
  ];
}

function viewSubmitted(c, team) {
  return [
    topBar([[pad2(team.no)], ['제출 완료']], { base: classBase(c) }),
    h('div', { class: 'center' },
      h('h1', {}, '평가가 제출됐어요.'),
      h('p', { class: 'sub' }, `${teamLabel(team)}에 평가를 남겼어요. 고마워요!`)),
    anonNote(),
    h('div', { class: 'stack section' }, h('a', { class: 'btn primary', href: `/c/${c.code}` }, '다른 팀 평가하기')),
  ];
}
