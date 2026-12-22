from types import SimpleNamespace
from unittest.mock import Mock, call

import pytest
from fastapi.testclient import TestClient

from app.auth import get_current_user
from app.db import get_db
from app.main import app
from tests.conftest import TEST_USER_ID


@pytest.fixture
def account_setup():
    delete_user = Mock()
    db = SimpleNamespace(
        auth=SimpleNamespace(
            admin=SimpleNamespace(delete_user=delete_user)
        )
    )

    app.dependency_overrides[get_db] = lambda: db

    yield TestClient(app), delete_user

    app.dependency_overrides.pop(get_db, None)
    app.dependency_overrides.pop(get_current_user, None)


def make_profile_db(profile):
    query = Mock()
    query.select.return_value = query
    query.eq.return_value = query
    query.execute.return_value = SimpleNamespace(data=[profile])

    def update_profile(values):
        profile.update(values)
        return query

    query.update.side_effect = update_profile
    auth_user = SimpleNamespace(
        id=TEST_USER_ID,
        user_metadata={
            "full_name": profile.get("full_name"),
            "avatar_url": "https://example.test/avatar.png",
            "preferred_theme": "dark",
        },
    )
    get_user_by_id = Mock(return_value=SimpleNamespace(user=auth_user))

    def update_user_by_id(user_id, attributes):
        assert user_id == TEST_USER_ID
        auth_user.user_metadata.update(attributes["user_metadata"])
        return SimpleNamespace(user=auth_user)

    update_auth_user = Mock(side_effect=update_user_by_id)
    db = SimpleNamespace(
        table=Mock(return_value=query),
        auth=SimpleNamespace(
            admin=SimpleNamespace(
                delete_user=Mock(),
                get_user_by_id=get_user_by_id,
                update_user_by_id=update_auth_user,
            )
        ),
    )
    return db, query


def test_account_deletion_requires_authentication():
    client = TestClient(app)
    response = client.delete("/api/account")

    assert response.status_code == 401


def test_account_deletion_uses_authenticated_user_id(account_setup, make_token):
    client, delete_user = account_setup
    token = make_token()

    response = client.delete(
        "/api/account",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 204
    assert response.content == b""
    assert response.headers["cache-control"] == "private, no-store"
    delete_user.assert_called_once_with(id=TEST_USER_ID)


def test_account_deletion_failure_returns_generic_error(account_setup, make_token):
    client, delete_user = account_setup
    delete_user.side_effect = RuntimeError("sensitive internal details")

    response = client.delete(
        "/api/account",
        headers={"Authorization": f"Bearer {make_token()}"},
    )

    assert response.status_code == 503
    assert "sensitive internal details" not in response.text
    assert response.json()["error"]["message"] == (
        "Account deletion is temporarily unavailable. Please try again."
    )


def test_profile_read_returns_only_authenticated_users_profile(make_token):
    profile = {
        "id": TEST_USER_ID,
        "full_name": "Asha",
        "course": "BCA",
        "interested_job_role": "Software Engineer",
        "plan": "premium",
    }
    db, query = make_profile_db(profile)
    app.dependency_overrides[get_db] = lambda: db

    try:
        response = TestClient(app).get(
            "/api/profile",
            headers={"Authorization": f"Bearer {make_token()}"},
        )
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 200
    assert response.json() == {
        "full_name": "Asha",
        "course": "BCA",
        "interested_job_role": "Software Engineer",
    }
    query.select.assert_called_once_with("full_name,course,interested_job_role")
    query.eq.assert_called_once_with("id", TEST_USER_ID)


def test_profile_update_changes_only_allowed_fields(make_token):
    profile = {
        "full_name": "Asha",
        "course": "BCA",
        "interested_job_role": "Software Engineer",
    }
    db, query = make_profile_db(profile)
    app.dependency_overrides[get_db] = lambda: db

    try:
        response = TestClient(app).patch(
            "/api/profile",
            json={"full_name": " Updated Name "},
            headers={"Authorization": f"Bearer {make_token()}"},
        )
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 200
    assert response.json() == {
        "full_name": "Updated Name",
        "course": "BCA",
        "interested_job_role": "Software Engineer",
    }
    query.update.assert_called_once_with({"full_name": "Updated Name"})
    assert query.eq.call_args_list == [
        call("id", TEST_USER_ID),
        call("id", TEST_USER_ID),
        call("id", TEST_USER_ID),
    ]
    db.auth.admin.get_user_by_id.assert_called_once_with(TEST_USER_ID)
    db.auth.admin.update_user_by_id.assert_called_once_with(
        TEST_USER_ID,
        {"user_metadata": {"full_name": "Updated Name"}},
    )
    assert db.auth.admin.update_user_by_id.call_args.args[1]["user_metadata"] == {
        "full_name": "Updated Name"
    }
    auth_user = db.auth.admin.get_user_by_id.return_value.user
    assert auth_user.user_metadata == {
        "full_name": "Updated Name",
        "avatar_url": "https://example.test/avatar.png",
        "preferred_theme": "dark",
    }


def test_profile_name_sync_failure_rolls_back_both_records(make_token):
    profile = {
        "full_name": "Asha",
        "course": "BCA",
        "interested_job_role": "Software Engineer",
    }
    db, query = make_profile_db(profile)
    auth_user = db.auth.admin.get_user_by_id.return_value.user
    update_auth_user = db.auth.admin.update_user_by_id
    update_calls = 0

    def fail_after_auth_write(user_id, attributes):
        nonlocal update_calls
        update_calls += 1
        auth_user.user_metadata.update(attributes["user_metadata"])
        if update_calls == 1:
            raise RuntimeError("response lost after Auth update")
        return SimpleNamespace(user=auth_user)

    update_auth_user.side_effect = fail_after_auth_write
    app.dependency_overrides[get_db] = lambda: db

    try:
        response = TestClient(app).patch(
            "/api/profile",
            json={"full_name": "Updated Name"},
            headers={"Authorization": f"Bearer {make_token()}"},
        )
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 503
    assert response.json()["error"]["message"] == (
        "Profile synchronization failed. Your previous values were restored. Please try again."
    )
    assert profile["full_name"] == "Asha"
    assert auth_user.user_metadata == {
        "full_name": "Asha",
        "avatar_url": "https://example.test/avatar.png",
        "preferred_theme": "dark",
    }
    assert query.update.call_args_list == [
        call({"full_name": "Updated Name"}),
        call({"full_name": "Asha"}),
    ]


def test_profile_name_sync_failure_is_explicit_when_rollback_fails(make_token):
    profile = {
        "full_name": "Asha",
        "course": "BCA",
        "interested_job_role": "Software Engineer",
    }
    db, _ = make_profile_db(profile)
    db.auth.admin.update_user_by_id.side_effect = RuntimeError("private Auth failure")
    app.dependency_overrides[get_db] = lambda: db

    try:
        response = TestClient(app).patch(
            "/api/profile",
            json={"full_name": "Updated Name"},
            headers={"Authorization": f"Bearer {make_token()}"},
        )
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 503
    assert response.json()["error"]["message"] == (
        "Profile synchronization could not be confirmed. Please try again."
    )
    assert "private Auth failure" not in response.text


def test_profile_update_can_clear_a_field(make_token):
    profile = {
        "full_name": "Asha",
        "course": None,
        "interested_job_role": None,
    }
    db, query = make_profile_db(profile)
    app.dependency_overrides[get_db] = lambda: db

    try:
        response = TestClient(app).patch(
            "/api/profile",
            json={"course": "   "},
            headers={"Authorization": f"Bearer {make_token()}"},
        )
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 200
    query.update.assert_called_once_with({"course": None})
    db.auth.admin.update_user_by_id.assert_not_called()


def test_profile_update_saves_interested_job_role(make_token):
    profile = {
        "full_name": "Asha",
        "course": "BCA",
        "interested_job_role": "Data Analyst",
    }
    db, query = make_profile_db(profile)
    app.dependency_overrides[get_db] = lambda: db

    try:
        response = TestClient(app).patch(
            "/api/profile",
            json={"interested_job_role": " Data Analyst "},
            headers={"Authorization": f"Bearer {make_token()}"},
        )
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 200
    assert response.json() == profile
    query.update.assert_called_once_with({"interested_job_role": "Data Analyst"})
    db.auth.admin.update_user_by_id.assert_not_called()


def test_profile_update_can_clear_interested_job_role(make_token):
    db, query = make_profile_db(
        {"full_name": "Asha", "course": "BCA", "interested_job_role": None}
    )
    app.dependency_overrides[get_db] = lambda: db

    try:
        response = TestClient(app).patch(
            "/api/profile",
            json={"interested_job_role": "   "},
            headers={"Authorization": f"Bearer {make_token()}"},
        )
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 200
    query.update.assert_called_once_with({"interested_job_role": None})


@pytest.mark.parametrize(
    "protected_field",
    ["id", "user_id", "user_metadata", "plan", "created_at"],
)
def test_profile_update_rejects_protected_fields(protected_field, make_token):
    db, _ = make_profile_db(
        {"full_name": "Asha", "course": "BCA", "interested_job_role": None}
    )
    app.dependency_overrides[get_db] = lambda: db

    try:
        response = TestClient(app).patch(
            "/api/profile",
            json={protected_field: "unexpected"},
            headers={"Authorization": f"Bearer {make_token()}"},
        )
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 422
    db.table.assert_not_called()


def test_profile_update_rejects_empty_payload(make_token):
    db, _ = make_profile_db({"full_name": "Asha", "course": "BCA"})
    app.dependency_overrides[get_db] = lambda: db

    try:
        response = TestClient(app).patch(
            "/api/profile",
            json={},
            headers={"Authorization": f"Bearer {make_token()}"},
        )
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 422
    db.table.assert_not_called()


@pytest.mark.parametrize(
    ("method", "body"),
    [
        ("get", None),
        ("patch", {"full_name": "Updated"}),
    ],
)
def test_profile_database_errors_are_generic(method, body, make_token):
    db, query = make_profile_db({"full_name": "Asha", "course": "BCA"})
    query.execute.side_effect = RuntimeError("sensitive database details")
    app.dependency_overrides[get_db] = lambda: db

    try:
        client = TestClient(app)
        request = getattr(client, method)
        options = {"headers": {"Authorization": f"Bearer {make_token()}"}}
        response = request("/api/profile", json=body, **options) if body else request(
            "/api/profile", **options
        )
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 503
    assert "sensitive database details" not in response.text


@pytest.mark.parametrize(
    "field",
    ["full_name", "interested_job_role"],
)
def test_profile_update_rejects_overlong_values(field, make_token):
    db, _ = make_profile_db({"full_name": "Asha", "course": "BCA"})
    app.dependency_overrides[get_db] = lambda: db

    try:
        response = TestClient(app).patch(
            "/api/profile",
            json={field: "A" * 101},
            headers={"Authorization": f"Bearer {make_token()}"},
        )
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 422
    db.table.assert_not_called()


def test_profile_read_returns_not_found_when_profile_is_missing(make_token):
    db, query = make_profile_db({})
    query.execute.return_value = SimpleNamespace(data=[])
    app.dependency_overrides[get_db] = lambda: db

    try:
        response = TestClient(app).get(
            "/api/profile",
            headers={"Authorization": f"Bearer {make_token()}"},
        )
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 404
    assert response.json()["error"]["message"] == "Profile not found."


def test_profile_update_returns_not_found_when_profile_is_missing(make_token):
    db, query = make_profile_db({})
    query.execute.side_effect = [
        SimpleNamespace(data=[]),
        SimpleNamespace(data=[]),
    ]
    app.dependency_overrides[get_db] = lambda: db

    try:
        response = TestClient(app).patch(
            "/api/profile",
            json={"full_name": "Updated"},
            headers={"Authorization": f"Bearer {make_token()}"},
        )
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 404
    assert response.json()["error"]["message"] == "Profile not found."
    query.update.assert_not_called()
    db.auth.admin.update_user_by_id.assert_not_called()
    assert query.eq.call_args_list == [call("id", TEST_USER_ID)]


def test_profile_endpoints_require_authentication():
    client = TestClient(app)

    assert client.get("/api/profile").status_code == 401
    assert client.patch(
        "/api/profile",
        json={"full_name": "Asha"},
    ).status_code == 401
def _welcome_email_setup(monkeypatch, *, outcome="claimed", verified=True, resend_fails=False):
    from app.routers import account as account_router

    auth_user = SimpleNamespace(
        id=TEST_USER_ID,
        email="new-address@example.com",
        email_confirmed_at="2026-12-21T10:00:00Z" if verified else None,
        user_metadata={"full_name": "Test User"},
    )

    event = {
        "outcome": outcome,
        "event_id": "event-123",
        "idempotency_key": "stable-test-key",
    }

    db = SimpleNamespace(
        auth=SimpleNamespace(
            admin=SimpleNamespace(
                get_user_by_id=Mock(return_value=SimpleNamespace(user=auth_user))
            )
        ),
        rpc=Mock(return_value=SimpleNamespace(
            execute=Mock(return_value=SimpleNamespace(data=[event]))
        )),
        table=Mock(),
    )

    update_query = Mock()
    update_query.eq.return_value = update_query
    update_query.execute.return_value = SimpleNamespace(data=[])
    db.table.return_value.update.return_value = update_query

    monkeypatch.setattr(
        account_router,
        "get_settings",
        lambda: SimpleNamespace(
            resend_api_key=SimpleNamespace(
                get_secret_value=lambda: "re_test_fake"
            ),
            frontend_origin="https://preview.example.test",
        ),
    )

    calls = []

    class FakeResponse:
        def raise_for_status(self):
            if resend_fails:
                raise RuntimeError("Simulated Resend failure")

        def json(self):
            return {"id": "resend-test-123"}

    class FakeAsyncClient:
        def __init__(self, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, **kwargs):
            calls.append({"url": url, **kwargs})
            return FakeResponse()

    monkeypatch.setattr(account_router.httpx, "AsyncClient", FakeAsyncClient)

    app.dependency_overrides[get_db] = lambda: db
    client = TestClient(app)

    return client, db, calls, update_query


def test_welcome_email_requires_authentication():
    response = TestClient(app).post("/api/account/email-change-welcome")
    assert response.status_code == 401


def test_welcome_email_requires_verified_address(monkeypatch, make_token):
    client, db, calls, _ = _welcome_email_setup(
        monkeypatch, verified=False
    )

    try:
        response = client.post(
            "/api/account/email-change-welcome",
            headers={"Authorization": f"Bearer {make_token()}"},
        )
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 409
    db.rpc.assert_not_called()
    assert calls == []


def test_welcome_email_already_sent_does_not_resend(monkeypatch, make_token):
    client, db, calls, _ = _welcome_email_setup(
        monkeypatch, outcome="already_sent"
    )

    try:
        response = client.post(
            "/api/account/email-change-welcome",
            headers={"Authorization": f"Bearer {make_token()}"},
        )
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 200
    assert response.json() == {"status": "already_sent"}
    assert calls == []
    db.table.assert_not_called()


def test_welcome_email_success_uses_verified_auth_email(monkeypatch, make_token):
    client, db, calls, update_query = _welcome_email_setup(monkeypatch)

    try:
        response = client.post(
            "/api/account/email-change-welcome",
            json={"recipient": "attacker@example.com"},
            headers={"Authorization": f"Bearer {make_token()}"},
        )
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 200
    assert response.json() == {"status": "sent"}

    assert calls[0]["json"]["to"] == ["new-address@example.com"]
    assert calls[0]["json"]["from"] == "CareerPilot AI <auth@careerpilot-ai.tech>"
    assert calls[0]["headers"]["Idempotency-Key"] == "stable-test-key"
    assert "https://preview.example.test/email-logo.png" in calls[0]["json"]["html"]

    db.rpc.assert_called_once()
    db.table.return_value.update.assert_called_once()
    assert db.table.return_value.update.call_args.args[0]["status"] == "sent"


def test_welcome_email_resend_failure_marks_event_failed(monkeypatch, make_token):
    client, db, calls, update_query = _welcome_email_setup(
        monkeypatch, resend_fails=True
    )

    try:
        response = client.post(
            "/api/account/email-change-welcome",
            headers={"Authorization": f"Bearer {make_token()}"},
        )
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 503
    assert len(calls) == 1
    assert db.table.return_value.update.call_args.args[0]["status"] == "failed"

def test_welcome_email_db_failure_does_not_mark_accepted_email_failed(
    monkeypatch, make_token
):
    client, db, calls, _ = _welcome_email_setup(monkeypatch)

    db.table.return_value.update.return_value.execute.side_effect = RuntimeError(
        "Database unavailable"
    )

    try:
        response = client.post(
            "/api/account/email-change-welcome",
            headers={"Authorization": f"Bearer {make_token()}"},
        )
    finally:
        app.dependency_overrides.pop(get_db, None)

    assert response.status_code == 503
    assert len(calls) == 1

    update = db.table.return_value.update
    update.assert_called_once()
    assert update.call_args.args[0]["status"] == "sent"