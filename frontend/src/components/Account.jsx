import { useEffect, useRef, useState } from 'react';
import styled from '@emotion/styled';
import { Button, Err, LinkButton, Small, TextInput, color, radius } from '../styles.jsx';
import { DEFAULT_WEIGHTS, api } from '../lib.js';
import ScoreGuide from './ScoreGuide.jsx';
import { WeightSliders } from './SearchSection.jsx';

// MY 탭. 비로그인이면 로그인·회원가입.
// 로그인이면 첫 화면(요약·메뉴) → #my/weights 기본 중요도, #my/account 계정 관리. #my/about 앱 정보는 로그인 없이도
export default function Account({ user, sub, active, go, onLogin, onLogout, onWeightsSaved }) {
  if (sub === 'about') return <About go={go} />;
  if (!user) return <AuthForm onDone={onLogin} go={go} />;
  if (sub === 'weights') return <MyWeights go={go} onSaved={onWeightsSaved} />;
  if (sub === 'account') return <AccountManage go={go} onLogout={onLogout} />;
  return <MyHome user={user} active={active} go={go} onLogout={onLogout} />;
}

// /api/me를 다시 읽는다 (요약 숫자는 저장 탭에서 바뀌므로 MY에 들어올 때마다)
function useMe(active) {
  const [me, setMe] = useState(null);
  useEffect(() => {
    if (active) api('GET', '/api/me').then(({ ok, data }) => ok && setMe(data));
  }, [active]);
  return me;
}

function MyHome({ user, active, go, onLogout }) {
  const me = useMe(active);
  const dlg = useRef(null);

  async function logout() {
    await api('POST', '/api/logout');
    onLogout();
  }

  return (
    <div>
      <h1>{user}</h1>
      {me && <Small>{me.created_at.slice(0, 10).replaceAll('-', '.')} 가입</Small>}

      <Stats>
        {[['분석한 집', 'saved'], ['즐겨찾기', 'favorite'], ['체크한 집', 'checked']].map(([label, key]) => (
          <button key={key} onClick={() => go(key === 'favorite' ? 'saved/fav' : 'saved')}>
            <strong>{me ? me.stats[key] : '–'}</strong>
            {label}
          </button>
        ))}
      </Stats>

      <Menu>
        <li><button onClick={() => go('my/weights')}>내 기본 중요도 설정<span aria-hidden="true">›</span></button></li>
      </Menu>
      <Menu>
        <li><button onClick={() => go('my/about')}>앱 정보<span aria-hidden="true">›</span></button></li>
        <li><button onClick={() => go('my/account')}>계정 관리<span aria-hidden="true">›</span></button></li>
        <li><button onClick={() => openDialog(dlg)}>로그아웃</button></li>
      </Menu>

      <Confirm dlg={dlg} id="logout" title="로그아웃할까요?" ok="로그아웃" onOk={logout}>
        다시 로그인하면 기록과 즐겨찾기를 그대로 볼 수 있어요.
      </Confirm>
    </div>
  );
}

function MyWeights({ go, onSaved }) {
  const [draft, setDraft] = useState(null);
  const [msg, setMsg] = useState(null);

  useEffect(() => {
    api('GET', '/api/me').then(({ data }) => setDraft(data.weights ?? DEFAULT_WEIGHTS));
  }, []);

  async function save(w) {
    const { ok, data } = await api('PUT', '/api/me/weights', { weights: w });
    if (!ok) return setMsg({ ok: false, text: data.error });
    setDraft(w ?? DEFAULT_WEIGHTS);
    onSaved(w);
    setMsg({ ok: true, text: w ? '저장했어요. 홈 점수에도 바로 적용돼요.' : '기본값으로 되돌렸어요.' });
  }

  return (
    <div>
      <Back onClick={() => go('my')}>‹ MY</Back>
      <h1>내 기본 중요도</h1>
      <Small>나한테 중요한 항목을 높여 두면, 로그인할 때마다 홈 점수가 이 기준으로 계산돼요.</Small>
      {draft && <WeightSliders id="my" weights={draft} onChange={(w) => { setDraft(w); setMsg(null); }} />}
      {msg && (msg.ok ? <Small role="status" style={{ marginTop: 16 }}>{msg.text}</Small> : <Err role="alert">{msg.text}</Err>)}
      <Actions>
        <Button onClick={() => save(draft)} disabled={!draft}>저장</Button>
        <LinkButton onClick={() => save(null)}>기본값으로</LinkButton>
      </Actions>
    </div>
  );
}

function AccountManage({ go, onLogout }) {
  return (
    <div>
      <Back onClick={() => go('my')}>‹ MY</Back>
      <h1>계정 관리</h1>
      <PasswordForm />
      <Footer>
        <DeleteAccount onDeleted={() => { onLogout(); go('my'); }} />
      </Footer>
    </div>
  );
}

// 데이터 출처: 백엔드에서 실제로 부르는 것만 (kakao.py, bus.py, cctv.py, rent.py)
const SOURCES = [
  ['주소·주변 시설', '카카오 로컬 API'],
  ['지도', '카카오맵'],
  ['버스정류장', '서울시 버스정보시스템, 국토교통부 TAGO'],
  ['CCTV', '공공데이터포털 전국CCTV표준데이터'],
  ['전월세 실거래', '국토교통부 실거래가 공개'],
  ['건물 종류', '국토교통부 건축물대장'],
];

function About({ go }) {
  return (
    <div>
      <Back onClick={() => go('my')}>‹ MY</Back>
      <h1>앱 정보</h1>
      <Small>살만하니는 자취할 집 주변의 생활 인프라를 찾아 100점 만점 점수로 알려 줘요.</Small>

      <ScoreGuide />

      <Sources>
        <h2>데이터 출처</h2>
        <dl>
          {SOURCES.map(([k, v]) => (
            <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
          ))}
        </dl>
      </Sources>
    </div>
  );
}

function AuthForm({ onDone, go }) {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const isLogin = mode === 'login';

  async function submit(e) {
    e.preventDefault();
    setError('');
    const { ok, data } = await api('POST', isLogin ? '/api/login' : '/api/signup', { email, password });
    if (!ok) return setError(data.error);
    setPassword('');
    onDone();
  }

  return (
    <Form onSubmit={submit}>
      <h1>{isLogin ? '로그인' : '회원가입'}</h1>
      {/* 로그인은 형식 검사 없이 서버에 맡긴다 (로컬 테스트 계정 "00"도 들어가게). 가입은 이메일 형식 강제 */}
      <TextInput type={isLogin ? 'text' : 'email'} inputMode="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)}
        placeholder="이메일" aria-label="이메일" autoComplete="email" required />
      <TextInput type="password" value={password} onChange={(e) => setPassword(e.target.value)}
        placeholder={isLogin ? '비밀번호' : '비밀번호 (8자 이상)'} aria-label="비밀번호"
        autoComplete={isLogin ? 'current-password' : 'new-password'} minLength={isLogin ? undefined : 8} required />
      {error && <Err role="alert">{error}</Err>}
      <Button type="submit">{isLogin ? '로그인' : '가입하기'}</Button>
      <Small>
        {isLogin ? '처음이신가요? ' : '이미 계정이 있나요? '}
        <LinkButton type="button" onClick={() => { setMode(isLogin ? 'signup' : 'login'); setError(''); }}>
          {isLogin ? '회원가입' : '로그인'}
        </LinkButton>
      </Small>
      <Menu>
        <li><button type="button" onClick={() => go('my/about')}>앱 정보<span aria-hidden="true">›</span></button></li>
      </Menu>
    </Form>
  );
}

function PasswordForm() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [msg, setMsg] = useState(null);

  async function submit(e) {
    e.preventDefault();
    const { ok, data } = await api('POST', '/api/password', { current, new: next });
    setMsg(ok ? { ok: true, text: '비밀번호를 바꿨어요.' } : { ok: false, text: data.error });
    if (ok) { setCurrent(''); setNext(''); }
  }

  return (
    <Form onSubmit={submit}>
      <h2>비밀번호 변경</h2>
      <TextInput type="password" value={current} onChange={(e) => setCurrent(e.target.value)}
        placeholder="현재 비밀번호" aria-label="현재 비밀번호" autoComplete="current-password" required />
      <TextInput type="password" value={next} onChange={(e) => setNext(e.target.value)}
        placeholder="새 비밀번호 (8자 이상)" aria-label="새 비밀번호" autoComplete="new-password" minLength={8} required />
      {msg && (msg.ok ? <Small role="status">{msg.text}</Small> : <Err role="alert">{msg.text}</Err>)}
      <Button type="submit" secondary>변경</Button>
    </Form>
  );
}

// 열 때 첫 버튼(취소) 대신 창 자체에 포커스 → 버튼에 진한 포커스 테두리가 바로 뜨지 않는다. Tab을 누르면 그때부터 버튼에 표시
function openDialog(dlg) {
  dlg.current.showModal();
  dlg.current.focus();
}

// 앱 스타일 확인 창: 네이티브 dialog (Esc·포커스 가두기는 브라우저가 처리). 바깥 어두운 곳을 눌러도 닫힘
function Confirm({ dlg, id, title, ok, onOk, children }) {
  const close = () => dlg.current.close();
  return (
    <Dialog ref={dlg} tabIndex={-1} aria-labelledby={`${id}-title`} onClick={(e) => e.target === dlg.current && close()}>
      <div>
        <h2 id={`${id}-title`}>{title}</h2>
        <p>{children}</p>
        <Row>
          <Button type="button" secondary onClick={close}>취소</Button>
          <Button type="button" onClick={() => { close(); onOk(); }}>{ok}</Button>
        </Row>
      </div>
    </Dialog>
  );
}

function DeleteAccount({ onDeleted }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const dlg = useRef(null);

  // 폼 제출(필수 입력 검사 통과) → 확인 창 → 확인하면 실제 탈퇴
  function submit(e) {
    e.preventDefault();
    openDialog(dlg);
  }

  async function remove() {
    const { ok, data } = await api('DELETE', '/api/me', { password });
    if (!ok) return setError(data.error);
    onDeleted();
  }

  if (!open) return <LinkButton onClick={() => setOpen(true)}>회원 탈퇴</LinkButton>;
  return (
    <Form onSubmit={submit}>
      <TextInput type="password" value={password} onChange={(e) => setPassword(e.target.value)}
        placeholder="비밀번호 확인" aria-label="탈퇴용 비밀번호 확인" autoComplete="current-password" required />
      {error && <Err role="alert">{error}</Err>}
      <Button type="submit" secondary>탈퇴하기</Button>
      <Confirm dlg={dlg} id="delete" title="정말 탈퇴할까요?" ok="탈퇴" onOk={remove}>
        탈퇴하면 기록과 즐겨찾기가 모두 지워지고 되돌릴 수 없어요.
      </Confirm>
    </Form>
  );
}

const Form = styled.form`
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 8px;
  input { width: 100%; background: ${color.paper}; }  /* 회색 바탕 위라 입력창은 흰색 */
  h2 { font-size: 15px; font-weight: 700; margin-top: 28px; }
`;

const Sources = styled.section`
  margin-top: 16px;
  padding: 18px 20px 8px;
  background: ${color.paper};
  border-radius: ${radius.card};
  && h2 { font-size: 15px; font-weight: 700; }
  dl > div { display: flex; gap: 12px; padding: 12px 0; border-bottom: 1px solid ${color.rule}; font-size: 14px; }
  dl > div:last-child { border-bottom: none; }
  dt { flex: none; width: 7em; color: ${color.ink2}; }
  dd { color: ${color.ink}; }
`;

const Back = styled(LinkButton)`
  text-decoration: none;
  font-size: 15px;
  color: ${color.ink2};
  min-height: 44px;
  margin-bottom: 4px;
`;

const Stats = styled.div`
  display: flex;
  margin: 24px 0 8px;
  background: ${color.paper};
  border-radius: ${radius.card};
  button {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    padding: 14px 0;
    font: inherit;
    font-size: 13px;
    color: ${color.ink2};
    background: none;
    border: none;
    cursor: pointer;
  }
  button + button { border-left: 1px solid ${color.rule}; }
  strong { font-size: 24px; font-weight: 800; color: ${color.ink}; font-variant-numeric: tabular-nums; }
`;

// 앱 설정 화면처럼 한 줄씩 누르는 메뉴
const Dialog = styled.dialog`
  margin: auto;
  width: min(320px, calc(100% - 40px));
  padding: 0;
  border: none;
  border-radius: ${radius.card};
  background: ${color.paper};
  color: ${color.ink};
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.18);
  &:focus { outline: none; }
  &::backdrop { background: rgba(25, 31, 40, 0.45); }
  &[open] { animation: pop 0.18s ease-out; }
  @keyframes pop { from { opacity: 0; transform: scale(0.96); } }
  @media (prefers-reduced-motion: reduce) { &[open] { animation: none; } }
  > div { padding: 24px 20px 20px; }
  h2 { font-size: 18px; font-weight: 800; }
  p { margin-top: 6px; font-size: 14px; color: ${color.ink2}; }
  /* 취소: 테두리 없는 연회색 버튼 */
  button[type='button']:first-of-type { border-color: ${color.field}; background: ${color.field}; }
`;

const Row = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-top: 20px;
`;

const Menu = styled.ul`
  list-style: none;
  margin-top: 16px;
  background: ${color.paper};
  border-radius: ${radius.card};
  padding: 0 20px;
  li:last-child button { border-bottom: none; }
  button {
    width: 100%;
    min-height: 56px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font: inherit;
    font-size: 16px;
    color: ${color.ink};
    background: none;
    border: none;
    border-bottom: 1px solid ${color.rule};
    cursor: pointer;
    text-align: left;
  }
  button:disabled { color: ${color.ink2}; cursor: default; }
  span[aria-hidden] { font-size: 20px; color: ${color.ink2}; }
`;

const Actions = styled.div`
  display: flex;
  align-items: center;
  gap: 20px;
  margin-top: 28px;
  font-size: 14px;
`;

const Footer = styled.div`
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  margin-top: 40px;
  font-size: 14px;
  form { flex: 1; margin-top: 0; }
`;
