import { useEffect, useRef, useState } from 'react';
import styled from '@emotion/styled';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { Button, LinkButton, color, mobile, radius } from '../styles.jsx';
import { CATEGORY_LABELS, DEFAULT_WEIGHTS, dur } from '../lib.js';
import AddressInput from './AddressInput.jsx';

export default function SearchSection({ demoMode, loading, recent, onRemoveRecent, weights, onWeightsChange, onSearch, onError, query }) {
  const [address, setAddress] = useState('');
  // 추천 건물·저장 기록을 눌러 검색하면 검색창 글자도 바꾼다 (query는 매번 새 객체라 같은 이름도 다시 반영)
  useEffect(() => { if (query) setAddress(query.text); }, [query]);
  const [open, setOpen] = useState(false);
  const panelRef = useRef(null);

  // 중요도 패널: 열 때 높이를 0에서 자연스럽게 펼친다
  useGSAP(() => {
    if (!open) return;
    gsap.from(panelRef.current, { height: 0, opacity: 0, duration: dur(0.35), ease: 'power2.out', clearProps: 'height,opacity' });
  }, { dependencies: [open] });

  function search(addr = address) {
    const a = addr.trim();
    if (!a) return onError('주소를 입력해 주세요.');
    setAddress(a);
    onSearch(a);
  }

  return (
    <Wrap>
      <h1>자취할 집, 주소부터 넣어 보세요</h1>
      <Lead>살아 보기 전에, 이 동네가 살 만한지 점수로 먼저 확인해 보세요.</Lead>

      <SearchRow>
        <AddressInput
          value={address}
          onChange={setAddress}
          onPick={(a) => !loading && search(a)}
          onKeyDown={(e) => e.key === 'Enter' && !loading && search()}
          placeholder="주소나 건물 이름 (예: 서울 마포구 양화로 45)"
          aria-label="주소"
        />
        <Button onClick={() => search()} disabled={loading}>점수 보기</Button>
      </SearchRow>

      {recent.length > 0 && (
        <Recent aria-labelledby="recent-title">
          <RecentHead>
            <h2 id="recent-title">최근 검색어</h2>
            <LinkButton type="button" onClick={() => onRemoveRecent()}>전체 삭제</LinkButton>
          </RecentHead>
          <div>
            {recent.map((a) => (
              <Chip key={a}>
                <button type="button" onClick={() => search(a)} disabled={loading}>{a}</button>
                <button type="button" onClick={() => onRemoveRecent(a)} aria-label={`${a} 삭제`}>×</button>
              </Chip>
            ))}
          </div>
        </Recent>
      )}

      {demoMode && (
        <Notice>카카오 API 키가 없어 가짜 데이터로 보여 줘요. .env에 KAKAO_API_KEY를 넣으면 실제 주변 시설로 바뀌어요.</Notice>
      )}

      <Toggle type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? '중요도 접기' : '중요도 조절하기'}
      </Toggle>

      {open && (
        <div ref={panelRef} style={{ overflow: 'hidden' }}>
          <WeightSliders id="home" weights={weights} onChange={onWeightsChange} />
          <Reset type="button" onClick={() => onWeightsChange(DEFAULT_WEIGHTS)}
            disabled={Object.keys(DEFAULT_WEIGHTS).every((k) => weights[k] === DEFAULT_WEIGHTS[k])}>
            기본값으로 초기화
          </Reset>
        </div>
      )}
    </Wrap>
  );
}

// 항목별 중요도 슬라이더. 홈과 MY > 기본 중요도에서 같이 쓴다 (둘 다 화면에 떠 있으니 id를 나눈다)
// 범위 5~50은 서버 검사(app.py WEIGHT_MIN/MAX)와 같아야 한다
export function WeightSliders({ id, weights, onChange }) {
  return (
    <Panel>
      {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
        <div key={key}>
          <label htmlFor={`${id}-w-${key}`}>{label} <span>{weights[key]}</span></label>
          <input
            type="range"
            id={`${id}-w-${key}`}
            min="5" max="50" step="5"
            value={weights[key]}
            style={{ '--p': `${((weights[key] - 5) / 45) * 100}%` }}
            onChange={(e) => onChange({ ...weights, [key]: Number(e.target.value) })}
          />
        </div>
      ))}
    </Panel>
  );
}

const Wrap = styled.section`
  padding: 28px 0 8px;
  h1 { font-size: 30px; font-weight: 800; line-height: 1.3; letter-spacing: -0.03em; }
  ${mobile} {
    padding-top: 16px;
    h1 { font-size: 26px; }
  }
`;

const Lead = styled.p`
  margin-top: 10px;
  color: ${color.ink2};
  font-size: 15px;
`;

// 검색창 + 버튼을 흰 카드 하나에
const SearchRow = styled.div`
  display: flex;
  gap: 8px;
  margin-top: 24px;
  padding: 16px;
  background: ${color.paper};
  border-radius: ${radius.card};
  ${mobile} { flex-direction: column; }
`;

// 최근 검색: 흰 알약 칩
const Recent = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 14px;
  font-size: 13px;
  /* && = 카드(Block)의 h2 18px보다 우선 */
  && h2 { font-size: 13px; font-weight: 600; letter-spacing: 0; color: ${color.ink2}; }
  /* 칩은 최대 두 줄까지만: 칩 높이 32px × 2 + 간격 6px. 넘치는 칩은 숨긴다
     (위아래 3px 여유는 포커스 테두리가 잘리지 않게) */
  > div {
    flex-basis: calc(100% + 6px);
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    max-height: calc(32px * 2 + 6px + 6px);
    margin: -3px;
    padding: 3px;
    overflow: hidden;
  }
`;

const RecentHead = styled.div`
  flex-basis: 100%;
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  button { font-size: 12px; color: ${color.ink2}; text-decoration: none; }
`;

// 칩 = 검색 버튼 + × 삭제 버튼을 한 알약 안에
const Chip = styled.span`
  display: inline-flex;
  align-items: center;
  height: 32px;
  max-width: 100%;
  background: ${color.paper};
  border: 1px solid ${color.rule};
  border-radius: ${radius.pill};
  &:hover { background: ${color.soft}; border-color: ${color.plate}; }
  button {
    height: 30px;
    line-height: 30px;
    color: ${color.ink};
    background: none;
    border: 0;
    border-radius: ${radius.pill};
    cursor: pointer;
    font: inherit;
  }
  button:first-of-type {
    padding: 0 4px 0 11px;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  button:last-of-type { padding: 0 10px 0 4px; color: ${color.ink2}; font-size: 15px; }
`;

const Notice = styled.p`
  margin-top: 14px;
  font-size: 13px;
  color: ${color.ink2};
`;

const Toggle = styled(LinkButton)`
  margin-top: 24px;
  font-size: 14px;
`;

const Reset = styled(LinkButton)`
  display: block;
  margin: 10px 0 0 auto;
  font-size: 14px;
`;

const Panel = styled.div`
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px 24px;
  margin-top: 12px;
  padding: 20px;
  background: ${color.paper};
  border-radius: ${radius.card};
  label { display: flex; justify-content: space-between; font-size: 14px; }
  label span { font-variant-numeric: tabular-nums; font-weight: 700; }
  ${mobile} { grid-template-columns: 1fr; }
`;
