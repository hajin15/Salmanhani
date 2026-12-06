import styled from '@emotion/styled';
import { color } from '../styles.jsx';

// 점수 계산 설명 — scoring.py 기준을 바꾸면 여기도 맞출 것
const HOW = [
  ['교통', '지하철역 거리(최대 70%) + 300m 안 버스정류장 수(최대 30%). 역이 멀수록 버스 비중이 커져서, 역이 없어도 버스가 촘촘하면 절반 넘게 받아요'],
  ['편의시설', '가장 가까운 편의점 거리 + 근처 편의점 수 + 마트 거리'],
  ['식생활', '500m 안 음식점 수(50곳 이상이면 최고) + 카페 수 가산점'],
  ['의료', '가장 가까운 병원 거리 + 약국 거리'],
  ['여가·운동', '가장 가까운 헬스장 거리 (200m 안이면 만점)'],
  ['야간 안전', '300m 안 CCTV 대수 40% + 지구대·파출소 거리 30% + 밤에도 불 켜진 편의점 수 30%'],
];

// 홈 맨 아래와 MY > 앱 정보에서 같이 쓰는 '점수는 어떻게 계산될까' 접기 카드
export default function ScoreGuide() {
  // 네이티브 접기/펼치기: 키보드·스크린리더 지원은 브라우저가 해 준다
  return (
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
  );
}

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
  /* 아래 여백은 카드 안쪽에 — 회색 박스의 margin-bottom은 카드 밖으로 빠져서 박스가 카드 끝에 붙었다 */
  &[open] { padding-bottom: 20px; }
  &[open] summary::after { transform: rotate(90deg); }
  ol { padding-left: 18px; line-height: 1.6; }
  dl { margin-top: 14px; }
  dl > div { display: flex; gap: 12px; padding: 10px 0; border-top: 1px solid ${color.rule}; }
  dt { flex: none; width: 4.5em; font-weight: 700; color: ${color.ink}; }
  > p { margin: 12px 0 0; padding: 12px 14px; border-radius: 12px; background: ${color.field}; line-height: 1.6; }
  @media (prefers-reduced-motion: reduce) { summary::after { transition: none; } }
`;
