// 팀 표시(참여자 화면과 관리자 화면이 함께 쓴다)
import { h } from './dom.js';

export const pad2 = (n) => `${String(n).padStart(2, '0')}팀`;
export const teamLabel = (t) => `${pad2(t.no)} · ${t.name}`;

// 팀 목록: 팀마다 평가 수, 이 브라우저에서 평가한 팀이면 '작성 완료'
export function teamRows(teams, hrefOf, done = new Set()) {
  return teams.length
    ? h('div', { class: 'stack' }, teams.map((t) => h('a', { class: 'btn choice', href: hrefOf(t) },
        h('span', {}, teamLabel(t), h('span', { class: 'hint' }, `평가 ${t.count}개`)),
        done.has(t.id) && h('span', { class: 'badge' }, '작성 완료'))))
    : h('p', { class: 'sub' }, '아직 만든 팀이 없어요.');
}
