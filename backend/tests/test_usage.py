import threading
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace

import pytest

from app import usage
from app.usage import (
    KIND_ANALYZE,
    KIND_EVALUATE,
    KIND_GENERATE,
    DailyLimitReached,
    UsageStoreError,
    daily_limit,
    limit_problem,
    release,
    reserve,
    reserved,
)

SQL_DIR = Path(__file__).resolve().parents[2] / "supabase"
RESET = (datetime.now(timezone.utc) + timedelta(hours=3)).isoformat()


class FakeDb:
    """Mirrors reserve_ai_usage / release_ai_usage. One lock stands in for the
    database advisory lock; the real lock is proved by the concurrency script."""

    def __init__(self):
        self.plans = {}
        self.rows = []  # (id, user_id, kind)
        self.next_id = 1
        self.lock = threading.Lock()
        self.calls = []
        self.fail = None
        self.profile_lookups = 0

    def table(self, name):
        assert name == "profiles"
        self.profile_lookups += 1
        return self

    def select(self, *_):
        return self

    def eq(self, _col, value):
        self._uid = value
        return self

    def limit(self, *_):
        return self

    def execute(self):
        plan = self.plans.get(self._uid)
        return SimpleNamespace(data=[{"plan": plan}] if plan else [])

    def rpc(self, name, params):
        self.calls.append((name, params))
        db = self

        class Call:
            def execute(_self):
                if db.fail:
                    raise RuntimeError(db.fail)
                if name == "reserve_ai_usage":
                    with db.lock:
                        used = sum(
                            1 for r in db.rows
                            if r[1] == params["p_user_id"] and r[2] == params["p_kind"]
                        )
                        if used >= params["p_limit"]:
                            return SimpleNamespace(data={
                                "reserved": False, "limit": params["p_limit"],
                                "used": used, "resets_at": RESET,
                            })
                        rid = db.next_id
                        db.next_id += 1
                        db.rows.append((rid, params["p_user_id"], params["p_kind"]))
                        return SimpleNamespace(data={
                            "reserved": True, "id": rid, "limit": params["p_limit"],
                            "used": used + 1, "resets_at": RESET,
                        })
                if name == "release_ai_usage":
                    with db.lock:
                        before = len(db.rows)
                        db.rows = [
                            r for r in db.rows
                            if not (r[0] == params["p_id"] and r[1] == params["p_user_id"])
                        ]
                        return SimpleNamespace(data=len(db.rows) < before)
                raise AssertionError(name)

        return Call()

    def count(self, user, kind):
        return sum(1 for r in self.rows if r[1] == user and r[2] == kind)


@pytest.fixture
def db():
    return FakeDb()


def test_limits_match_the_approved_plan():
    assert daily_limit("free", KIND_GENERATE) == 5
    assert daily_limit("free", KIND_EVALUATE) == 20
    assert daily_limit("premium", KIND_GENERATE) == 10
    assert daily_limit("premium", KIND_EVALUATE) == 40
    assert daily_limit("free", KIND_ANALYZE) == 5
    assert daily_limit("premium", KIND_ANALYZE) == 10


def test_unknown_plan_gets_free_limits():
    assert daily_limit("enterprise", KIND_GENERATE) == 5


def test_unknown_kind_is_rejected():
    with pytest.raises(ValueError):
        daily_limit("free", "unknown_kind")


def test_free_user_is_stopped_at_the_limit(db):
    for _ in range(5):
        reserve(db, "u1", KIND_GENERATE)
    with pytest.raises(DailyLimitReached) as caught:
        reserve(db, "u1", KIND_GENERATE)
    assert caught.value.limit == 5
    assert caught.value.resets_at is not None
    assert db.count("u1", KIND_GENERATE) == 5


def test_premium_user_gets_higher_limits(db):
    db.plans["u1"] = "premium"
    for _ in range(10):
        reserve(db, "u1", KIND_GENERATE)
    with pytest.raises(DailyLimitReached) as caught:
        reserve(db, "u1", KIND_GENERATE)
    assert caught.value.limit == 10


def test_kinds_are_counted_separately(db):
    for _ in range(5):
        reserve(db, "u1", KIND_GENERATE)
    assert reserve(db, "u1", KIND_EVALUATE).limit == 20
    assert reserve(db, "u1", KIND_ANALYZE).limit == 5


def test_users_are_isolated(db):
    for _ in range(5):
        reserve(db, "u1", KIND_GENERATE)
    assert reserve(db, "u2", KIND_GENERATE).used == 1


def test_plan_is_read_from_the_database_not_the_request(db):
    reserve(db, "u1", KIND_GENERATE)
    name, params = db.calls[0]
    assert name == "reserve_ai_usage"
    assert params == {"p_user_id": "u1", "p_kind": KIND_GENERATE, "p_limit": 5}


def test_reserve_reads_plan_from_database_when_not_supplied(db):
    db.plans["u1"] = "premium"
    assert reserve(db, "u1", KIND_GENERATE).limit == 10
    assert db.profile_lookups == 1


def test_reserve_reuses_supplied_plan_without_a_second_profile_lookup(db):
    assert reserve(db, "u1", KIND_GENERATE, plan="premium").limit == 10
    assert db.profile_lookups == 0
    assert db.calls == [(
        "reserve_ai_usage",
        {"p_user_id": "u1", "p_kind": KIND_GENERATE, "p_limit": 10},
    )]


def test_reserved_passes_supplied_plan_through_and_keeps_accounting(db):
    with reserved(db, "u1", KIND_EVALUATE, plan="premium") as reservation:
        assert reservation.limit == 40
    assert db.profile_lookups == 0
    assert db.count("u1", KIND_EVALUATE) == 1


def test_supplied_unknown_plan_still_uses_free_limit(db):
    assert reserve(db, "u1", KIND_GENERATE, plan="enterprise").limit == 5
    assert db.profile_lookups == 0


def test_reserved_with_supplied_plan_still_releases_on_error(db):
    with pytest.raises(RuntimeError, match="original"):
        with reserved(db, "u1", KIND_EVALUATE, plan="premium"):
            raise RuntimeError("original")
    assert db.profile_lookups == 0
    assert db.count("u1", KIND_EVALUATE) == 0


def test_reservation_is_released_when_the_ai_call_fails(db):
    with pytest.raises(RuntimeError):
        with reserved(db, "u1", KIND_GENERATE):
            raise RuntimeError("AI provider failed")
    assert db.count("u1", KIND_GENERATE) == 0


def test_reservation_is_kept_when_the_call_succeeds(db):
    with reserved(db, "u1", KIND_EVALUATE):
        pass
    assert db.count("u1", KIND_EVALUATE) == 1


def test_failed_calls_cannot_be_used_to_exceed_the_limit_in_parallel(db):
    # A reservation held by an in-flight call counts against the limit.
    held = [reserve(db, "u1", KIND_GENERATE) for _ in range(5)]
    with pytest.raises(DailyLimitReached):
        reserve(db, "u1", KIND_GENERATE)
    release(db, "u1", held[0])
    assert reserve(db, "u1", KIND_GENERATE).used == 5


def test_release_cannot_remove_another_users_reservation(db):
    other = reserve(db, "u2", KIND_GENERATE)
    release(db, "u1", other)
    assert db.count("u2", KIND_GENERATE) == 1


def test_release_failure_never_hides_the_original_error(db):
    with pytest.raises(RuntimeError, match="original"):
        with reserved(db, "u1", KIND_GENERATE):
            db.fail = "database down"
            raise RuntimeError("original")


def test_database_errors_are_hidden(db):
    db.fail = "secret internal details"
    with pytest.raises(UsageStoreError) as caught:
        reserve(db, "u1", KIND_GENERATE)
    assert "secret" not in str(caught.value)
    assert caught.value.__cause__ is None


def test_malformed_database_reply_is_an_error_not_a_free_pass(db):
    db.rpc = lambda name, params: SimpleNamespace(
        execute=lambda: SimpleNamespace(data={"reserved": True})
    )
    with pytest.raises(UsageStoreError):
        reserve(db, "u1", KIND_GENERATE)


def test_list_shaped_reply_is_accepted(db):
    real = db.rpc

    def as_list(name, params):
        call = real(name, params)
        return SimpleNamespace(
            execute=lambda: SimpleNamespace(data=[call.execute().data])
        )

    db.rpc = as_list
    assert reserve(db, "u1", KIND_GENERATE).used == 1


def test_limit_message_is_clear_and_leaks_nothing():
    problem = limit_problem(DailyLimitReached(KIND_EVALUATE, 20, None))
    assert problem.status_code == 429
    assert problem.code == "daily_limit_reached"
    assert "20" in problem.message and "midnight IST" in problem.message


def test_usage_problem_is_a_generic_503():
    problem = usage.usage_problem()
    assert (problem.status_code, problem.code) == (503, "database_error")


def test_parallel_requests_never_exceed_the_limit(db):
    results = []

    def attempt():
        try:
            reserve(db, "u1", KIND_GENERATE)
            results.append("ok")
        except DailyLimitReached:
            results.append("limit")

    threads = [threading.Thread(target=attempt) for _ in range(30)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert results.count("ok") == 5
    assert db.count("u1", KIND_GENERATE) == 5


# The SQL itself cannot run in pytest. These guard the properties that matter,
# and scripts/quota_concurrency_check.py proves the lock against a real database.
def _sql(name):
    return (SQL_DIR / name).read_text()


def test_quota_sql_locks_per_user_and_kind_before_counting():
    sql = _sql("ai_quota.sql")
    body = sql[sql.index("function public.reserve_ai_usage") :]
    assert body.index("pg_advisory_xact_lock") < body.index("count(*)")
    assert "p_user_id::text || ':' || p_kind" in sql
    assert "Asia/Kolkata" in sql


def test_quota_sql_functions_are_service_role_only():
    sql = _sql("ai_quota.sql")
    assert sql.count("security definer") == 2
    assert sql.count("set search_path = ''") == 2
    for fn in ("reserve_ai_usage(uuid, text, integer)", "release_ai_usage(uuid, bigint)"):
        assert f"revoke all on function public.{fn}\n  from public, anon, authenticated" in sql
        assert f"grant execute on function public.{fn} to service_role" in sql


def test_quota_sql_accepts_supported_kinds():
    sql = _sql("ai_quota.sql")
    assert "interview_generate', 'interview_evaluate', 'analyze', 'improve" in sql
    assert "and kind in ('interview_generate', 'interview_evaluate', 'analyze', 'improve')" in sql
    assert "'analyze', 'improve', 'interview'," in sql


def test_session_sql_gives_users_no_write_access():
    sql = _sql("interview_sessions.sql")
    assert "grant select, delete on public.interview_sessions to authenticated" in sql
    assert "on delete set null" in sql
    assert "not valid" in sql
