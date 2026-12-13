from types import SimpleNamespace
from unittest.mock import Mock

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

    token = make_token()
    response = client.delete(
        "/api/account",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 503
    assert "sensitive internal details" not in response.text
    assert response.json()["error"]["message"] == (
        "Account deletion is temporarily unavailable. Please try again."
    )
