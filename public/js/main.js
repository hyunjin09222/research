// 시작점: 주소를 읽어 맞는 화면을 그린다.
// 참여자 화면(메인 · 클래스)은 처음부터 받아 두고, 관리자 화면은 관리자 주소에 들어갈 때만 불러온다.
import { setRenderer, show, resetScreen, errorView, go } from './core/ui.js';
import { viewHome, viewClassEnter } from './pages/home.js';
import { viewClass, viewTeamNew, viewEvaluate } from './pages/class.js';

const admin = (file, name) => async (...args) => (await import(`./admin/${file}.js`))[name](...args);
const CODE = '([a-z0-9]{4,16})', ID = '(\\d{1,9})';

// [주소 패턴, 화면 함수]. 패턴에서 잡은 값이 화면 함수의 인자가 된다(숫자는 Number 로).
const ROUTES = [
  ['/', viewHome],
  [`/c/${CODE}`, viewClass],
  [`/c/${CODE}/new`, viewTeamNew],
  [`/c/${CODE}/t/${ID}`, viewEvaluate],
  ['/admin', admin('overview', 'viewAdmin')],
  ['/admin/classes/new', admin('classes', 'viewClassForm')],
  [`/admin/classes/${ID}`, admin('classes', 'viewClass')],
  [`/admin/classes/${ID}/edit`, admin('classes', 'viewClassForm')],
  [`/admin/teams/${ID}`, admin('teams', 'viewTeam')],
  ['/admin/surveys/new', admin('surveys', 'viewSurvey')],
  [`/admin/surveys/${ID}`, admin('surveys', 'viewSurvey')],
].map(([pattern, view]) => [new RegExp(`^${pattern}$`), view]);

function match(pathname) {
  const p = pathname.replace(/\/+$/, '') || '/';
  for (const [re, view] of ROUTES) {
    const m = p.match(re);
    if (m) return () => view(...m.slice(1).map((v) => (/^\d+$/.test(v) ? Number(v) : v)));
  }
  return null;
}

let seq = 0;
async function render() {
  const mine = ++seq;
  resetScreen();
  const route = match(location.pathname);
  try {
    const view = route ? await route() : errorView(new Error('없는 화면이에요. 주소를 다시 확인해주세요.'), false);
    if (mine === seq) show(view);
  } catch (err) {
    if (mine !== seq) return;
    if (err.data?.needPassword) return show(viewClassEnter(err.data.class)); // 클래스 암호가 필요하면 입장 화면
    // 화면을 연 채로 새 버전이 배포되면 예전 주소의 관리자 모듈을 못 받을 수 있다 → 한 번만 새로고침해 새 버전으로
    if (err instanceof TypeError && /module|import/i.test(err.message) && !sessionStorage.getItem('ut-reloaded')) {
      sessionStorage.setItem('ut-reloaded', '1');
      return location.reload();
    }
    show(errorView(err));
  }
  sessionStorage.removeItem('ut-reloaded');
}
setRenderer(render);

// 같은 사이트 링크는 새로고침 없이 이동한다(새 탭·카카오 로그인은 그대로).
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="/"]');
  if (!a || a.target || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  if (a.getAttribute('href').startsWith('/auth/')) return;
  e.preventDefault();
  go(a.getAttribute('href'));
});
window.addEventListener('popstate', render);

// 예전 주소(#/admin 처럼 # 이 붙은 것)로 들어오면 새 주소로 바꾼다.
if (location.hash.startsWith('#/')) history.replaceState(null, '', location.hash.slice(1));
render();
