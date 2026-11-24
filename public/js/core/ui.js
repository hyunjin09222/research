// 모든 화면이 함께 쓰는 틀: 주소 이동, 위쪽 막대, 제목, 폼 버튼, 자동 새로고침, 화면 바꾸기.
import { h } from './dom.js';
import { sessionSlot } from './session.js';

// 화면 묶음 사이에 넘기는 값: '이전'·'처음으로' 목적지, 다음 화면 맨 위에 보여 줄 알림, 자동 새로고침 타이머
const state = { back: null, home: null, flash: null, timer: null };
let renderer = () => {};
export const setRenderer = (fn) => { renderer = fn; };
export const render = () => renderer();

// 주소를 바꾸고 화면을 다시 그린다(새로고침 없이).
export function go(to, replace) {
  history[replace ? 'replaceState' : 'pushState'](null, '', to);
  render();
}
// 다음 화면 맨 위에 한 번 보여 줄 알림(예: '저장했어요.')
export const flash = (msg) => { state.flash = msg; };

// 위쪽 막대 + 현재 위치. 오른쪽에는 관리자로 로그인했으면 어느 화면에서든 '로그아웃'이 나온다.
// base 는 이 화면 묶음의 처음(공개 화면은 클래스, 관리자는 관리자 홈).
// '이전'은 경로에서 주소가 있는 가장 가까운 앞 단계로 가고, 페이지 맨 끝에 텍스트로만 붙는다 → show() 가 처리.
export function topBar(crumbs = [], { base = ['홈', '/'], right } = {}) {
  const path = [base, ...crumbs];
  state.back = path.length > 1 ? path.slice(0, -1).reverse().find(([, href]) => href)?.[1] || base[1] : null;
  state.home = path.length > 1 ? base[1] : null;
  return [
    // 왼쪽 위 tree. 는 어느 화면에서든 메인(클래스 목록)으로 간다.
    h('header', { class: 'top' }, h('a', { class: 'logo', href: '/', 'aria-label': 'tree. 메인으로' }, 'tree.'), h('nav', {}, right ?? sessionSlot())),
    // 현재 위치 줄은 없는 화면에서도 같은 높이로 비워 둬서, 모든 화면의 제목이 같은 높이에서 시작한다.
    path.length > 1
      ? h('nav', { class: 'trail', 'aria-label': '현재 위치' },
          h('ol', {}, path.map(([label, href], i) => h('li', i === path.length - 1 ? { 'aria-current': 'page' } : {},
            href && i < path.length - 1 ? h('a', { href }, label) : label))))
      : h('div', { class: 'trail', 'aria-hidden': 'true' }),
  ];
}

export const head = (eyebrow, title, desc) => h('header', { class: 'head' },
  eyebrow && h('div', { class: 'eyebrow' }, eyebrow), h('h1', {}, title), desc && h('p', { class: 'sub pre' }, desc));

export const field = (id, label, input, { hint, optional } = {}) => h('div', { class: 'field' },
  h('label', { for: id }, label, optional && h('span', { class: 'opt' }, '선택'), hint && h('span', { class: 'hint' }, hint)), input);

// 제출 버튼: 처리 중에는 비활성화, 실패하면 입력을 그대로 둔 채 메시지만 보여준다. run 이 빈 메시지로 실패하면 조용히 취소.
export function submitter(label, busyLabel, run) {
  const msg = h('p', { class: 'msg', role: 'alert' });
  const btn = h('button', { class: 'btn primary', type: 'submit' }, label);
  const onsubmit = async (e) => {
    e.preventDefault();
    if (btn.disabled) return;
    btn.disabled = true; btn.textContent = busyLabel; msg.textContent = '';
    try { await run(); }
    catch (err) { msg.textContent = err.message; btn.disabled = false; btn.textContent = label; }
  };
  return { onsubmit, block: h('div', { class: 'actions' }, btn, msg) };
}

// 삭제처럼 한 번 누르는 버튼(확인 → 실행 → 실패하면 메시지)
export function actionButton(label, cls, confirmText, run) {
  const msg = h('p', { class: 'msg', role: 'alert' });
  const btn = h('button', { class: `btn ${cls}`, type: 'button', onclick: async () => {
    if (confirmText && !confirm(confirmText)) return;
    btn.disabled = true; msg.textContent = '';
    try { await run(); } catch (err) { msg.textContent = err.message; btn.disabled = false; }
  } }, label);
  return [btn, msg];
}

// 10초마다 새로 불러와 다시 그린다. 탭이 가려져 있으면 쉬고, 화면을 떠나면(anchor 가 빠지면) 멈춘다.
export function poll(anchor, run, ms = 10_000) {
  clearInterval(state.timer);
  const timer = state.timer = setInterval(async () => {
    if (!anchor.isConnected) return clearInterval(timer);
    if (document.hidden) return;
    try { await run(); } catch {}
  }, ms);
}
export const stopPolling = () => clearInterval(state.timer);

// 화면 내용을 바꾼다. 알림(flash)은 제목 위에, '이전'은 맨 끝에 텍스트로만 붙인다.
export function show(view) {
  const nodes = [view].flat(Infinity).filter(Boolean);
  if (state.flash) {
    const at = nodes.findIndex((n) => n.classList?.contains('head'));
    nodes.splice(at < 0 ? 0 : at, 0, h('p', { class: 'ok', role: 'status' }, state.flash));
    state.flash = null;
  }
  if (state.back) nodes.push(h('nav', { class: 'backrow' },
    h('a', { class: 'back', href: state.back }, '‹ 이전'),
    state.home && state.home !== state.back && h('a', { class: 'btn link home', href: state.home }, '처음으로')));
  document.getElementById('root').replaceChildren(...nodes);
  window.scrollTo(0, 0);
}

// 새 화면을 그리기 전에 앞 화면의 흔적을 지운다.
export function resetScreen() { stopPolling(); state.back = state.home = null; }

// 오류 화면
export const errorView = (err, retry = true) => [topBar(), h('p', { class: 'msg' }, err.message),
  h('div', { class: 'actions stack' },
    retry && h('button', { class: 'btn', type: 'button', onclick: render }, '다시 시도하기'),
    h('a', { class: 'btn', href: '/' }, '메인으로'))];
