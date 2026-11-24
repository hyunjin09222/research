// 관리자 화면 공통: 로그인 확인, 위쪽 막대, 설문지 선택 상자
import { h } from '../core/dom.js';
import { topBar, head } from '../core/ui.js';
import { getMe, forgetMe } from '../core/session.js';

export const ADMIN = ['관리자', '/admin'];
const ERRORS = {
  notadmin: '이 카카오 계정은 관리자로 등록되어 있지 않아요.',
  config: '카카오 로그인이 아직 설정되지 않았어요. 관리자에게 문의해주세요.',
  state: '로그인 요청이 만료됐어요. 다시 시도해주세요.',
  denied: '카카오 로그인이 취소됐어요.',
  token: '카카오 인증에 실패했어요. 다시 시도해주세요.',
  network: '카카오 서버에 연결하지 못했어요. 잠시 뒤 다시 시도해주세요.',
};

function viewLogin(notice) {
  return [
    topBar([], { base: ADMIN }),
    head(null, '관리자 로그인', '관리자 카카오 계정으로 로그인해주세요. 디자인 트리 로그인과는 별개로, 이 페이지에서 따로 로그인해요.'),
    notice && h('p', { class: 'msg login-msg', role: 'alert' }, notice),
    h('div', { class: 'stack' }, h('a', { class: 'btn kakao', href: '/auth/kakao/login' }, '카카오로 로그인')),
  ];
}

// 로그인 상태는 한 번 확인하면 기억해 둔다(관리자 화면을 옮길 때마다 묻지 않는다). 401 을 받으면 잊는다.
export async function adminOnly(build) {
  const me = await getMe();
  if (!me.admin) {
    const e = new URLSearchParams(location.search).get('e'); // 카카오 콜백이 /admin?e=코드 로 돌아오면 그 사유를 보여준다
    return viewLogin(e && (ERRORS[e] || '로그인하지 못했어요. 다시 시도해주세요.'));
  }
  try { return await build(me); }
  catch (err) { if (err.status === 401) { forgetMe(); return viewLogin('로그인이 끝났어요. 다시 로그인해주세요.'); } throw err; }
}

export const adminBar = (crumbs) => topBar(crumbs, { base: ADMIN });

export const surveySelect = (id, surveys, current) => h('select', { id }, h('option', { value: '' }, '연결 안 함'),
  surveys.map((s) => h('option', { value: s.id, selected: s.id === current }, s.title)));
