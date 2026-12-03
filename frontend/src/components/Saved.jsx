import { useEffect, useRef, useState } from 'react';
import styled from '@emotion/styled';
import { Button, Err, Small, color, radius } from '../styles.jsx';
import { api } from '../lib.js';

// 저장 탭: 로그인한 상태로 분석한 주소 기록과 즐겨찾기.
// 탭은 화면을 숨겨 둘 뿐 없애지 않으므로, 탭에 들어올 때마다(active) 다시 불러온다.
export default function Saved({ user, active, sub, onPick, onLogin }) {
  const [tab, setTab] = useState('all');
  const tabRef = useRef(tab);
  tabRef.current = tab;
  // #saved/fav 로 들어오면 즐겨찾기 목록부터 (MY의 즐겨찾기 숫자를 눌렀을 때)
  useEffect(() => { if (active) setTab(sub === 'fav' ? 'fav' : 'all'); }, [active, sub]);
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');

  async function load(t = tab) {
    setError('');
    const { ok, data } = await api('GET', `/api/history${t === 'fav' ? '?favorite=1' : ''}`);
    if (t !== tabRef.current) return;  // 탭을 바로 바꿨으면 늦게 온 이전 탭 목록은 버린다
    if (ok) setItems(data.items); else setError(data.error);
  }
  useEffect(() => { if (user && active) load(tab); }, [user, active, tab]);  // eslint-disable-line react-hooks/exhaustive-deps

  async function toggle(it) {
    const { ok, data } = await api('POST', `/api/history/${it.id}/favorite`, { on: !it.favorite });
    if (ok) load(); else setError(data.error);
  }

  async function remove(it) {
    const { ok, data } = await api('DELETE', `/api/history/${it.id}`);
    if (ok) load(); else setError(data.error);
  }

  if (!user) {
    return (
      <div>
        <h1>저장</h1>
        <Small>로그인하면 분석한 주소가 여기에 쌓이고, 즐겨찾기도 할 수 있어요.</Small>
        <Button onClick={onLogin} style={{ marginTop: 16 }}>로그인하러 가기</Button>
      </div>
    );
  }

  return (
    <div>
      <h1>저장</h1>
      <Tabs role="tablist">
        <Tab role="tab" aria-selected={tab === 'all'} onClick={() => setTab('all')}>기록</Tab>
        <Tab role="tab" aria-selected={tab === 'fav'} onClick={() => setTab('fav')}>즐겨찾기</Tab>
      </Tabs>
      {error && <Err role="alert">{error}</Err>}
      {items && items.length === 0 && (
        <Small>{tab === 'fav' ? '기록에서 ☆ 버튼을 눌러 즐겨찾기에 추가해 보세요.' : '홈에서 주소를 분석하면 여기에 남아요.'}</Small>
      )}
      <List>
        {items?.map((it) => (
          <li key={it.id}>
            <Row>
              {/* 점수 배지 + 주소를 한 버튼으로: 누르면 홈에서 다시 분석 */}
              <Open type="button" onClick={() => onPick(it.address)}>
                <Score><b>{it.total}</b><small>{it.grade}</small></Score>
                <span>
                  <strong>{it.address}</strong>
                  <small>{it.created_at.slice(0, 10).replaceAll('-', '.')} 분석</small>
                </span>
              </Open>
              <Icon type="button" onClick={() => toggle(it)} aria-pressed={it.favorite} className="star"
                aria-label={it.favorite ? '즐겨찾기 해제' : '즐겨찾기 추가'}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3.5 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" /></svg>
              </Icon>
              <Icon type="button" onClick={() => remove(it)} aria-label={`${it.address} 기록 삭제`}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" /></svg>
              </Icon>
            </Row>
            <Checklist key={it.id} item={it} />
          </li>
        ))}
      </List>
    </div>
  );
}

// 집 보러 갔을 때 볼 것. 키는 서버에 그대로 저장되므로 바꾸지 말고, 항목은 뒤에 추가만 한다
const CHECK_ITEMS = [
  ['water',   '수압·배수'],
  ['light',   '채광·방향'],
  ['mold',    '곰팡이·결로'],
  ['noise',   '소음 (도로·이웃)'],
  ['heat',    '보일러·난방'],
  ['window',  '창문·방충망'],
  ['storage', '수납 공간'],
  ['outlet',  '콘센트 위치·개수'],
  ['door',    '현관 보안·CCTV'],
  ['fee',     '관리비 포함 항목'],
];

// 접었다 펴는 건 브라우저 기본 <details>. 누를 때마다 바로 저장, 메모는 입력칸을 벗어날 때 저장
function Checklist({ item }) {
  const [marks, setMarks] = useState(item.checklist);
  const [memo, setMemo] = useState(item.memo);
  const [savedMemo, setSavedMemo] = useState(item.memo);
  const [status, setStatus] = useState(null);

  async function save(nextMarks, nextMemo) {
    const { ok, data } = await api('PUT', `/api/history/${item.id}/checklist`, { checklist: nextMarks, memo: nextMemo });
    setStatus(ok ? { ok: true, text: '저장했어요' } : { ok: false, text: data.error });
    if (ok) setSavedMemo(nextMemo);
  }

  function mark(key, v) {
    const next = { ...marks };
    if (next[key] === v) delete next[key]; else next[key] = v;  // 같은 걸 다시 누르면 취소
    setMarks(next);
    save(next, savedMemo);
  }

  const done = Object.keys(marks).length;
  const bad = Object.values(marks).filter((v) => v === 'bad').length;

  return (
    <Details>
      <summary>
        <span>체크리스트</span>
        <Meter aria-hidden="true"><i style={{ width: `${(done / CHECK_ITEMS.length) * 100}%` }} /></Meter>
        <span className="count">
          {done}/{CHECK_ITEMS.length}{bad > 0 && <Bad> · 별로 {bad}</Bad>}{savedMemo ? ' · 메모' : ''}
        </span>
      </summary>
      <ul>
        {CHECK_ITEMS.map(([key, label]) => (
          <li key={key}>
            <span>{label}</span>
            <Pair>
            <Mark aria-pressed={marks[key] === 'ok'} data-v="ok" onClick={() => mark(key, 'ok')}
              aria-label={`${label} 괜찮음`}>괜찮음</Mark>
            <Mark aria-pressed={marks[key] === 'bad'} data-v="bad" onClick={() => mark(key, 'bad')}
              aria-label={`${label} 별로`}>별로</Mark>
            </Pair>
          </li>
        ))}
      </ul>
      <textarea value={memo} onChange={(e) => setMemo(e.target.value)} maxLength={1000} rows={3}
        onBlur={() => memo !== savedMemo && save(marks, memo)}
        placeholder="메모 (예: 남향, 집주인 친절, 엘리베이터 없음)" aria-label={`${item.address} 메모`} />
      {status && (status.ok ? <Small role="status">{status.text}</Small> : <Err role="alert">{status.text}</Err>)}
    </Details>
  );
}

// 기록 / 즐겨찾기: 회색 트랙 위 흰 알약이 선택 (세그먼트 컨트롤)
const Tabs = styled.div`
  display: inline-flex;
  gap: 2px;
  margin: 14px 0 14px;
  padding: 3px;
  background: ${color.rule};
  border-radius: ${radius.pill};
`;

const Tab = styled.button`
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  padding: 7px 18px;
  border: none;
  border-radius: ${radius.pill};
  background: none;
  color: ${color.ink2};
  cursor: pointer;
  &[aria-selected='true'] { background: ${color.paper}; color: ${color.ink}; box-shadow: 0 1px 3px rgba(25, 31, 40, 0.12); }
`;

const List = styled.ul`
  list-style: none;
  > li {
    margin-bottom: 12px;
    padding: 16px 12px 4px 16px;
    background: ${color.paper};
    border-radius: ${radius.card};
  }
`;

const Row = styled.div`
  display: flex;
  align-items: center;
  gap: 2px;
`;

const Open = styled.button`
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  color: ${color.ink};
  text-align: left;
  cursor: pointer;
  > span { min-width: 0; }
  strong {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    font-size: 15px;
    font-weight: 700;
    line-height: 1.4;
  }
  small { display: block; margin-top: 2px; font-size: 12px; color: ${color.ink2}; }
`;

// 점수 배지: 연노랑 네모 안에 점수 + 등급
const Score = styled.span`
  flex: none;
  width: 52px;
  height: 52px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  border-radius: 14px;
  background: ${color.soft};
  b { font-size: 19px; font-weight: 800; line-height: 1; }
  small { margin-top: 3px; font-size: 11px; font-weight: 700; color: ${color.point}; }
`;

const Icon = styled.button`
  flex: none;
  width: 40px;
  height: 40px;
  display: grid;
  place-items: center;
  border: none;
  border-radius: 12px;
  background: none;
  color: ${color.ink2};
  cursor: pointer;
  svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linejoin: round; stroke-linecap: round; }
  &:hover { background: ${color.field}; }
  &.star[aria-pressed='true'] { color: #F5B800; svg { fill: currentColor; } }
`;

const Details = styled.details`
  margin-top: 12px;
  border-top: 1px solid ${color.rule};
  summary {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    padding-right: 4px;
    font-size: 13px;
    font-weight: 600;
    color: ${color.ink};
    cursor: pointer;
    list-style: none;
    &::-webkit-details-marker { display: none; }
    &::after { content: '›'; font-size: 18px; color: ${color.ink2}; transition: transform 0.2s; }
    .count { color: ${color.ink2}; font-weight: 500; white-space: nowrap; }
  }
  &[open] summary::after { transform: rotate(90deg); }
  ul { list-style: none; margin: 2px 0 10px; }
  li { display: flex; align-items: center; gap: 8px; padding: 5px 0; font-size: 14px; }
  li > span:first-child { flex: 1; }  /* 항목 이름만 늘린다 (괜찮음/별로 박스도 span이라 같이 늘어났었다) */
  textarea {
    width: 100%;
    margin-bottom: 12px;
    font: inherit;
    font-size: 16px;  /* 16px 미만이면 iOS가 확대 */
    padding: 10px 12px;
    background: ${color.field};
    border: 1px solid transparent;
    border-radius: 12px;
    resize: vertical;
    &:focus { outline: none; background: ${color.paper}; border-color: ${color.ink}; }
  }
  @media (prefers-reduced-motion: reduce) { summary::after { transition: none; } }
`;

// 체크 진행 막대
const Meter = styled.span`
  flex: 1;
  height: 6px;
  border-radius: 3px;
  background: ${color.field};
  overflow: hidden;
  i { display: block; height: 100%; background: ${color.plate}; transition: width 0.2s; }
`;

const Bad = styled.span`color: ${color.alert};`;

// 괜찮음 / 별로: 회색 트랙 안 두 칸
const Pair = styled.span`
  flex: none;
  display: inline-flex;
  gap: 2px;
  padding: 2px;
  border-radius: 10px;
  background: ${color.field};
`;

const Mark = styled.button`
  font: inherit;
  font-size: 13px;
  min-height: 32px;
  padding: 0 12px;
  border: none;
  border-radius: 8px;
  background: none;
  color: ${color.ink2};
  cursor: pointer;
  &[aria-pressed='true'][data-v='ok']  { background: ${color.plate}; color: ${color.ink}; font-weight: 700; }
  &[aria-pressed='true'][data-v='bad'] { background: #FDECEA; color: ${color.alert}; font-weight: 700; }
`;
