// 관리자 로그인 상태. 공통 헤더(ui.js topBar)와 관리자 화면이 함께 쓴다.
// 페이지를 처음 열 때 한 번 확인하고 기억해 둔다. 로그아웃하거나 서버가 401 을 주면 잊는다.
import { h } from './dom.js';
import { api } from './api.js';
import { render } from './ui.js';

let me = null, pending = null;
export async function getMe(fresh) {
  if (fresh || !me) {
    pending ||= api('GET', '/api/admin/me').finally(() => { pending = null; });
    me = await pending;
  }
  return me;
}
export const forgetMe = () => { me = null; };

// 헤더 오른쪽 자리: 관리자로 로그인했으면 '로그아웃'. 상태를 아직 모르면 확인한 뒤 채운다(화면 그리기를 기다리게 하지 않는다).
export function sessionSlot() {
  const slot = h('span', { class: 'session' });
  const fill = () => slot.replaceChildren(...(me?.admin ? [logoutButton()] : []));
  if (me) fill(); else getMe().then(fill, () => {});
  return slot;
}

// 로그아웃하면 지금 화면을 다시 그린다(관리자 화면이면 로그인 화면으로 바뀐다).
const logoutButton = () => h('button', { class: 'btn link', type: 'button', onclick: async () => {
  try { await api('POST', '/api/admin/logout', {}); } catch {}
  me = { admin: false };
  render();
} }, '로그아웃');
