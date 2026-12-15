import uuid

import pytest
from fastapi.testclient import TestClient

from app.ai.client import AiError
from app.cache_control import NO_STORE, needs_no_store
from app.db import get_db
from app.main import app
from tests.test_interview_sessions import (  # noqa: F401  (fixtures are reused)
    USER_A,
    api,
    create,
    env,
)


def assert_no_store(response):
    # Exactly one header with exactly this value, whatever the status.
    assert response.headers.get_list("cache-control") == [NO_STORE], response.status_code


# ---------- success ----------

def test_successful_create_list_and_detail(env, api):
    created = create(api)
    assert created.status_code == 201
    assert_no_store(created)

    listed = api("GET", "/api/interview/sessions")
    assert listed.status_code == 200
    assert_no_store(listed)

    detail = api("GET", f"/api/interview/sessions/{created.json()['id']}")
    assert detail.status_code == 200
    assert_no_store(detail)


# ---------- errors raised before the endpoint runs ----------

@pytest.mark.parametrize("method,path", [
    ("POST", "/api/interview/sessions"),
    ("GET", "/api/interview/sessions"),
    ("GET", f"/api/interview/sessions/{uuid.uuid4()}"),
])
def test_401_unauthenticated(env, api, method, path):
    response = api(method, path, user=None, json={"role": "Analyst"} if method == "POST" else None)
    assert response.status_code == 401
    assert response.json()["error"]["code"] == "unauthorized"
    assert_no_store(response)


def test_422_validation_failure_on_create(env, api):
    response = api("POST", "/api/interview/sessions", USER_A, {"role": "a", "count": 99})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"
    assert_no_store(response)


def test_422_validation_failure_on_list(env, api):
    response = api("GET", "/api/interview/sessions?limit=0")
    assert response.status_code == 422
    assert_no_store(response)


@pytest.mark.parametrize("method,path,status", [
    ("GET", "/api/interview/sessions/not-a-uuid", 404),   # route does not match
    ("GET", "/api/interview/unknown", 404),
    ("DELETE", "/api/interview/sessions", 405),
    ("PUT", f"/api/interview/sessions/{uuid.uuid4()}", 405),
])
def test_unmatched_routes_and_methods(env, api, method, path, status):
    response = api(method, path)
    assert response.status_code == status
    assert_no_store(response)


# ---------- errors raised by the endpoint ----------

def test_404_missing_session(env, api):
    response = api("GET", f"/api/interview/sessions/{uuid.uuid4()}")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"
    assert_no_store(response)


def test_404_other_users_resume_on_create(env, api):
    response = create(api, resume_id=str(uuid.uuid4()))
    assert response.status_code == 404
    assert_no_store(response)


def test_409_stored_session_limit(env, api):
    for _ in range(20):
        env.db.seed_session(USER_A)
    response = create(api)
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "interview_limit_reached"
    assert_no_store(response)


def test_429_daily_quota_limit(env, api):
    for _ in range(5):
        assert create(api).status_code == 201
    response = create(api)
    assert response.status_code == 429
    assert response.json()["error"]["code"] == "daily_limit_reached"
    assert_no_store(response)


@pytest.mark.parametrize("code,status", [("ai_unavailable", 503), ("ai_bad_output", 502)])
def test_ai_failures(env, api, code, status):
    env.ai.error = AiError(code)
    response = create(api)
    assert response.status_code == status
    assert response.json()["error"]["code"] == code
    assert_no_store(response)


def test_503_database_failure_on_create(env, api):
    env.db.fail_table = "profiles"
    response = create(api)
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "database_error"
    assert_no_store(response)


def test_503_database_failure_on_list_and_detail(env, api):
    env.db.fail_table = "interview_sessions"
    for path in ("/api/interview/sessions", f"/api/interview/sessions/{uuid.uuid4()}"):
        response = api("GET", path)
        assert response.status_code == 503
        assert_no_store(response)


def test_503_usage_database_failure(env, api):
    env.db.fail_rpc = True
    response = create(api)
    assert response.status_code == 503
    assert_no_store(response)


def test_unexpected_500_is_covered_too(make_token):
    def explode():
        raise RuntimeError("secret internals")

    app.dependency_overrides[get_db] = explode
    try:
        client = TestClient(app, raise_server_exceptions=False)
        response = client.get(
            "/api/interview/sessions",
            headers={"Authorization": f"Bearer {make_token()}"},
        )
    finally:
        app.dependency_overrides.pop(get_db, None)
    assert response.status_code == 500
    assert response.json()["error"]["code"] == "internal_error"
    assert "secret" not in response.text
    assert_no_store(response)


# ---------- other routes keep their behaviour ----------

def test_unrelated_routes_are_not_touched(env, api):
    for path in ("/api/resume", "/api/me", "/health", "/api/resume/not-a-uuid"):
        response = api("GET", path, user=None)
        assert "cache-control" not in response.headers, path


def test_prefix_matching_is_exact():
    assert needs_no_store("/api/interview")
    assert needs_no_store("/api/interview/sessions")
    assert not needs_no_store("/api/interviews")
    assert not needs_no_store("/api/interview-extra/x")
    assert not needs_no_store("/api/resume")
    assert not needs_no_store("/")


def test_response_bodies_and_statuses_are_unchanged(env, api):
    body = api("GET", "/api/interview/sessions", user=None).json()
    assert body == {"error": {"code": "unauthorized", "message": "Not authenticated"}}
    assert api("GET", f"/api/interview/sessions/{uuid.uuid4()}").json() == {
        "error": {"code": "not_found", "message": "Interview session not found."}
    }
