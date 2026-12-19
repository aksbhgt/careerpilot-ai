from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from fastapi import HTTPException

from app import rate_limit


def enabled_settings(limit=60, prefix="careerpilot:test:rate"):
    return SimpleNamespace(
        rate_limit_enabled=True,
        rate_limit_requests_per_minute=limit,
        rate_limit_key_prefix=prefix,
        upstash_redis_rest_url="https://example.upstash.io",
        upstash_redis_rest_token=SimpleNamespace(
            get_secret_value=lambda: "test-token"
        ),
    )


def test_requests_within_limit_are_allowed(monkeypatch):
    monkeypatch.setattr(
        rate_limit, "get_settings", lambda: enabled_settings(limit=2)
    )

    class FakeStore:
        def consume(self, key, window_ms):
            assert key.startswith("careerpilot:test:rate:user:")
            assert window_ms == 60_000
            return 2, 30_000

    monkeypatch.setattr(rate_limit, "UpstashRateLimitStore", lambda *args: FakeStore())

    rate_limit.enforce_user_rate_limit("verified-user-id")


def test_environment_prefixes_separate_user_keys(monkeypatch):
    settings = enabled_settings(prefix="careerpilot:staging:rate")
    keys = []

    class FakeStore:
        def consume(self, key, window_ms):
            keys.append(key)
            return 1, window_ms

    monkeypatch.setattr(rate_limit, "get_settings", lambda: settings)
    monkeypatch.setattr(rate_limit, "UpstashRateLimitStore", lambda *args: FakeStore())

    rate_limit.enforce_user_rate_limit("verified-user-id")
    settings = enabled_settings(prefix="careerpilot:production:rate")
    rate_limit.enforce_user_rate_limit("verified-user-id")

    assert keys[0] != keys[1]
    assert keys[0].rsplit(":", 1)[-1] == keys[1].rsplit(":", 1)[-1]
    assert keys[0].startswith("careerpilot:staging:rate:user:")
    assert keys[1].startswith("careerpilot:production:rate:user:")


def test_exceeded_limit_returns_429(monkeypatch):
    monkeypatch.setattr(
        rate_limit, "get_settings", lambda: enabled_settings(limit=2)
    )

    class FakeStore:
        def consume(self, key, window_ms):
            return 3, 25_000

    monkeypatch.setattr(rate_limit, "UpstashRateLimitStore", lambda *args: FakeStore())

    with pytest.raises(HTTPException) as exc:
        rate_limit.enforce_user_rate_limit("verified-user-id")

    assert exc.value.status_code == 429
    assert exc.value.headers["Retry-After"] == "25"


def test_store_failure_returns_503(monkeypatch):
    monkeypatch.setattr(
        rate_limit, "get_settings", lambda: enabled_settings()
    )

    class BrokenStore:
        def consume(self, key, window_ms):
            raise RuntimeError("private store details")

    monkeypatch.setattr(rate_limit, "UpstashRateLimitStore", lambda *args: BrokenStore())

    with pytest.raises(HTTPException) as exc:
        rate_limit.enforce_user_rate_limit("verified-user-id")

    assert exc.value.status_code == 503
    assert "private store details" not in str(exc.value.detail)


def test_disabled_limiter_does_not_call_store(monkeypatch):
    monkeypatch.setattr(
        rate_limit,
        "get_settings",
        lambda: SimpleNamespace(rate_limit_enabled=False),
    )

    def unexpected_store(*args):
        raise AssertionError("Store must not be created when disabled")

    monkeypatch.setattr(rate_limit, "UpstashRateLimitStore", unexpected_store)

    rate_limit.enforce_user_rate_limit("verified-user-id")


def test_upstash_store_sends_atomic_script(monkeypatch):
    response = Mock()
    response.json.return_value = {"result": [4, 30_000]}
    response.raise_for_status.return_value = None
    post = Mock(return_value=response)
    monkeypatch.setattr(rate_limit.httpx, "post", post)

    store = rate_limit.UpstashRateLimitStore(
        "https://example.upstash.io", "test-token"
    )
    result = store.consume("test-key", 60_000)

    assert result == (4, 30_000)
    args, kwargs = post.call_args
    assert args == ("https://example.upstash.io",)
    assert kwargs["json"][0] == "EVAL"
    assert kwargs["json"][1] == rate_limit.FIXED_WINDOW_SCRIPT
    assert kwargs["json"][2:] == ["1", "test-key", "60000"]
    assert kwargs["headers"]["Authorization"] == "Bearer test-token"
    assert kwargs["timeout"] == 3.0


def test_upstash_error_response_is_rejected(monkeypatch):
    response = Mock()
    response.json.return_value = {"error": "Redis unavailable"}
    response.raise_for_status.return_value = None
    monkeypatch.setattr(rate_limit.httpx, "post", Mock(return_value=response))

    store = rate_limit.UpstashRateLimitStore(
        "https://example.upstash.io", "test-token"
    )

    with pytest.raises(RuntimeError):
        store.consume("test-key", 60_000)
