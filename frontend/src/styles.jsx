/* 살만하니 — 회색 바탕 위 흰 카드, 포인트는 노랑 하나 (디자인 레퍼런스/) */
import { Global, css, keyframes } from '@emotion/react';
import styled from '@emotion/styled';

export const color = {
  bg:    '#F2F3F5',  // 화면 바탕 (카드 밖)
  paper: '#FFFFFF',  // 카드
  ink:   '#191F28',  // 본문·제목
  ink2:  '#6B7684',  // 보조 글씨
  rule:  '#E5E8EB',  // 구분선·트랙
  field: '#F2F3F5',  // 입력창·카드 안 작은 칸
  plate: '#FFEC45',  // 포인트 노랑 — 면(버튼·점수 원·막대)에만. 위 글씨는 ink
  soft:  '#FFF6C7',  // 연노랑 강조 바탕
  point: '#8A6400',  // 흰 바탕 위 포인트 '글씨' (노랑 글씨는 안 읽혀서 진한 황토)
  alert: '#D92D20',  // 에러에만
};

export const radius = { card: '20px', box: '14px', pill: '999px' };

export const mobile = '@media (max-width: 480px)';

export function GlobalStyle() {
  return (
    <Global
      styles={css`
        * { box-sizing: border-box; margin: 0; padding: 0; }
        :root { color-scheme: light; }
        body {
          font-family: 'Pretendard Variable', Pretendard, -apple-system, 'Apple SD Gothic Neo', sans-serif;
          background: ${color.bg};
          color: ${color.ink};
          line-height: 1.6;
          min-height: 100vh;
          -webkit-text-size-adjust: 100%;  /* 가로 전환 시 글자 확대 방지 */
          word-break: keep-all;            /* 한국어는 어절 단위로 줄바꿈 */
        }
        :focus-visible { outline: 2px solid ${color.ink}; outline-offset: 2px; }
        /* 기본 슬라이더는 밝은 accent면 남은 트랙을 검게 그려서 직접 그린다. 채운 비율은 --p로 받는다 */
        input[type='range'] {
          -webkit-appearance: none; appearance: none; width: 100%; height: 6px; border-radius: 3px; cursor: pointer;
          background: linear-gradient(to right, ${color.plate} var(--p, 0%), ${color.rule} var(--p, 0%));
        }
        input[type='range']::-webkit-slider-thumb {
          -webkit-appearance: none; width: 20px; height: 20px; border-radius: 50%;
          background: ${color.plate}; border: 3px solid #fff; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.2);
        }
        input[type='range']::-moz-range-thumb {
          width: 20px; height: 20px; border-radius: 50%;
          background: ${color.plate}; border: 3px solid #fff; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.2);
        }
        input[type='range']:focus-visible { outline: 2px solid ${color.ink}; outline-offset: 6px; }
      `}
    />
  );
}

// 16px 미만이면 iOS가 확대해 버린다
const field = css`
  font: inherit;
  font-size: 16px;
  color: ${color.ink};
  background: ${color.field};
  border: 1px solid transparent;
  border-radius: 12px;
  &::placeholder { color: #8B95A1; }
  &:focus { outline: none; background: ${color.paper}; border-color: ${color.ink}; }
`;

export const TextInput = styled.input`
  ${field};
  flex: 1;
  min-width: 0;
  padding: 14px 16px;
`;

export const NumberInput = styled.input`
  ${field};
  width: 6.5em;
  padding: 7px 10px;
  text-align: right;
`;

// secondary는 DOM으로 넘기지 않는다 (React 경고 방지)
export const Button = styled('button', { shouldForwardProp: (p) => p !== 'secondary' })`
  font: inherit;
  font-size: 16px;
  font-weight: 700;
  border-radius: 14px;
  padding: 14px 22px;
  cursor: pointer;
  white-space: nowrap;
  color: ${color.ink};
  border: 1px solid ${(p) => (p.secondary ? color.rule : color.plate)};
  background: ${(p) => (p.secondary ? color.paper : color.plate)};
  transition: filter 0.15s;
  &:hover:not(:disabled) { filter: brightness(0.96); }
  &:disabled { opacity: 0.45; cursor: default; }
`;

// 밑줄만 있는 조용한 텍스트 버튼
export const LinkButton = styled.button`
  font: inherit;
  color: inherit;
  background: none;
  border: none;
  padding: 0;
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 3px;
`;

// 섹션 = 흰 카드
export const Block = styled.section`
  margin-top: 16px;
  background: ${color.paper};
  border-radius: ${radius.card};
  padding: 22px 20px;
  h2 { font-size: 18px; font-weight: 700; letter-spacing: -0.01em; }
`;

export const Hint = styled.p`
  margin-top: 10px;
  font-size: 13px;
  color: ${color.ink2};
`;

export const Small = styled.p`
  font-size: 13px;
  color: ${color.ink2};
`;

export const Err = styled.p`
  color: ${color.alert};
  font-size: 14px;
`;

const spin = keyframes`to { transform: rotate(360deg); }`;

export const Spinner = styled.div`
  width: 20px;
  height: 20px;
  border: 2px solid ${color.rule};
  border-top-color: ${color.plate};
  border-radius: 50%;
  animation: ${spin} 0.8s linear infinite;
  margin-bottom: 12px;
  @media (prefers-reduced-motion: reduce) { animation-duration: 2.4s; }
`;
