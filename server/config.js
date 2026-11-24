// 설정: 환경변수와 입력 길이 제한을 한곳에 모은다.
const path = require('node:path');

const env = process.env;

module.exports = {
  PORT: Number(env.PORT) || 3000,
  PUBLIC_DIR: path.join(__dirname, '..', 'public'),
  DATA_DIR: env.DATA_DIR || path.join(__dirname, '..', 'data'),
  // 개발 모드: 파일을 고치면 바로 반영(캐시 끔, 요청마다 파일 변경 확인)
  DEV: env.NO_CACHE === '1',
  COOKIE_SECURE: env.COOKIE_SECURE !== '0', // http 로 로컬 테스트할 때만 0

  // 관리자 로그인: 디자인 트리와 "같은 카카오 앱 키"를 쓰되, 로그인·세션은 UT 가 따로 관리한다.
  KAKAO: {
    key: env.KAKAO_REST_API_KEY || '',
    secret: env.KAKAO_CLIENT_SECRET || '',
    redirectUri: env.KAKAO_REDIRECT_URI || '', // 카카오 콘솔에 등록된 UT 전용 콜백 주소
    authOrigin: (env.KAKAO_AUTH_ORIGIN || 'https://kauth.kakao.com').replace(/\/$/, ''),
    apiOrigin: (env.KAKAO_API_ORIGIN || 'https://kapi.kakao.com').replace(/\/$/, ''),
  },
  // 관리자로 허용할 이메일(카카오가 인증한 이메일과 대조)
  ADMIN_EMAILS: (env.ADMIN_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean),
  ADMIN_HOURS: 12,  // 관리자 로그인 유지 시간
  ENTER_DAYS: 30,   // 클래스 암호를 한 번 넣으면 유지되는 기간

  MAX: {
    className: 60, school: 60, password: 40, classDesc: 1000,
    surveyTitle: 80, surveyDesc: 1000, question: 20000, items: 50,
    teamName: 40, teamIntro: 600, answer: 5000, id: 64, teamsPerClass: 300,
  },
  MAX_BODY: 512 * 1024, // 설문 저장(위지윅 질문 여러 개)까지 들어가는 크기
};
