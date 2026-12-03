import { useEffect, useRef, useState } from 'react';
import styled from '@emotion/styled';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { Block, Button, Hint, LinkButton, NumberInput, color } from '../styles.jsx';
import { CATEGORY_LABELS, dur, monthlyCost, parsePrice, postJSON } from '../lib.js';
import AddressInput from './AddressInput.jsx';

const MAX = 5;
const placeholder = (i) => (i === 0 ? '집 1 (지금 본 주소)' : i === 1 ? '집 2' : `집 ${i + 1} (선택)`);
const EMPTY = { address: '', deposit: '', rent: '' };
const won = (n) => Math.round(n).toLocaleString('ko-KR');
const short = (a) => (!a ? '주소 오류' : a.length > 12 ? `${a.slice(0, 12)}…` : a);
const label = (r) => short(r.building_name || r.address);  // 건물 이름이 있으면 그걸로 부른다

export default function Compare({ firstAddress, weights }) {
  const [entries, setEntries] = useState([EMPTY, EMPTY, EMPTY]);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState(null);
  const tableRef = useRef(null);

  // 방금 본 주소를 집 1에 채운다 (이미 쓴 게 있으면 그대로)
  useEffect(() => {
    setEntries((es) => (es[0].address ? es : [{ ...es[0], address: firstAddress }, ...es.slice(1)]));
  }, [firstAddress]);

  useGSAP(() => {
    if (!results) return;
    // 줄이 차례로 들어오고 → 항목 1등에 왕관 → 마지막에 승자 발표가 쾅
    gsap.timeline()
      .from('tbody tr', { x: -12, opacity: 0, duration: dur(0.4), stagger: dur(0.05), ease: 'power2.out' })
      .from(gsap.utils.toArray('[data-crown]', tableRef.current), { scale: 0, opacity: 0, duration: dur(0.25), stagger: dur(0.06), ease: 'back.out(3)' })
      .from(gsap.utils.toArray('[data-verdict]', tableRef.current), { scale: 2.2, rotation: -8, opacity: 0, duration: dur(0.4), ease: 'back.out(2.5)' });
  }, { scope: tableRef, dependencies: [results] });

  const edit = (i, field, value) =>
    setEntries((es) => es.map((e, j) => (j === i ? { ...e, [field]: value } : e)));

  async function compare() {
    const filled = entries
      .map((e) => ({ address: e.address.trim(), cost: monthlyCost(parsePrice(e.deposit), parsePrice(e.rent)) }))
      .filter((e) => e.address);
    if (filled.length < 2) {
      alert('주소를 2개 이상 입력해 주세요.');
      return;
    }

    setBusy(true);
    try {
      const { data } = await postJSON('/api/compare', { addresses: filled.map((e) => e.address), weights });
      // 서버는 보낸 순서대로 결과를 돌려준다 → 같은 인덱스에 가격을 붙인다
      setResults(data.results.map((r, i) => ({ ...r, cost: filled[i].cost })));
    } catch {
      alert('비교 중 오류가 발생했어요.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Block>
      <h2>다른 집과 비교하기</h2>
      <Hint>가격은 비워 둬도 돼요. 넣으면 한 달에 실제로 드는 돈까지 비교해요.</Hint>

      <Inputs>
        {entries.map((e, i) => (
          <Entry key={i}>
            <AddressInput
              value={e.address}
              onChange={(v) => edit(i, 'address', v)}
              placeholder={placeholder(i)}
              aria-label={`집 ${i + 1} 주소`}
            />
            <PriceRow>
              <label><span>보증금</span><NumberInput type="number" min="0" step="100" inputMode="numeric" placeholder="1000"
                value={e.deposit} onChange={(ev) => edit(i, 'deposit', ev.target.value)} /> 만원</label>
              <label><span>월세</span><NumberInput type="number" min="0" step="1" inputMode="numeric" placeholder="50"
                value={e.rent} onChange={(ev) => edit(i, 'rent', ev.target.value)} /> 만원</label>
            </PriceRow>
          </Entry>
        ))}
      </Inputs>
      {entries.length < MAX && (
        <LinkButton type="button" onClick={() => setEntries((es) => [...es, EMPTY])}>
          + 집 추가 ({entries.length}/{MAX})
        </LinkButton>
      )}
      <Button onClick={compare} disabled={busy} style={{ marginTop: 10, display: 'block' }}>
        {busy ? '비교 중...' : '비교하기'}
      </Button>

      {results && <div ref={tableRef}><CompareTable results={results} /></div>}
    </Block>
  );
}

// 항목별 1등 % (모두 같은 항목은 승부가 안 났으니 null)
function bestPct(ok, key) {
  const ps = ok.map((r) => r.categories[key]?.pct ?? 0);
  const max = Math.max(...ps);
  return ps.every((p) => p === max) ? null : max;
}

// 승자 = 항목 1등을 가장 많이 한 집, 같으면 종합 점수 높은 집. 그것도 같으면 무승부(null)
function verdict(ok) {
  const wins = ok.map((r) => Object.keys(CATEGORY_LABELS)
    .filter((k) => { const b = bestPct(ok, k); return b != null && (r.categories[k]?.pct ?? 0) === b; }).length);
  const ranked = ok.map((r, i) => ({ r, w: wins[i] })).sort((a, b) => b.w - a.w || b.r.total - a.r.total);
  const [first, second] = ranked;
  const tie = first.w === second.w && first.r.total === second.r.total;
  return { winner: tie ? null : first, wins, ranked };
}

function Verdict({ ok }) {
  const { winner, ranked } = verdict(ok);
  const n = Object.keys(CATEGORY_LABELS).length;
  return (
    <VerdictBox data-verdict>
      {winner ? (
        <>
          <b>🏆 {label(winner.r)} 승!</b>
          <span>
            {ok.length === 2
              ? `항목 대결 ${ranked[0].w} : ${ranked[1].w}`
              : `${n}개 항목 중 ${winner.w}개 1등`}
            {ranked[0].w === ranked[1].w && ' · 종합 점수로 판정'}
          </span>
        </>
      ) : (
        <>
          <b>🤝 무승부!</b>
          <span>항목 1등 수와 종합 점수가 같아요.</span>
        </>
      )}
    </VerdictBox>
  );
}

function CompareTable({ results }) {
  const ok = results.filter((r) => !r.error);
  const maxTotal = Math.max(...ok.map((r) => r.total));

  // 가격 행 — 가격 넣은 집이 하나라도 있을 때만. 둘 다 낮을수록 좋다.
  const priced = ok.filter((r) => r.cost != null);
  const perPoint = (r) => (r.total > 0 ? (r.cost * 10000) / r.total : null);  // 점수 1점에 드는 월 비용(원)
  const minCost = Math.min(...priced.map((r) => r.cost));
  const pp = priced.map(perPoint).filter((v) => v != null);
  const minPP = Math.min(...pp);

  return (
    <>
    {ok.length >= 2 && <Verdict ok={ok} />}
    <TableWrap>
      <table>
        <thead>
          <tr>
            <th>항목</th>
            {results.map((r, i) => (
              <th key={i}>
                {label(r)}
                {r.building_name && <small>{short(r.address)}</small>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th>종합 점수</th>
            {results.map((r, i) => (r.error
              ? <td key={i} className="error">{r.error}</td>
              : <td key={i} className={r.total === maxTotal ? 'best' : ''}>{r.total} ({r.grade.grade})</td>))}
          </tr>

          {Object.entries(CATEGORY_LABELS).map(([key, label]) => {
            const maxPct = bestPct(ok, key);  // null = 모두 같은 점수 → 왕관 없음
            return (
              <tr key={key}>
                <td>{label}</td>
                {results.map((r, i) => {
                  if (r.error) return <td key={i}>-</td>;
                  const pct = r.categories[key]?.pct ?? 0;
                  return pct === maxPct
                    ? <td key={i} className="best"><span data-crown aria-label="1등">👑</span> {pct}점</td>
                    : <td key={i}>{pct}점</td>;
                })}
              </tr>
            );
          })}

          {priced.length > 0 && (
            <>
              <tr>
                <td>한 달 실부담</td>
                {results.map((r, i) => (r.error || r.cost == null
                  ? <td key={i}>-</td>
                  : <td key={i} className={priced.length > 1 && r.cost === minCost ? 'best' : ''}>{won(r.cost)}만원</td>))}
              </tr>
              <tr>
                <td>1점당 월 비용</td>
                {results.map((r, i) => {
                  const v = r.error || r.cost == null ? null : perPoint(r);
                  return v == null
                    ? <td key={i}>-</td>
                    : <td key={i} className={pp.length > 1 && v === minPP ? 'best' : ''}>{won(v)}원</td>;
                })}
              </tr>
            </>
          )}
        </tbody>
      </table>
    </TableWrap>
    </>
  );
}

const Inputs = styled.div`
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 16px;
`;

const Entry = styled.div`
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-bottom: 12px;
  border-bottom: 1px solid ${color.rule};
  &:last-child { border-bottom: none; }
`;

const PriceRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 10px 32px;
  margin-top: 4px;
  font-size: 14px;
  color: ${color.ink2};
  label { display: flex; align-items: center; gap: 10px; }
  label span { width: 3em; text-align: right; }  /* 글자를 입력칸 쪽에 붙여 간격은 같게, 입력칸 시작 위치도 같게 */
`;

// 승자 발표: 노란 판 (Results의 등급 도장과 같은 톤)
const VerdictBox = styled.div`
  margin-top: 24px;
  padding: 16px 20px;
  background: ${color.plate};
  color: ${color.ink};
  border-radius: 14px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  b { font-size: 20px; font-weight: 800; }
  span { font-size: 14px; font-weight: 600; }
`;

const TableWrap = styled.div`
  margin-top: 16px;
  overflow-x: auto;
  table { width: 100%; border-collapse: collapse; font-size: 14px; font-variant-numeric: tabular-nums; }
  th, td { padding: 10px 8px; text-align: right; border-bottom: 1px solid ${color.rule}; }
  th:first-child, td:first-child { text-align: left; padding-left: 0; }
  /* 집이 4~5개면 모바일에서 표가 옆으로 넘친다 → 항목 이름 열은 고정하고 나머지만 스크롤 */
  th:first-child, td:first-child {
    position: sticky;
    left: 0;
    z-index: 1;
    background: ${color.paper};
    padding-right: 10px;
    white-space: nowrap;
  }
  thead th { white-space: nowrap; }
  thead th { font-weight: 700; color: ${color.ink}; vertical-align: bottom; }
  thead th:first-child { color: ${color.ink2}; }
  thead th small { display: block; font-size: 12px; font-weight: 500; color: ${color.ink2}; }
  tr:last-child td { border-bottom: none; }
  .error { color: ${color.alert}; }
  .best { color: ${color.ink}; font-weight: 800; background: ${color.soft}; }  /* 항목별 1등 칸 */
`;
