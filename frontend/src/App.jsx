import { useEffect, useState } from 'react';
import styled from '@emotion/styled';
import { keyframes } from '@emotion/react';
import { GlobalStyle, Spinner, color } from './styles.jsx';
import { DEFAULT_WEIGHTS, api, loadRecent, postJSON, saveRecent } from './lib.js';
import SearchSection from './components/SearchSection.jsx';
import Results from './components/Results.jsx';
import Compare from './components/Compare.jsx';
import Saved from './components/Saved.jsx';
import Account from './components/Account.jsx';

// 하단 탭. 아이콘은 24×24 선 그림
const TABS = [
  { id: 'home',    label: '홈',   icon: 'M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z' },
  { id: 'compare', label: '비교', icon: 'M6 20V10M12 20V4M18 20v-6' },
  { id: 'saved',   label: '저장', icon: 'M6 3h12v18l-6-4-6 4z' },
  { id: 'my',      label: 'MY',   icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6' },
];

// 검색 전 홈 아래쪽 서비스 소개 (아이콘은 탭과 같은 24×24 선 그림)
const FEATURES = [
  { icon: 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
    title: '내 주변 생활 인프라 한눈에', desc: '지하철역·편의점·병원까지 가까운 곳을 지도로 보여 줘요' },
  { icon: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
    title: '교통부터 의료까지 6가지 항목 분석', desc: '교통·편의시설·식생활·의료·여가·야간 안전' },
  { icon: 'M4 17a8 8 0 0 1 16 0M12 17l4-5',
    title: '나에게 맞는 주거 환경 점수', desc: '중요한 항목에 비중을 두면 100점 만점 점수가 바뀌어요' },
];

// 점수 계산 설명 — scoring.py 기준을 바꾸면 여기도 맞출 것
const HOW = [
  ['교통', '가장 가까운 지하철역이 250m 안이면 만점, 멀수록 줄어요. 300m 안 버스정류장이 많으면 가산점'],
  ['편의시설', '가장 가까운 편의점 거리 + 근처 편의점 수 + 마트 거리'],
  ['식생활', '500m 안 음식점 수(50곳 이상이면 최고) + 카페 수 가산점'],
  ['의료', '가장 가까운 병원 거리 + 약국 거리'],
  ['여가·운동', '가장 가까운 헬스장 거리 (200m 안이면 만점)'],
  ['야간 안전', '300m 안 CCTV 대수 40% + 지구대·파출소 거리 30% + 밤에도 불 켜진 편의점 수 30%'],
];

// 지금 화면은 주소 #compare, #my/account 처럼 URL에 둔다 → 휴대폰 뒤로가기·새로고침이 그대로 동작
const readRoute = () => {
  const [tab, sub = ''] = window.location.hash.slice(1).split('/');
  return TABS.some((t) => t.id === tab) ? { tab, sub } : { tab: 'home', sub: '' };
};

export default function App() {
  // 서버 설정: 카카오 키 유무 (예전엔 Jinja 템플릿 변수였다)
  const [config, setConfig] = useState({ demo_mode: false, kakao_js_key: '' });
  const [weights, setWeights] = useState(DEFAULT_WEIGHTS);
  const [recent, setRecent] = useState(loadRecent);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [user, setUser] = useState(null);  // 로그인한 이메일, 아니면 null
  const [route, setRoute] = useState(readRoute);
  const { tab, sub } = route;

  // 로그인 정보 + 계정에 저장해 둔 기본 중요도를 홈 슬라이더에 적용 (켤 때, 로그인할 때)
  async function loadMe() {
    const { data } = await api('GET', '/api/me');
    setUser(data.email ?? null);
    if (data.weights) setWeights(data.weights);
  }

  useEffect(() => {
    fetch('/api/config').then((r) => r.json()).then(setConfig).catch(() => {});
    loadMe();

    const onHash = () => { setRoute(readRoute()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // 이미 보고 있는 화면을 다시 누르면 맨 위로 (앱들의 흔한 동작). MY 안쪽 화면에서 MY를 누르면 MY 첫 화면으로
  const go = (to) => (to === (sub ? `${tab}/${sub}` : tab)
    ? window.scrollTo({ top: 0, behavior: 'smooth' })
    : (window.location.hash = to));

  // 검색창 밖에서 검색을 시작할 때: 검색창엔 label(건물 이름 등), 분석은 address로
  const [query, setQuery] = useState(null);
  function pick(address, label = address) {
    setQuery({ text: label });
    analyze(address);
  }

  // 왼쪽 위 로고: 검색 전 첫 홈 화면으로 (결과·에러·검색창 글자 비움)
  function goHome(e) {
    e.preventDefault();
    setResult(null);
    setError('');
    setQuery({ text: '' });
    if (tab === 'home') window.scrollTo(0, 0);
    else window.location.hash = 'home';
  }

  async function analyze(address) {
    setLoading(true);
    setError('');
    setResult(null);
    try {
      const { ok, data } = await postJSON('/api/analyze', { address, weights });
      if (!ok) {
        setError(data.error || '알 수 없는 오류가 발생했어요.');
        return;
      }
      setRecent(saveRecent(address));
      setResult(data);
    } catch {
      setError('서버와 연결할 수 없어요. Flask 서버가 실행 중인지 확인해 주세요.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <GlobalStyle />
      <Header>
        <a href="#home" onClick={goHome}>살만하니</a>
        {config.demo_mode && <span>데모 데이터</span>}
      </Header>

      {/* 탭을 옮겨도 화면을 없애지 않고 숨긴다 → 검색 결과·비교 입력이 그대로 남는다 */}
      <Main>
        <Screen hidden={tab !== 'home'}>
          <SearchSection
            demoMode={config.demo_mode}
            loading={loading}
            recent={recent}
            weights={weights}
            onWeightsChange={setWeights}
            onSearch={analyze}
            onError={setError}
            query={query}
          />

          {error && <ErrorBox role="alert">{error}</ErrorBox>}

          {loading && (
            <Loading>
              <Spinner />
              <p>주변 시설을 찾는 중이에요</p>
            </Loading>
          )}

          {!result && !loading && (
            <Intro aria-label="서비스 소개">
              {FEATURES.map((f) => (
                <li key={f.title}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d={f.icon} /></svg>
                  <div>
                    <strong>{f.title}</strong>
                    <p>{f.desc}</p>
                  </div>
                </li>
              ))}
            </Intro>
          )}

          {result && <Results data={result} kakaoKey={config.kakao_js_key} onPick={pick} />}

          {/* 네이티브 접기/펼치기: 키보드·스크린리더 지원은 브라우저가 해 준다 */}
          <How>
            <summary>주거 환경 점수는 어떻게 계산될까?</summary>
            <ol>
              <li>주소 주변의 지하철역·편의점·병원 등을 카카오 지도와 공공데이터로 찾아요.</li>
              <li>6가지 항목마다 시설까지의 거리와 개수로 0~100%를 매겨요.</li>
              <li>항목별 %에 내가 정한 중요도 비율을 곱해 더하면 100점 만점 점수가 돼요.</li>
            </ol>
            <dl>
              {HOW.map(([k, v]) => (
                <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
              ))}
            </dl>
            <p>예) 중요도가 모두 20이면 항목마다 20점씩, 교통만 40으로 올리면 교통이 점수에서 더 큰 몫을 차지해요.
              90점 이상 S, 80점 A, 70점 B, 60점 C, 50점 D, 그 아래는 F예요.</p>
          </How>
        </Screen>

        <Screen hidden={tab !== 'compare'}>
          <Compare firstAddress={result?.address ?? ''} weights={weights} />
        </Screen>

        <Screen hidden={tab !== 'saved'}>
          <Saved user={user} active={tab === 'saved'} onLogin={() => go('my')}
            onPick={(a) => { go('home'); pick(a); }} />
        </Screen>

        <Screen hidden={tab !== 'my'}>
          <Account user={user} sub={sub} active={tab === 'my'} go={go}
            onLogin={loadMe} onLogout={() => setUser(null)}
            onWeightsSaved={(w) => setWeights(w ?? DEFAULT_WEIGHTS)} />
        </Screen>
      </Main>

      <TabBar aria-label="주요 메뉴">
        {TABS.map((t) => (
          <button key={t.id} onClick={() => go(t.id)} aria-current={tab === t.id ? 'page' : undefined}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={t.icon} /></svg>
            {t.label}
          </button>
        ))}
      </TabBar>
    </>
  );
}

const Header = styled.header`
  max-width: 640px;
  margin: 0 auto;
  padding: 20px 16px 0;
  padding-top: calc(20px + env(safe-area-inset-top));  /* 노치 회피 */
  display: flex;
  align-items: baseline;
  gap: 12px;
  a { font-size: 20px; font-weight: 800; letter-spacing: -0.02em; color: ${color.ink}; text-decoration: none; }
  span { font-size: 13px; color: ${color.ink2}; }
`;

const Main = styled.main`
  max-width: 640px;
  margin: 0 auto;
  padding: 24px 16px calc(96px + env(safe-area-inset-bottom));  /* 하단 탭에 가리지 않게 */
`;

// 숨겨졌던(display:none) 화면이 보일 때마다 CSS 애니메이션이 처음부터 다시 돈다
const enter = keyframes`from { opacity: 0; transform: translateY(8px); }`;

const Screen = styled.div`
  animation: ${enter} 0.25s ease-out;
  @media (prefers-reduced-motion: reduce) { animation: none; }
  > * > h1 { font-size: 24px; font-weight: 800; letter-spacing: -0.02em; margin-bottom: 4px; }
  > section:first-of-type { margin-top: 0; }  /* 비교 탭은 화면 맨 위에서 시작 */
`;

const TabBar = styled.nav`
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  justify-content: center;
  background: ${color.paper};
  border-top: 1px solid ${color.rule};
  box-shadow: 0 -4px 16px rgba(25, 31, 40, 0.04);
  padding-bottom: env(safe-area-inset-bottom);  /* 아이폰 홈 막대 */
  z-index: 10;
  button {
    flex: 1;
    max-width: 160px;
    min-height: 56px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    font: inherit;
    font-size: 11px;
    background: none;
    border: none;
    cursor: pointer;
    color: ${color.ink2};
    -webkit-tap-highlight-color: transparent;
  }
  button[aria-current='page'] { color: ${color.ink}; font-weight: 700; }
  svg { width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linejoin: round; stroke-linecap: round; }
  button[aria-current='page'] svg { stroke-width: 2; fill: ${color.plate}; }  /* 선택된 탭은 노랗게 채운다 */
`;

const Intro = styled.ul`
  list-style: none;
  margin-top: 16px;
  padding: 8px 20px;
  background: ${color.paper};
  border-radius: 20px;
  li {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 14px 0;
  }
  li + li { border-top: 1px solid ${color.rule}; }
  svg {
    flex: none;
    width: 40px;
    height: 40px;
    padding: 9px;
    border-radius: 12px;
    background: ${color.soft};
    fill: none;
    stroke: ${color.ink};
    stroke-width: 1.8;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  strong { display: block; font-size: 15px; font-weight: 700; color: ${color.ink}; }
  p { margin-top: 2px; font-size: 13px; color: ${color.ink2}; }
`;

const How = styled.details`
  margin-top: 16px;
  padding: 0 20px;
  background: ${color.paper};
  border-radius: 20px;
  font-size: 14px;
  color: ${color.ink2};
  summary {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 18px 0;
    font-size: 15px;
    font-weight: 700;
    color: ${color.ink};
    cursor: pointer;
    list-style: none;
    &::-webkit-details-marker { display: none; }
    &::after { content: '›'; font-size: 20px; color: ${color.ink2}; transition: transform 0.2s; }
  }
  &[open] summary::after { transform: rotate(90deg); }
  ol { padding-left: 18px; line-height: 1.6; }
  dl { margin-top: 14px; }
  dl > div { display: flex; gap: 12px; padding: 10px 0; border-top: 1px solid ${color.rule}; }
  dt { flex: none; width: 4.5em; font-weight: 700; color: ${color.ink}; }
  > p { margin: 12px 0 20px; padding: 12px 14px; border-radius: 12px; background: ${color.field}; line-height: 1.6; }
  @media (prefers-reduced-motion: reduce) { summary::after { transition: none; } }
`;

const ErrorBox = styled.div`
  color: ${color.alert};
  background: #FEF3F2;
  border-radius: 14px;
  padding: 12px 16px;
  margin-bottom: 24px;
  font-size: 15px;
`;

const Loading = styled.div`
  padding: 40px 0;
  color: ${color.ink2};
  font-size: 15px;
`;
