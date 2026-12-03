"""주소 검색 실패를 '주소 없음'으로 숨기지 않는지 자체 점검: python test_kakao.py → ok
네트워크 없이 돈다 (카카오 응답은 가짜)."""

import os

os.environ["KAKAO_API_KEY"] = "fake"

import requests  # noqa: E402

import kakao  # noqa: E402


def fake_get(status, body):
    def get(url, **kw):
        res = requests.Response()
        res.status_code, res._content, res.url = status, body.encode(), url
        return res
    return get


def test_bad_key_is_fetch_error():
    kakao.SESSION.get = fake_get(403, '{"message":"disabled OPEN_MAP_AND_LOCAL service."}')
    try:
        kakao.get_coords("덕명동 604-1")
        raise AssertionError("403인데 예외가 안 났다")
    except kakao.FetchError as e:
        assert "OPEN_MAP_AND_LOCAL" in str(e), e  # 카카오가 준 이유가 로그에 남아야 한다


def test_no_result_is_none():
    kakao.SESSION.get = fake_get(200, '{"documents": []}')
    assert kakao.get_coords("없는주소123") is None


if __name__ == "__main__":
    test_bad_key_is_fetch_error()
    test_no_result_is_none()
    print("ok")
