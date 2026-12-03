import { useEffect, useRef, useState } from 'react';
import styled from '@emotion/styled';
import gsap from 'gsap';
import { useGSAP } from '@gsap/react';
import { Block, Hint, color, mobile, radius } from '../styles.jsx';
import { api, dur } from '../lib.js';
import CategoryChart from './CategoryChart.jsx';
import KakaoMap from './KakaoMap.jsx';

// r = 찾는 반경 (kakao.py get_all_facilities와 맞출 것) — 없을 때만 보여 준다
// 받침 있으면 '을', 없으면 '를' (아파트를 / 빌라·주택을)
const eul = (w) => w + ((w.charCodeAt(w.length - 1) - 0xac00) % 28 ? '을' : '를');

const near = (p, r) => (p ? `${p.name}, ${p.distance}m` : `${r} 안에 없음`);

// 동네 뱃지: 이미 받은 값만 읽는다. 기준은 scoring.py 점수 구간에서 상위 칸
const within = (p, m) => p != null && p.distance <= m;
function badges(s, cats) {
  return [
    within(s.subway, 500) && '🚇 역세권',
    within(s.convenience, 100) && '🏪 편세권',
    (s.bus ?? 0) >= 5 && '🚌 버스 많음',
    (s.restaurant ?? 0) >= 50 && '🍜 먹자골목',
    within(s.hospital, 300) && '🏥 병세권',
    within(s.gym, 300) && '💪 헬세권',
    cats.safety?.pct >= 70 && '🌙 밤길 안심',
  ].filter(Boolean);
}

export default function Results({ data, kakaoKey, onPick }) {
  const rootRef = useRef(null);
  const scoreRef = useRef(null);
  const arcRef = useRef(null);
  const mapBoxRef = useRef(null);
  const [focus, setFocus] = useState(null);  // { cat } — 새 객체라 같은 걸 다시 눌러도 다시 이동
  const [homes, setHomes] = useState(null);  // null = 계산 중
  const [group, setGroup] = useState(null);  // 아파트 / 원룸·오피스텔 / 빌라·주택 (모르면 null)
  const [better, setBetter] = useState(true);  // false = 더 높은 곳이 없어 주변 최상위를 보여줌

  // 추천은 후보마다 시설을 새로 조회해서 몇 초 걸린다 → 결과를 먼저 보여주고 따로 부른다
  useEffect(() => {
    let live = true;
    setHomes(null);
    setFocus(null);
    api('POST', '/api/recommend', {
      lat: data.lat, lng: data.lng, total: data.total, weights: data.weights, kind: data.rent?.kind, home_group: data.home_group,
    })
      .then(({ ok, data: d }) => {
        if (live) { setHomes(ok ? d.results : []); setGroup(ok ? d.group : null); setBetter(ok ? d.better !== false : true); }
      })
      .catch(() => { if (live) setHomes([]); });
    return () => { live = false; };
  }, [data]);

  useGSAP(() => {
    rootRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });

    // 섹션이 차례로 떠오르고, 점수는 0부터 올라간다
    gsap.from('[data-reveal]', { y: 16, opacity: 0, duration: dur(0.5), stagger: dur(0.08), ease: 'power2.out' });
    const n = { v: 0 };
    gsap.to(n, {
      v: data.total,
      duration: dur(1.2),
      ease: 'power3.out',
      // 숫자와 도넛 링을 같은 값으로 같이 채운다 (pathLength=100이라 offset = 100 - 점수)
      onUpdate: () => {
        scoreRef.current.textContent = Math.round(n.v);
        arcRef.current.style.strokeDashoffset = 100 - n.v;
      },
    });
    // 점수가 다 오르면 등급 도장이 쾅, 이어서 뱃지가 하나씩
    gsap.timeline({ delay: dur(1.1) })
      .from('[data-stamp]', { scale: 2.6, rotation: -18, opacity: 0, duration: dur(0.35), ease: 'back.out(2.5)' })
      .from(tags.length ? '[data-badge]' : [], { scale: 0.4, opacity: 0, duration: dur(0.3), stagger: dur(0.08), ease: 'back.out(2)' });
  }, { scope: rootRef, dependencies: [data] });

  const s = data.facilities_summary;
  const tags = badges(s, data.categories);
  // 세 번째 값 = 지도 핀 카테고리 (핀이 있는 줄만 눌러서 지도로 이동)
  const facilities = [
    ['지하철역',         near(s.subway, '2km'),        'subway'],
    ['버스정류장 (500m)', `${s.bus ?? 0}곳`,      'bus'],
    ['편의점',           near(s.convenience, '1km'),   'convenience'],
    ['음식점 (500m)',     `${s.restaurant ?? 0}곳`, 'restaurant'],
    ['병원',             near(s.hospital, '1.5km'),      'hospital'],
    ['헬스장',           near(s.gym, '1.5km'),           'gym'],
    ['지구대·파출소',    near(s.police, '1.5km'),        'police'],
    ...(s.cctv != null ? [['CCTV (300m)', `${s.cctv}대`]] : []),
  ];
  const pinned = new Set(kakaoKey ? (data.pins || []).map((p) => p.category) : []);

  function showOnMap(cat) {
    setFocus({ cat });
    mapBoxRef.current?.scrollIntoView({ behavior: dur(1) ? 'smooth' : 'auto', block: 'center' });
  }

  return (
    <div ref={rootRef}>
      {/* 도로명주소판: 이 페이지의 유일한 장식 */}
      <PlateRow data-reveal>
        <Plate>
          <span>
            {data.building_name || data.address}
            {data.building_name && <small>{data.address}</small>}
            {data.is_demo && <small>가짜 데이터</small>}
          </span>
        </Plate>
        {data.history_id && <FavoriteButton key={data.history_id} id={data.history_id} initial={data.favorite} />}
      </PlateRow>

      <Hero data-reveal>
        <Score>
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="52" className="track" />
            <circle cx="60" cy="60" r="52" pathLength="100" className="arc" ref={arcRef} />
          </svg>
          <span ref={scoreRef}>0</span><small>/100</small>
        </Score>
        <div>
          <Grade data-stamp>{data.grade.emoji} {data.grade.grade}등급</Grade>
          <Comment>{data.ai_comment}</Comment>
          {tags.length > 0 && (
            <Badges aria-label="이 동네 특징">
              {tags.map((b) => <li key={b} data-badge>{b}</li>)}
            </Badges>
          )}
        </div>
      </Hero>

      <Block data-reveal>
        <h2>항목별 점수</h2>
        <CategoryChart categories={data.categories} />
      </Block>

      <Block data-reveal>
        <h2>이런 집은 어때요?</h2>
        {homes === null ? (
          <Hint>주변 3km 건물들의 점수를 계산하고 있어요.</Hint>
        ) : homes.length === 0 ? (
          <Hint>
            {data.home_group === '집 아님'
              ? '건축물대장상 주거용 건물이 아닌 주소라 주변 집을 추천하지 않았어요.'
              : group
                ? `주변 3km에서 점수를 낼 수 있는 ${eul(group)} 찾지 못했어요.`
                : '이 집의 건물 종류(아파트/원룸)를 알 수 없어 추천하지 않았어요.'}
          </Hint>
        ) : (
          <>
            <Hint>
              {better
                ? `주변 3km ${group ?? '주거 건물'} 중 이 집보다 생활 점수가 높은 곳이에요.`
                : homes.every((h) => h.total === data.total)
                  ? `이 집이 주변 3km ${group ?? '주거 건물'} 중 최상위예요. 생활 점수가 같은 곳이에요.`
                  : `이 집이 주변 3km ${group ?? '주거 건물'} 중 최상위예요. 그다음으로 생활 점수가 높은 곳이에요.`}
              {' '}누르면 바로 분석해요.
            </Hint>
            <Homes>
              {homes.map((h) => (
                <li key={`${h.name}|${h.address}`}>
                  <button type="button" onClick={() => onPick(h.address || h.name, h.name)}>
                    <b>{h.total}<small>점 · {h.grade.grade}</small></b>
                    <span>{h.name}</span>
                    <small>{h.distance}m · {h.address}</small>
                  </button>
                </li>
              ))}
            </Homes>
          </>
        )}
      </Block>

      {kakaoKey && (
        <Block data-reveal ref={mapBoxRef}>
          <h2>지도</h2>
          <Hint>종류별로 가장 가까운 곳과 추천 건물(점수)을 표시했어요.</Hint>
          <KakaoMap appKey={kakaoKey} data={data} homes={homes} focus={focus} />
        </Block>
      )}

      <Block data-reveal>
        <h2>가까운 시설</h2>
        <Facilities>
          {facilities.map(([label, val, cat]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>
                {pinned.has(cat) ? (
                  <button type="button" onClick={() => showOnMap(cat)} aria-label={`${label} ${val}, 지도에서 보기`}>
                    {val}<span aria-hidden="true">›</span>
                  </button>
                ) : val}
              </dd>
            </div>
          ))}
        </Facilities>
      </Block>

      {data.area_rent && <AreaRent a={data.area_rent} />}
      {data.rent?.count > 0 && <RentHistory rent={data.rent} />}
    </div>
  );
}

// 만원 단위 → "1억 2,000" / "1,000"
const won = (m) => (m >= 10000 ? `${Math.floor(m / 10000)}억${m % 10000 ? ` ${(m % 10000).toLocaleString()}` : ''}` : m.toLocaleString());

// 이 동네 다가구 원룸 시세: 자취생이 제일 많이 사는 단독·다가구는 건물 단위 실거래가 안 나와서 동 단위로 보여준다
function AreaRent({ a }) {
  return (
    <Block data-reveal>
      <h2>{a.dong} 원룸 월세 시세</h2>
      {a.count < 3 ? (
        <Hint>최근 1년 이 동네 단독·다가구 원룸 월세 거래가 너무 적어서 시세를 내기 어려워요.</Hint>
      ) : (
        <>
          <Hint>단독·다가구 40㎡ 이하 월세 계약 {a.count}건 · 최근 1년 · 국토교통부 신고 기준</Hint>
          <Facilities>
            <div>
              <dt>중간 시세</dt>
              <dd>보증금 {won(a.deposit_median)} / 월 {a.rent_median}만</dd>
            </div>
            <div>
              <dt>대부분 내는 월세</dt>
              <dd>월 {a.rent_q1}~{a.rent_q3}만</dd>
            </div>
          </Facilities>
        </>
      )}
    </Block>
  );
}

function RentHistory({ rent }) {
  const { monthly, jeonse } = rent;
  return (
    <Block data-reveal>
      <h2>최근 1년 전월세 실거래</h2>
      <Hint>{rent.name} · {rent.kind} · 국토교통부 신고 기준</Hint>
          <Facilities>
            {monthly && (
              <div>
                <dt>월세 {monthly.count}건</dt>
                <dd>
                  보증금 평균 {won(monthly.deposit_avg)} / 월{' '}
                  {monthly.rent_min === monthly.rent_max ? monthly.rent_min : `${monthly.rent_min}~${monthly.rent_max}`}만
                </dd>
              </div>
            )}
            {jeonse && (
              <div>
                <dt>전세 {jeonse.count}건</dt>
                <dd>평균 {won(jeonse.deposit_avg)}</dd>
              </div>
            )}
            {rent.recent.map((d, i) => (
              <div key={i}>
                <dt>{d.date} · {d.floor}층 · {d.area}㎡</dt>
                <dd>{d.rent ? `${won(d.deposit)} / ${d.rent}만` : `전세 ${won(d.deposit)}`}</dd>
              </div>
            ))}
          </Facilities>
    </Block>
  );
}

// 도로명주소판: 파란 판, 흰 글씨, 안쪽 흰 테두리
// 로그인 상태에서만 보인다 (비로그인이면 history_id가 없다)
function FavoriteButton({ id, initial }) {
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);

  async function toggle() {
    setBusy(true);
    const { ok, data } = await api('POST', `/api/history/${id}/favorite`, { on: !on });
    setBusy(false);
    if (ok) setOn(!on); else alert(data.error);
  }

  return (
    <Fav onClick={toggle} disabled={busy} aria-pressed={on}>
      {on ? '★ 즐겨찾기됨' : '☆ 즐겨찾기'}
    </Fav>
  );
}

// 주소판 + 즐겨찾기 버튼 한 줄 (좁으면 버튼이 아래로)
const PlateRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
`;

// 즐겨찾기: 흰 알약, 켜지면 연노랑 바탕
const Fav = styled.button`
  flex: none;
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  color: ${color.ink};
  background: ${color.paper};
  border: 1px solid ${color.rule};
  border-radius: ${radius.pill};
  padding: 8px 14px;
  cursor: pointer;
  &[aria-pressed='true'] { background: ${color.soft}; border-color: ${color.plate}; }
  &:disabled { opacity: 0.5; }
`;

// 분석한 주소: 노란 알약
const Plate = styled.div`
  display: inline-block;
  max-width: 100%;
  background: ${color.plate};
  color: ${color.ink};
  border-radius: ${radius.box};
  font-size: 17px;
  font-weight: 700;
  line-height: 1.35;
  span { display: block; padding: 10px 16px; }
  small { display: block; font-size: 12px; font-weight: 500; opacity: 0.7; }
`;

// 종합 점수 카드: 노란 원 + 등급·한줄평
const Hero = styled.section`
  display: flex;
  align-items: center;
  gap: 24px;
  margin-top: 16px;
  padding: 24px 20px;
  background: ${color.paper};
  border-radius: ${radius.card};
  ${mobile} { gap: 16px; padding: 20px 16px; }
`;

const Score = styled.div`
  flex-shrink: 0;
  width: 140px;
  height: 140px;
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  font-size: 44px;
  font-weight: 800;
  line-height: 1;
  letter-spacing: -0.04em;
  font-variant-numeric: tabular-nums;
  color: ${color.ink};
  small { font-size: 14px; font-weight: 500; letter-spacing: 0; color: ${color.ink2}; margin-top: 4px; }
  /* 도넛 게이지: 회색 트랙 위에 노란 링이 12시부터 시계 방향으로 찬다 */
  svg { position: absolute; inset: 0; width: 100%; height: 100%; transform: rotate(-90deg); }
  circle { fill: none; stroke-width: 14; }
  .track { stroke: ${color.rule}; }
  .arc { stroke: ${color.plate}; stroke-dasharray: 100; stroke-dashoffset: 100; }
  ${mobile} { width: 112px; height: 112px; font-size: 38px; }
`;

const Grade = styled.div`
  display: inline-block;
  font-size: 15px;
  font-weight: 700;
  background: ${color.soft};
  border-radius: ${radius.pill};
  padding: 3px 12px;
`;

const Badges = styled.ul`
  list-style: none;
  padding: 0;
  margin: 10px 0 0;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  li {
    font-size: 13px;
    font-weight: 600;
    background: ${color.field};
    border-radius: ${radius.pill};
    padding: 4px 10px;
  }
`;

const Comment = styled.p`
  margin-top: 2px;
  color: ${color.ink2};
  font-size: 15px;
`;

const Homes = styled.ul`
  list-style: none;
  padding: 0;
  margin: 12px 0 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 10px;
  button {
    width: 100%;
    height: 100%;
    text-align: left;
    font: inherit;
    color: inherit;
    background: ${color.field};
    border: 1.5px solid transparent;
    border-radius: ${radius.box};
    padding: 14px 16px;
    cursor: pointer;
    display: flex;
    flex-direction: column;
    gap: 2px;
    &:hover, &:focus-visible { border-color: ${color.plate}; background: ${color.soft}; }
  }
  b { font-size: 26px; font-weight: 800; line-height: 1.1; font-variant-numeric: tabular-nums; }
  b small { font-size: 13px; font-weight: 500; color: ${color.ink2}; margin-left: 2px; }
  span { font-weight: 700; }
  > li > button > small { color: ${color.ink2}; font-size: 13px; }
`;

const Facilities = styled.dl`
  > div {
    display: flex;
    justify-content: space-between;
    gap: 16px;
    padding: 12px 0;
    border-bottom: 1px solid ${color.rule};
    font-size: 15px;
  }
  > div:last-child { border-bottom: none; padding-bottom: 0; }
  dt { color: ${color.ink2}; flex-shrink: 0; }
  dd { text-align: right; font-weight: 600; }
  dd button {
    all: unset;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    border-radius: 6px;
    &:hover { text-decoration: underline; }
    &:focus-visible { outline: 2px solid ${color.plate}; outline-offset: 2px; }
    span { color: ${color.ink2}; }
  }
`;
