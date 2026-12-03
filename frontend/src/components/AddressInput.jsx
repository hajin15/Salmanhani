import { useEffect, useId, useRef, useState } from 'react';
import styled from '@emotion/styled';
import { TextInput, color, radius } from '../styles.jsx';
import { api } from '../lib.js';

// 주소 입력 + 자동완성 (홈 검색창, 비교 입력칸)
// 목록 한 줄 = 건물 이름(굵게) + 주소(작은 회색). 고르면 주소가 들어가고 onPick이 불린다.
export default function AddressInput({ value, onChange, onPick, onKeyDown, ...rest }) {
  const [items, setItems] = useState([]);
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const typed = useRef(false);  // 사용자가 친 글자만 조회 (최근 검색어 등으로 채워진 값은 안 띄운다)
  const listId = useId();

  useEffect(() => {
    if (!typed.current) return;
    const q = value.trim();
    if (q.length < 2) { setItems([]); return; }
    let live = true;
    const t = setTimeout(async () => {
      const { ok, data } = await api('GET', `/api/suggest?q=${encodeURIComponent(q)}`);
      if (live) { setItems(ok ? data.results : []); setActive(-1); setOpen(true); }
    }, 250);
    return () => { live = false; clearTimeout(t); };  // 빨리 치면 앞 요청 결과는 버린다
  }, [value]);

  function pick(s) {
    typed.current = false;
    setOpen(false);
    onChange(s.address);
    onPick?.(s.address);
  }

  function keyDown(e) {
    const shown = open && items.length > 0;
    if (shown && e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (a + 1) % items.length); return; }
    if (shown && e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a <= 0 ? items.length - 1 : a - 1)); return; }
    if (shown && e.key === 'Escape') { setOpen(false); return; }
    if (shown && e.key === 'Enter' && active >= 0) { e.preventDefault(); pick(items[active]); return; }
    if (e.key === 'Enter') { typed.current = false; setOpen(false); }
    onKeyDown?.(e);
  }

  const shown = open && items.length > 0;
  return (
    <Wrap>
      <TextInput
        {...rest}
        type="text"
        value={value}
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls={listId}
        aria-activedescendant={shown && active >= 0 ? `${listId}-${active}` : undefined}
        onChange={(e) => { typed.current = true; onChange(e.target.value); }}
        onKeyDown={keyDown}
        onBlur={() => setOpen(false)}
        onFocus={() => items.length && typed.current && setOpen(true)}
      />
      {shown && (
        <List id={listId} role="listbox">
          {items.map((s, i) => (
            <li
              key={`${s.name}|${s.address}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}  // 입력창 blur보다 먼저 → 클릭이 먹힌다
              onClick={() => pick(s)}
            >
              <b>{s.name || s.address}</b>
              {s.name && <small>{s.address}</small>}
            </li>
          ))}
        </List>
      )}
    </Wrap>
  );
}

const Wrap = styled.div`
  position: relative;
  flex: 1;
  min-width: 0;
  display: flex;
`;

const List = styled.ul`
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  z-index: 20;
  list-style: none;
  margin: 0;
  padding: 6px;
  background: ${color.paper};
  border: 1px solid ${color.rule};
  border-radius: ${radius.box};
  box-shadow: 0 8px 24px rgba(25, 31, 40, 0.12);
  li {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 10px 12px;
    border-radius: 10px;
    cursor: pointer;
    text-align: left;
  }
  li:hover, li[aria-selected='true'] { background: ${color.field}; }
  b { font-size: 15px; font-weight: 700; color: ${color.ink}; }
  small { font-size: 13px; color: ${color.ink2}; }
`;
