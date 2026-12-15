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
    query.update.return_value = query
    query.eq.return_value = query
    query.execute.return_value = SimpleNamespace(data=[profile])

    db = SimpleNamespace(
        table=Mock(return_value=query),
        auth=SimpleNamespace(admin=SimpleNamespace(delete_user=Mock())),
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
    assert response.json() == {"full_name": "Asha", "course": "BCA"}
    query.select.assert_called_once_with("full_name,course")
    query.eq.assert_called_once_with("id", TEST_USER_ID)


def test_profile_update_changes_only_allowed_fields(make_token):
    profile = {"full_name": "Updated Name", "course": "BCA"}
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
    assert response.json() == profile
    query.update.assert_called_once_with({"full_name": "Updated Name"})
    assert query.eq.call_args_list == [
        call("id", TEST_USER_ID),
        call("id", TEST_USER_ID),
    ]


def test_profile_update_can_clear_a_field(make_token):
    profile = {"full_name": "Asha", "course": None}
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


@pytest.mark.parametrize("protected_field", ["id", "plan", "created_at"])
def test_profile_update_rejects_protected_fields(protected_field, make_token):
    db, _ = make_profile_db({"full_name": "Asha", "course": "BCA"})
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


def test_profile_update_rejects_overlong_values(make_token):
    db, _ = make_profile_db({"full_name": "Asha", "course": "BCA"})
    app.dependency_overrides[get_db] = lambda: db

    try:
        response = TestClient(app).patch(
            "/api/profile",
            json={"full_name": "A" * 101},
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
    query.update.assert_called_once_with({"full_name": "Updated"})
    assert query.eq.call_args_list == [
        call("id", TEST_USER_ID),
        call("id", TEST_USER_ID),
    ]


def test_profile_endpoints_require_authentication():
    client = TestClient(app)

    assert client.get("/api/profile").status_code == 401
    assert client.patch(
        "/api/profile",
        json={"full_name": "Asha"},
    ).status_code == 401
