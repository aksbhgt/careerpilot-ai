import jwt
import pytest

from app import auth


def bearer(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def assert_unauthorized(response, message: str):
    assert response.status_code == 401
    assert response.json() == {"error": {"code": "unauthorized", "message": message}}
    assert response.headers["www-authenticate"] == "Bearer"


def test_valid_token_returns_user(client, make_token, user):
    response = client.get("/api/me", headers=bearer(make_token()))
    assert response.status_code == 200
    assert response.json() == {"id": user["id"], "email": user["email"]}


def test_missing_token(client):
    assert_unauthorized(client.get("/api/me"), "Not authenticated")


def test_wrong_auth_scheme(client):
    response = client.get("/api/me", headers={"Authorization": "Basic abc123"})
    assert_unauthorized(response, "Not authenticated")


def test_malformed_token(client):
    response = client.get("/api/me", headers=bearer("not.a.jwt"))
    assert_unauthorized(response, "Invalid token")


def test_expired_token(client, make_token):
    import time

    now = int(time.time())
    token = make_token(iat=now - 7200, exp=now - 3600)
    response = client.get("/api/me", headers=bearer(token))
    assert_unauthorized(response, "Session expired. Please log in again.")


def test_wrong_audience(client, make_token):
    token = make_token(aud="wrong-audience")
    assert_unauthorized(client.get("/api/me", headers=bearer(token)), "Invalid token")


def test_wrong_issuer(client, make_token):
    token = make_token(iss="https://other-project.supabase.co/auth/v1")
    assert_unauthorized(client.get("/api/me", headers=bearer(token)), "Invalid token")


def test_invalid_signature(client, make_token, other_private_key):
    # Correctly shaped token, but signed by a key Supabase never published.
    token = make_token(key=other_private_key)
    assert_unauthorized(client.get("/api/me", headers=bearer(token)), "Invalid token")


def test_hs256_token_rejected(client, make_token):
    # Algorithm-confusion guard: only asymmetric algorithms are accepted.
    token = make_token(key="x" * 40, algorithm="HS256")
    assert_unauthorized(client.get("/api/me", headers=bearer(token)), "Invalid token")


@pytest.mark.parametrize("claim", ["exp", "sub", "aud", "iss"])
def test_missing_required_claim(client, make_token, claim):
    token = make_token(**{claim: None})
    assert_unauthorized(client.get("/api/me", headers=bearer(token)), "Invalid token")


def test_unknown_signing_key_is_401(client, make_token, monkeypatch):
    def no_matching_key(token):
        raise jwt.PyJWKClientError("Unable to find a signing key that matches")

    monkeypatch.setattr(auth, "get_signing_key", no_matching_key)
    response = client.get("/api/me", headers=bearer(make_token()))
    assert_unauthorized(response, "Invalid token")


def test_jwks_unreachable_is_503(client, make_token, monkeypatch):
    def jwks_down(token):
        raise jwt.PyJWKClientConnectionError("Supabase unreachable")

    monkeypatch.setattr(auth, "get_signing_key", jwks_down)
    response = client.get("/api/me", headers=bearer(make_token()))
    assert response.status_code == 503
    assert response.json() == {
        "error": {
            "code": "service_unavailable",
            "message": "Authentication service unavailable",
        }
    }

def test_invalid_token_does_not_consume_rate_limit(client, monkeypatch):
    from app import rate_limit
    from unittest.mock import Mock

    consume = Mock()
    monkeypatch.setattr(rate_limit, "enforce_user_rate_limit", consume)

    response = client.get("/api/me", headers=bearer("not.a.jwt"))

    assert response.status_code == 401
    consume.assert_not_called()


def test_verified_user_consumes_rate_limit(client, make_token, user, monkeypatch):
    from app import rate_limit
    from unittest.mock import Mock

    consume = Mock()
    monkeypatch.setattr(rate_limit, "enforce_user_rate_limit", consume)

    response = client.get("/api/me", headers=bearer(make_token()))

    assert response.status_code == 200
    consume.assert_called_once_with(user["id"])
