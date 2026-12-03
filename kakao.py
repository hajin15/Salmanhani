"""
카카오 로컬 API 연동 모듈
API 키가 없으면 자동으로 데모(Mock) 데이터 반환
"""

import os
import math
import hashlib
import random
import requests
from concurrent.futures import ThreadPoolExecutor

# 외부 API 호출 공용 풀. 추천(후보 8곳 동시)도 여기로 몰려서 동시 요청이 32개를 넘지 않는다.
# 여기서 도는 작업은 POOL에 다시 맡기고 기다리면 안 된다 (자리가 다 차면 서로 기다리며 멈춘다).
# ponytail: 카카오가 429를 주기 시작하면 max_workers를 줄인다.
POOL = ThreadPoolExecutor(max_workers=32)

# 연결 재사용: requests.get은 매번 새로 TLS 연결을 맺어서 카카오 호출 하나가 1.8초씩 걸렸다
SESSION = requests.Session()
SESSION.mount("https://", requests.adapters.HTTPAdapter(pool_maxsize=32))
SESSION.mount("http://", requests.adapters.HTTPAdapter(pool_maxsize=32))

KAKAO_API_KEY = os.getenv("KAKAO_API_KEY", "")

HEADERS = {"Authorization": f"KakaoAK {KAKAO_API_KEY}"}

# 카카오 카테고리 대분류 코드 (공식 목록에 있는 것만)
CATEGORY = {
    "subway":      "SW8",   # 지하철역
    "convenience": "CS2",   # 편의점
    "mart":        "MT1",   # 대형마트
    "restaurant":  "FD6",   # 음식점
    "cafe":        "CE7",   # 카페
    "hospital":    "HP8",   # 병원
    "pharmacy":    "PM9",   # 약국
}

# 대분류 코드가 없는 시설은 키워드로 찾는다.
# (헬스장은 예전에 PT8로 부르고 있었는데, 그런 코드는 없어서 400 ValidationError였다.)
KEYWORD = {
    "gym": "헬스장",
    "police": "지구대",  # 지구대·파출소·치안센터가 다 걸린다 ("파출소"로 찾아도 결과 동일)
}

# 키워드는 이름만 맞아도 걸린다 ("노원역지구대 개방화장실"). 카테고리에 이 말이 있어야 남긴다.
KEYWORD_CATEGORY = {
    "police": "경찰서",
    "gym": "스포츠,레저",  # 없으면 '용평콘도'(숙박)·체형관리(미용)까지 헬스장으로 잡혔다
}

# 버스정류장은 여기에 없다 — 카카오 장소 DB가 정류장을 담고 있지 않다.
# "버스정류장"/"정류장" 키워드 모두 0건이고 "버스"는 상호만 걸린다.
# ponytail: 버스를 점수에 넣으려면 공공데이터포털 버스정류장 API를 별도로 붙여야 한다.


def get_coords(address: str) -> dict | None:
    """주소 → 위경도 변환"""
    if not KAKAO_API_KEY:
        return _mock_coords(address)

    # 키가 틀리거나(401) 카카오맵 서비스가 꺼져 있으면(403) FetchError로 올린다.
    # 예전엔 여기서 예외를 삼켜 None → "주소를 찾을 수 없어요"로 보여서 원인을 못 찾았다.
    data = fetch_json("https://dapi.kakao.com/v2/local/search/address.json", {"query": address}, HEADERS)
    docs = data.get("documents", [])
    if not docs:
        # 주소 검색 실패 시 키워드 검색으로 재시도
        return _keyword_search_coords(address)
    d = docs[0]
    # road_address/address는 키가 있어도 값이 null로 온다(동 단위 주소 등).
    # .get(k, {}) 는 키가 없을 때만 {}를 주므로 null이면 터진다 → (x or {}) 로 받는다.
    road = d.get("road_address") or {}
    jibun = d.get("address") or {}
    return {
        "lat": float(d["y"]),
        "lng": float(d["x"]),
        "road_address": road.get("address_name", address),
        "jibun_address": jibun.get("address_name", address),
        "building_name": road.get("building_name") or None,  # 없으면 "" → None
        # 전월세 실거래 매칭용 (rent.py): 법정동코드 앞 5자리 = 시군구, 법정동 이름, 지번 본번·부번
        "b_code": jibun.get("b_code"),
        "dong": jibun.get("region_3depth_name"),
        "main_no": jibun.get("main_address_no"),
        "sub_no": jibun.get("sub_address_no"),
    }


def _keyword_search_coords(address: str) -> dict | None:
    data = fetch_json("https://dapi.kakao.com/v2/local/search/keyword.json", {"query": address}, HEADERS)
    docs = data.get("documents", [])
    if not docs:
        return None
    d = docs[0]
    return {
        "lat": float(d["y"]),
        "lng": float(d["x"]),
        "road_address": d.get("road_address_name", address),
        "jibun_address": d.get("address_name", address),
        "building_name": d.get("place_name") or None,
    }


def _residential_at(road_address: str) -> str | None:
    """이 도로명주소에 카카오가 주거시설(아파트·빌라·오피스텔…)로 올려 둔 곳의 이름. 없으면 None."""
    for d in fetch_json("https://dapi.kakao.com/v2/local/search/keyword.json",
                        {"query": road_address, "size": 15}, HEADERS).get("documents", []):
        if d.get("road_address_name") == road_address and _home_group(d.get("category_name", "")):
            return d.get("place_name")
    return None


def home_name(road_address: str | None, building_name: str | None, is_home) -> str | None:
    """화면에 보여 줄 집 이름. 집이 아니면(역·상가·회사) None.
    건축물대장만 믿으면 주상복합(메세나폴리스)은 '집 아님', 조회 실패(신영미소랑아파트)는 '모름'이라 이름이 빠진다
    → 카카오에 그 주소로 주거시설이 있으면 집으로 본다. 둘 다 아니면 is_home()(건축물대장)으로 한 번 더."""
    if not (KAKAO_API_KEY and road_address):
        return None
    resid = _residential_at(road_address)
    if building_name and (resid or is_home()):
        return building_name  # 도로명주소의 건물 이름이 더 짧고 깔끔하다 ('래미안 원베일리')
    return resid


def suggest(q: str, is_home) -> list:
    """검색창 자동완성 → [{'name': 집 이름 또는 None, 'address': 주소}] 최대 6개.
    이름은 집(아파트·빌라·주택·오피스텔)일 때만 붙인다 — '강남대로 지하 396'의 건물 이름은 '강남역'이다.
    주소로 치면 주소 검색 + 건축물대장(is_home(coords) → bool)으로, 이름으로 치면 키워드 검색 + 카카오 카테고리로 가린다."""
    if not KAKAO_API_KEY:
        return []
    addr_docs = fetch_json("https://dapi.kakao.com/v2/local/search/address.json",
                           {"query": q, "size": 3}, HEADERS).get("documents", [])
    # 주소 결과(최대 3건)마다 카카오·건축물대장을 한 번씩 더 본다 → 동시에
    jobs = []
    for d in addr_docs:
        road, jibun = d.get("road_address") or {}, d.get("address") or {}
        addr = road.get("address_name") or d.get("address_name")
        coords = {"b_code": jibun.get("b_code"), "main_no": jibun.get("main_address_no"),
                  "sub_no": jibun.get("sub_address_no")}
        jobs.append((addr, POOL.submit(home_name, addr, road.get("building_name"), lambda c=coords: is_home(c))))
    out = [{"name": job.result(), "address": addr} for addr, job in jobs]

    for d in fetch_json("https://dapi.kakao.com/v2/local/search/keyword.json",
                        {"query": q, "size": 15}, HEADERS).get("documents", []):
        if _home_group(d.get("category_name", "")):  # 역·가게·회사는 버린다
            out.append({"name": d.get("place_name"),
                        "address": d.get("road_address_name") or d.get("address_name")})

    # 같은 주소가 두 검색에 다 나오면 한 줄로 (이름 있는 쪽을 남긴다)
    by_addr = {}
    for s in out:
        if s["address"] and (s["address"] not in by_addr or (s["name"] and not by_addr[s["address"]]["name"])):
            by_addr[s["address"]] = s
    return list(by_addr.values())[:6]


class FetchError(Exception):
    """외부 API 호출 실패. 빈 목록으로 삼키면 '시설 0곳'으로 점수가 깎이므로 위로 올린다.
    (실제로 버스 API가 한 번 실패해서 같은 주소가 66점 → 70점으로 바뀌었다.)"""


def fetch_json(url: str, params: dict, headers: dict | None = None) -> dict:
    # ponytail: 2회 재시도(총 3번, 최악 15초). 그래도 자주 실패하면 백오프나 캐시를 붙인다.
    for _ in range(3):
        try:
            res = SESSION.get(url, headers=headers, params=params, timeout=5)
            res.raise_for_status()
            return res.json()
        except (requests.RequestException, ValueError) as e:  # 한글 키는 UnicodeEncodeError(ValueError)
            # 카카오는 403 본문에 이유를 적어준다 (예: "disabled OPEN_MAP_AND_LOCAL service")
            body = e.response.text[:200] if getattr(e, "response", None) is not None else ""
            err = f"{e} {body}"
    raise FetchError(f"{url} 호출 실패: {err}")


def _paged_search(url: str, params: dict) -> list:
    """카테고리·키워드 검색 공통 페이징 (최대 3페이지 = 45건)"""
    results = []
    page = 1
    while True:
        data = fetch_json(url, {**params, "size": 15, "page": page}, HEADERS)
        for d in data.get("documents", []):
            dist = d.get("distance")
            if dist in (None, ""):
                continue  # 거리 없는 결과는 점수 계산에 못 쓴다 (0으로 넣으면 바로 앞인 척함)
            results.append({
                "name": d["place_name"],
                "distance": int(dist),
                "address": d.get("road_address_name", ""),
                "lat": float(d["y"]),
                "lng": float(d["x"]),
                "category": d.get("category_name", ""),
            })
        if data.get("meta", {}).get("is_end") or page >= 3:
            break
        page += 1

    return results


def search_nearby(lat: float, lng: float, category_key: str, radius: int = 1500) -> list:
    """대분류 코드로 주변 시설 검색 → [{'name':..., 'distance':..., 'address':...}]"""
    if not KAKAO_API_KEY:
        return _mock_facilities(lat, lng, category_key, radius)

    cat_code = CATEGORY.get(category_key)
    if not cat_code:
        return []

    return _paged_search("https://dapi.kakao.com/v2/local/search/category.json", {
        "category_group_code": cat_code,
        "x": lng, "y": lat, "radius": radius, "sort": "distance",
    })


def count_nearby(lat: float, lng: float, category_key: str, radius: int) -> int | None:
    """반경 안 시설 총개수. 목록 검색은 45건에서 끊기므로 meta.total_count를 쓴다. 데모면 None."""
    if not KAKAO_API_KEY:
        return None
    data = fetch_json("https://dapi.kakao.com/v2/local/search/category.json", {
        "category_group_code": CATEGORY[category_key], "x": lng, "y": lat, "radius": radius, "size": 1,
    }, HEADERS)
    return data.get("meta", {}).get("total_count", 0)


def search_nearby_keyword(lat: float, lng: float, category_key: str, radius: int = 1500) -> list:
    """대분류 코드가 없는 시설(헬스장 등)을 키워드로 검색"""
    if not KAKAO_API_KEY:
        return _mock_facilities(lat, lng, category_key, radius)

    query = KEYWORD.get(category_key)
    if not query:
        return []

    places = _paged_search("https://dapi.kakao.com/v2/local/search/keyword.json", {
        "query": query,
        "x": lng, "y": lat, "radius": radius, "sort": "distance",
    })
    must = KEYWORD_CATEGORY.get(category_key)
    return [p for p in places if must in p["category"]] if must else places


# 카카오 '부동산 > 주거시설 > X'의 X → 추천 그룹. 자취방 기준이라 아파트 / 그 외(원룸) 둘로만 나눈다.
# 카카오엔 '원룸' 분류가 없고, 원룸촌 다가구는 '빌라,주택'으로 잡힌다. 예전엔 오피스텔·빌라를 따로 나눴더니
# 원룸촌(덕명동 600-1) 바로 옆 오피스텔 하나 때문에 '오피스텔' 그룹이 되어 주변 빌라 원룸 40곳을 다 놓쳤다.
ONEROOM = "원룸·오피스텔·빌라"
HOME_GROUP = {"아파트": "아파트", "오피스텔": ONEROOM, "도시형생활주택": ONEROOM, "빌라,주택": ONEROOM}
HOME_QUERIES = ("아파트", "오피스텔", "도시형생활주택", "빌라")
# 전월세 실거래 유형(rent.py) → 추천 그룹
RENT_GROUP = {"아파트": "아파트", "오피스텔": ONEROOM, "연립다세대": ONEROOM}


def _home_group(category: str) -> str | None:
    parts = category.split(" > ")
    # 정확히 3단계만: 4단계는 '아파트부속시설' 같은 딸린 시설
    if len(parts) == 3 and parts[:2] == ["부동산", "주거시설"]:
        return HOME_GROUP.get(parts[2])
    return None


def search_homes(lat: float, lng: float, rent_kind: str | None = None, home_group: str | None = None,
                 radius: int = 3000, n: int = 8) -> tuple[str | None, list]:
    """주변 주거건물 후보 (추천용) → (검색한 집의 그룹, 같은 그룹 후보 n곳).
    그룹: 건축물대장(home_group) → 50m 안 주거시설 → 전월세 유형 → 150m 안 가장 가까운 주거시설 순.
    다 모르면 추천하지 않는다 (아파트와 원룸을 섞어 추천하면 쓸모가 없다)."""
    if not KAKAO_API_KEY:
        return None, []
    jobs = [POOL.submit(_paged_search, "https://dapi.kakao.com/v2/local/search/keyword.json", {
        "query": q, "x": lng, "y": lat, "radius": radius, "sort": "distance",
    }) for q in HOME_QUERIES]
    seen = {}
    for f in jobs:
        for p in f.result():
            g = _home_group(p["category"])
            if g and "(예정)" not in p["name"]:
                # 이름만으로 묶으면 '동아'처럼 흔한 이름의 다른 건물이 빠진다. 여러 검색어에 같은 건물이 걸리는 건 주소로 묶인다
                seen.setdefault((p["name"], p["address"]), {**p, "group": g})
    homes = sorted(seen.values(), key=lambda p: p["distance"])

    def nearest_group(max_dist):
        return next((p["group"] for p in homes if p["distance"] <= max_dist), None)

    group = home_group or nearest_group(50) or RENT_GROUP.get((rent_kind or "").split("·")[0]) or nearest_group(150)
    if group is None:
        return None, []
    # 150m 안은 시설 목록이 거의 같아 점수도 같다 → 추천 의미가 없다
    homes = [p for p in homes if p["distance"] >= 150 and p["group"] == group]
    # ponytail: 거리순으로 고르게 n곳만 채점한다 (한 곳당 카카오 호출 수십 번). 더 넓히려면 결과 캐시부터.
    return group, homes[::max(1, len(homes) // n)][:n]


def get_all_facilities(lat: float, lng: float) -> dict:
    """전체 시설 조회 — 카테고리끼리 동시에 부른다 (차례로 부르면 3초, 동시에 하면 페이지 수만큼만)"""
    jobs = {
        "subway":      POOL.submit(search_nearby, lat, lng, "subway", 2000),
        "convenience": POOL.submit(search_nearby, lat, lng, "convenience", 1000),
        "mart":        POOL.submit(search_nearby, lat, lng, "mart", 2000),
        "restaurant":  POOL.submit(search_nearby, lat, lng, "restaurant", 1000),
        "cafe":        POOL.submit(search_nearby, lat, lng, "cafe", 1000),
        "hospital":    POOL.submit(search_nearby, lat, lng, "hospital", 1500),
        "pharmacy":    POOL.submit(search_nearby, lat, lng, "pharmacy", 1000),
        "gym":         POOL.submit(search_nearby_keyword, lat, lng, "gym", 1500),
        "police":      POOL.submit(search_nearby_keyword, lat, lng, "police", 1500),
        "restaurant_500": POOL.submit(count_nearby, lat, lng, "restaurant", 500),  # 식생활 만점 기준(50곳)이 45건보다 커서
    }
    return {k: f.result() for k, f in jobs.items()}  # FetchError는 그대로 위로 올라간다


# ─── Mock 데이터 (API 키 없을 때) ───────────────────────────────────

_PRESET_ADDRESSES = {
    "강남": (37.4979, 127.0276),
    "역삼": (37.5007, 127.0368),
    "홍대": (37.5572, 126.9235),
    "신촌": (37.5552, 126.9368),
    "건대": (37.5403, 127.0705),
    "노원": (37.6542, 127.0568),
    "인천": (37.4563, 126.7052),
    "수원": (37.2636, 127.0286),
    "대전": (36.3504, 127.3845),
    "대구": (35.8714, 128.6014),
    "부산": (35.1796, 129.0756),
}


def _mock_coords(address: str) -> dict:
    """주소 해시 기반 일관된 가상 좌표 반환"""
    for key, coords in _PRESET_ADDRESSES.items():
        if key in address:
            return {
                "lat": coords[0] + _jitter(address, 0),
                "lng": coords[1] + _jitter(address, 1),
                "road_address": address,
                "jibun_address": address,
                "is_demo": True,
            }

    # 알 수 없는 주소 → 서울 기본값 + 해시 기반 위치
    base_lat, base_lng = 37.5665, 126.9780
    return {
        "lat": base_lat + _jitter(address, 0) * 0.5,
        "lng": base_lng + _jitter(address, 1) * 0.5,
        "road_address": address,
        "jibun_address": address,
        "is_demo": True,
    }


def _jitter(seed_str: str, idx: int) -> float:
    h = int(hashlib.md5((seed_str + str(idx)).encode()).hexdigest(), 16)
    return (h % 200 - 100) / 1000.0


def _mock_facilities(lat: float, lng: float, category_key: str, radius: int) -> list:
    """카테고리별 가상 시설 목록 (좌표 기반 시드로 일관성 유지)"""
    rng = random.Random(int((lat + lng) * 1000) + hash(category_key))

    configs = {
        "subway":      {"count_range": (0, 3),  "dist_range": (200, 1800), "names": ["○○역", "△△역", "□□역"]},
        "bus":         {"count_range": (2, 8),  "dist_range": (50, 400),   "names": ["버스정류장"]},
        "convenience": {"count_range": (1, 5),  "dist_range": (80, 600),   "names": ["GS25", "CU", "세븐일레븐", "이마트24", "미니스톱"]},
        "mart":        {"count_range": (0, 2),  "dist_range": (400, 2000), "names": ["이마트", "홈플러스", "롯데마트", "코스트코"]},
        "restaurant":  {"count_range": (5, 20), "dist_range": (100, 800),  "names": ["김치찌개", "삼겹살집", "중식당", "분식집", "한식집", "일식집"]},
        "cafe":        {"count_range": (2, 10), "dist_range": (100, 700),  "names": ["스타벅스", "이디야", "메가커피", "빽다방", "카페"]},
        "hospital":    {"count_range": (0, 4),  "dist_range": (200, 1500), "names": ["내과의원", "외과의원", "피부과", "정형외과", "이비인후과"]},
        "pharmacy":    {"count_range": (1, 4),  "dist_range": (100, 1000), "names": ["○○약국", "△△약국", "건강약국"]},
        "gym":         {"count_range": (0, 3),  "dist_range": (300, 1500), "names": ["헬스장", "피트니스센터", "스포츠센터"]},
        "police":      {"count_range": (0, 2),  "dist_range": (200, 1500), "names": ["○○지구대", "△△파출소"]},
    }

    cfg = configs.get(category_key, {"count_range": (0, 2), "dist_range": (200, 1500), "names": ["시설"]})
    count = rng.randint(*cfg["count_range"])
    result = []
    for i in range(count):
        name = rng.choice(cfg["names"])
        dist = rng.randint(*cfg["dist_range"])
        if dist <= radius:
            # 지도 핀용 가상 좌표: 기준점에서 dist(m)만큼 임의 방향으로 (위도 1도 ≈ 111km)
            ang = rng.uniform(0, 2 * math.pi)
            result.append({
                "name": f"{name} {i+1}호점" if count > 1 else name, "distance": dist, "address": "데모 주소",
                "lat": lat + dist * math.cos(ang) / 111_000,
                "lng": lng + dist * math.sin(ang) / (111_000 * math.cos(math.radians(lat))),
            })

    result.sort(key=lambda x: x["distance"])
    return result
