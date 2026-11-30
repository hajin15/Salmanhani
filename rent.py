"""
전월세 실거래 조회 (국토부, 공공데이터포털)

버스와 같은 DATA_GO_KR_API_KEY를 쓴다. 키는 하나지만 서비스마다 활용신청을 따로 해야 하고,
신청 안 한 서비스는 403(SERVICE_KEY_IS_NOT_REGISTERED_ERROR)이 온다.
점수에 안 들어가는 참고 정보라, 실패하면 None → 화면에서 섹션을 숨긴다.

API는 '시군구 + 계약월' 단위로만 준다. 최근 12개월 × 건물 유형 3개를 받아서
법정동·지번이 같은 거래만 남긴다. 단독·다가구는 지번을 가려서 공개하므로 뺐다.
"""

import os
import datetime
import statistics
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache

import requests

API_KEY = os.getenv("DATA_GO_KR_API_KEY", "")
BASE = "http://apis.data.go.kr/1613000/"
MONTHS = 12

# 유형: (서비스 경로, 건물명 필드)
SERVICES = {
    "아파트":     ("RTMSDataSvcAptRent/getRTMSDataSvcAptRent", "aptNm"),
    "오피스텔":   ("RTMSDataSvcOffiRent/getRTMSDataSvcOffiRent", "offiNm"),
    "연립다세대": ("RTMSDataSvcRHRent/getRTMSDataSvcRHRent", "mhouseNm"),
}


# ponytail: 프로세스 메모리 캐시. 이번 달 거래는 계속 늘어나니 서버를 다시 켜야 갱신된다.
@lru_cache(maxsize=1024)
def _month(svc: str, lawd: str, ym: str) -> list:
    items, page = [], 1
    while True:
        r = requests.get(BASE + svc, timeout=10, params={
            "serviceKey": API_KEY, "LAWD_CD": lawd, "DEAL_YMD": ym,
            "numOfRows": 1000, "pageNo": page,
        })
        r.raise_for_status()
        items += parse(r.content)
        total = int(ET.fromstring(r.content).findtext(".//totalCount") or 0)
        if len(items) >= total or page >= 10:
            return items
        page += 1


def parse(xml: bytes) -> list:
    root = ET.fromstring(xml)
    code = root.findtext(".//resultCode")
    if code not in (None, "00", "000"):  # 트래픽 초과 등은 200 + 에러코드로 온다
        raise ValueError(f"resultCode={code}")
    return [{c.tag: (c.text or "").strip() for c in it} for it in root.iter("item")]


def _months(today: datetime.date) -> list:
    y, m = today.year, today.month
    out = []
    for _ in range(MONTHS):
        out.append(f"{y}{m:02d}")
        y, m = (y, m - 1) if m > 1 else (y - 1, 12)
    return out


def _num(s: str) -> float:
    return float((s or "0").replace(",", "") or 0)


def lookup(coords: dict) -> dict | None:
    """kakao.get_coords 결과 → 이 건물의 최근 1년 전월세 요약 (모르면 None)"""
    b_code, dong, main = coords.get("b_code"), coords.get("dong"), coords.get("main_no")
    if not (API_KEY and b_code and dong and main):
        return None
    sub = coords.get("sub_no") or "0"
    jibun = main if sub == "0" else f"{main}-{sub}"

    jobs = [(kind, svc, name_key, ym) for kind, (svc, name_key) in SERVICES.items() for ym in _months(datetime.date.today())]
    try:
        with ThreadPoolExecutor(max_workers=12) as ex:
            pages = list(ex.map(lambda j: _month(j[1], b_code[:5], j[3]), jobs))
    except (requests.RequestException, ET.ParseError, ValueError):
        return None

    deals = []
    for (kind, _, name_key, _), items in zip(jobs, pages):
        for it in items:
            if it.get("umdNm") == dong and it.get("jibun") == jibun:
                deals.append({
                    "kind": kind,
                    "name": it.get(name_key, ""),
                    "date": f"{it.get('dealYear')}.{int(_num(it.get('dealMonth'))):02d}.{int(_num(it.get('dealDay'))):02d}",
                    "deposit": int(_num(it.get("deposit"))),      # 만원
                    "rent": int(_num(it.get("monthlyRent"))),     # 만원, 0이면 전세
                    "area": round(_num(it.get("excluUseAr")), 1), # ㎡
                    "floor": it.get("floor", ""),
                })
    return summarize(deals)


# 단독·다가구는 지번을 가려서 공개 → 건물 단위는 못 찾고, '이 동네 원룸 시세'로 쓴다
SH = "RTMSDataSvcSHRent/getRTMSDataSvcSHRent"
ONEROOM_MAX_AREA = 40  # ㎡. 다가구 원룸·투룸 소형 계약만 남긴다


def area_rent(coords: dict) -> dict | None:
    """같은 법정동 단독·다가구 소형 월세 시세 (최근 1년). 모르면 None"""
    b_code, dong = coords.get("b_code"), coords.get("dong")
    if not (API_KEY and b_code and dong):
        return None
    try:
        with ThreadPoolExecutor(max_workers=12) as ex:
            pages = list(ex.map(lambda ym: _month(SH, b_code[:5], ym), _months(datetime.date.today())))
    except (requests.RequestException, ET.ParseError, ValueError):
        return None
    deals = [
        (int(_num(it.get("deposit"))), int(_num(it.get("monthlyRent"))))
        for items in pages for it in items
        if it.get("umdNm") == dong and _num(it.get("monthlyRent")) > 0
        and 0 < _num(it.get("totalFloorAr")) <= ONEROOM_MAX_AREA
    ]
    return summarize_area(dong, deals)


def summarize_area(dong: str, deals: list) -> dict:
    """(보증금, 월세) 목록 → 중앙값·보통 범위. 큰 평수·반전세 몇 건에 평균이 튀어서 중앙값을 쓴다."""
    if len(deals) < 3:  # 너무 적으면 시세라고 부르기 어렵다
        return {"dong": dong, "count": len(deals)}
    deposits = [d for d, _ in deals]
    rents = [r for _, r in deals]
    q1, _, q3 = statistics.quantiles(rents, n=4)
    return {
        "dong": dong,
        "count": len(deals),
        "deposit_median": round(statistics.median(deposits)),
        "rent_median": round(statistics.median(rents)),
        "rent_q1": round(q1),  # 가운데 50% 거래의 월세 범위
        "rent_q3": round(q3),
    }


def summarize(deals: list) -> dict:
    deals = sorted(deals, key=lambda d: d["date"], reverse=True)
    monthly = [d for d in deals if d["rent"] > 0]
    jeonse = [d for d in deals if d["rent"] == 0]
    avg = lambda xs: round(sum(xs) / len(xs))
    return {
        "count": len(deals),
        "name": deals[0]["name"] if deals else None,
        "kind": "·".join(dict.fromkeys(d["kind"] for d in deals)) or None,  # 주상복합은 "아파트·오피스텔"
        "monthly": monthly and {
            "count": len(monthly),
            "deposit_avg": avg([d["deposit"] for d in monthly]),
            "rent_min": min(d["rent"] for d in monthly),
            "rent_max": max(d["rent"] for d in monthly),
        } or None,
        "jeonse": jeonse and {"count": len(jeonse), "deposit_avg": avg([d["deposit"] for d in jeonse])} or None,
        "recent": deals[:3],
    }


# ─── 건축물대장: 이 집이 아파트인지 원룸·빌라인지 (주변 추천을 같은 종류끼리 하려고) ───────────
# 카카오 장소 DB엔 원룸촌 다가구가 거의 없고 실거래도 다가구는 지번을 가려서, 그 둘로는 종류를 모를 때가 많았다.

BLD_URL = "https://apis.data.go.kr/1613000/BldRgstHubService/getBrTitleInfo"
APT, ONEROOM = "아파트", "원룸·오피스텔·빌라"  # kakao.HOME_GROUP 값과 같아야 한다
NOT_HOME = "집 아님"  # 대장에 건물은 있는데 주거 용도가 없다 (사무실·상가·학교) → 추천을 숨긴다
_ONEROOM_WORDS = ("오피스텔", "다세대", "다가구", "연립", "단독주택", "도시형", "공동주택")


def group_of(purposes: str) -> str | None:
    """주용도+기타용도 문자열 → 추천 그룹. 1층 상가 다가구는 주용도가 '근린생활시설'이라 기타용도까지 본다."""
    if "아파트" in purposes:
        return APT
    return ONEROOM if any(w in purposes for w in _ONEROOM_WORDS) else None


@lru_cache(maxsize=4096)  # 예외는 캐시되지 않는다 → 실패한 지번은 다음에 다시 묻는다
def _building(sigungu: str, bjdong: str, bun: str, ji: str) -> str | None:
    params = {"serviceKey": API_KEY, "sigunguCd": sigungu, "bjdongCd": bjdong, "platGbCd": "0",
              "bun": bun, "ji": ji, "_type": "json", "numOfRows": 10}
    # 서버가 몰려서 5초 뒤 타임아웃을 주는 일이 잦다(실측 16번 중 11번). 성공은 0.1초라 1초에서 끊고 다시 묻는다.
    # ponytail: 최악 3초. 시설 조회와 동시에 돌아서 분석이 그만큼 늦어지진 않는다.
    for _ in range(3):
        try:
            d = requests.get(BLD_URL, params=params, timeout=1).json()
        except (requests.RequestException, ValueError):
            continue
        if "response" in d:
            break
    else:
        raise LookupError("건축물대장 조회 실패")
    items = d["response"].get("body", {}).get("items") or {}
    items = items.get("item", []) if isinstance(items, dict) else []
    items = [items] if isinstance(items, dict) else items
    main = [i for i in items if i.get("mainAtchGbCdNm") == "주건축물"] or items
    if not main:
        return None  # 대장에 이 지번이 없다 (필지가 나뉘었거나 미등록) → 모름
    groups = {group_of(f"{i.get('mainPurpsCdNm', '')},{i.get('etcPurps', '')}") for i in main}
    return APT if APT in groups else ONEROOM if ONEROOM in groups else NOT_HOME


def building_group(coords: dict) -> str | None:
    """kakao.get_coords 결과 → '아파트' / '원룸·오피스텔·빌라' / '집 아님' / None(모름·조회 실패)"""
    b_code, main = coords.get("b_code"), coords.get("main_no")
    if not (API_KEY and b_code and main):
        return None
    try:
        return _building(b_code[:5], b_code[5:], main.zfill(4), (coords.get("sub_no") or "0").zfill(4))
    except LookupError:
        return None


if __name__ == "__main__":
    # 건축물대장 용도 → 그룹 (실측 값들)
    assert group_of("공동주택,공동주택(아파트)") == APT
    assert group_of("제2종근린생활시설,단독주택,제2종근린생활시설") == ONEROOM  # 덕명동 1층 상가 다가구
    assert group_of("공동주택,다세대주택") == ONEROOM
    assert group_of("업무시설,오피스텔") == ONEROOM
    assert group_of("판매시설,판매시설") is None  # 강남역지하도상가
    assert group_of("교육연구시설,교육연구시설") is None
    import kakao
    assert NOT_HOME not in kakao.HOME_GROUP.values()
    assert {APT, ONEROOM} == set(kakao.HOME_GROUP.values())  # 추천 그룹 이름이 어긋나면 같은 종류 필터가 빈다

    sample = b"""<response><header><resultCode>000</resultCode></header><body><items>
    <item><offiNm>A</offiNm><umdNm>X</umdNm><jibun>1-2</jibun><deposit>1,000</deposit><monthlyRent>50</monthlyRent>
    <excluUseAr>23.5</excluUseAr><floor>3</floor><dealYear>2026</dealYear><dealMonth>9</dealMonth><dealDay>1</dealDay></item>
    </items><totalCount>1</totalCount></body></response>"""
    assert parse(sample)[0]["deposit"] == "1,000"
    s = summarize([
        {"kind": "오피스텔", "name": "A", "date": "2026.09.01", "deposit": 1000, "rent": 50, "area": 23.5, "floor": "3"},
        {"kind": "오피스텔", "name": "A", "date": "2026.10.01", "deposit": 1000, "rent": 60, "area": 23.5, "floor": "5"},
        {"kind": "오피스텔", "name": "A", "date": "2026.03.01", "deposit": 12000, "rent": 0, "area": 23.5, "floor": "2"},
    ])
    assert s["count"] == 3 and s["recent"][0]["date"] == "2026.10.01"
    assert s["monthly"] == {"count": 2, "deposit_avg": 1000, "rent_min": 50, "rent_max": 60}
    assert s["jeonse"] == {"count": 1, "deposit_avg": 12000}
    assert summarize([])["monthly"] is None
    assert _months(datetime.date(2026, 2, 5))[:3] == ["202602", "202601", "202512"]
    a = summarize_area("X", [(500, 40), (500, 45), (1000, 50), (300, 45), (5000, 20)])
    assert a["rent_median"] == 45 and a["deposit_median"] == 500 and a["count"] == 5, a
    assert a["rent_q1"] <= 45 <= a["rent_q3"]
    assert summarize_area("X", [(500, 40)]) == {"dong": "X", "count": 1}
    print("ok")
