import httpx
import pytest

from app.ai import budget as module
from app.ai.budget import (
    BudgetExhausted,
    BudgetUnavailable,
    UpstashDailyTokenBudget,
    estimate_reserved_tokens,
)


def make_budget():
    return UpstashDailyTokenBudget(
        url="https://redis.example",
        token="test-token",
        prefix="careerpilot:staging:rate",
        daily_limit=100000,
    )


def mock_response(result):
    return httpx.Response(
        200,
        json={"result": result},
        request=httpx.Request("POST", "https://redis.example"),
    )


def test_reserve_uses_daily_key_and_atomic_script(monkeypatch):
    calls = []

    def fake_post(*args, **kwargs):
        calls.append((args, kwargs))
        return mock_response(500)

    monkeypatch.setattr(module.httpx, "post", fake_post)
    reservation = make_budget().reserve(500)

    assert reservation.tokens == 500
    assert ":ai:daily:" in reservation.key
    args = calls[0][1]["json"]
    assert args[0] == "EVAL"
    assert args[1] == module.RESERVE_SCRIPT
    assert args[3] == reservation.key
    assert args[4:6] == ["500", "100000"]


def test_reserve_raises_when_daily_budget_is_exhausted(monkeypatch):
    monkeypatch.setattr(
        module.httpx, "post", lambda *a, **kw: mock_response(0)
    )
    with pytest.raises(BudgetExhausted):
        make_budget().reserve(500)


def test_redis_failure_fails_closed(monkeypatch):
    def fail(*a, **kw):
        raise httpx.TimeoutException("timeout")

    monkeypatch.setattr(module.httpx, "post", fail)
    with pytest.raises(BudgetUnavailable):
        make_budget().reserve(500)


def test_invalid_redis_response_fails_closed(monkeypatch):
    response = httpx.Response(
        200,
        json={"unexpected": 1},
        request=httpx.Request("POST", "https://redis.example"),
    )
    monkeypatch.setattr(module.httpx, "post", lambda *a, **kw: response)
    with pytest.raises(BudgetUnavailable):
        make_budget().reserve(500)


def test_reconcile_uses_original_reservation(monkeypatch):
    calls = []

    def fake_post(*args, **kwargs):
        calls.append(kwargs)
        return mock_response(700)

    monkeypatch.setattr(module.httpx, "post", fake_post)
    budget = make_budget()
    reservation = module.Reservation("daily-key", 500)
    budget.reconcile(reservation, 700)

    args = calls[0]["json"]
    assert args[0] == "EVAL"
    assert args[1] == module.RECONCILE_SCRIPT
    assert args[3:6] == ["daily-key", "500", "700"]
    assert int(args[6]) > 0


def test_token_estimate_includes_output_and_safety_margin():
    estimate = estimate_reserved_tokens(
        {"contents": [{"parts": [{"text": "hello"}]}]},
        1000,
    )
    assert estimate >= 1200


def test_token_estimate_is_at_least_one():
    assert estimate_reserved_tokens({}, 0) >= 1
