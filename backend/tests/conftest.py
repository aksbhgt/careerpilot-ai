import os
import time

# These MUST be set before any `app` module is imported: app/main.py builds the
# app (and reads settings) at import time. Environment variables take priority
# over backend/.env, so real keys are never used in tests.
os.environ.update(
    {
        "APP_ENV": "test",
        "SUPABASE_URL": "https://test-project.supabase.co",
        "SUPABASE_SECRET_KEY": "sb_secret_fake_for_tests",
        "FRONTEND_ORIGIN": "http://localhost:5173",
        "MAX_UPLOAD_MB": "2",
        "GEMINI_API_KEY": "",
        "GEMINI_MODEL": "gemini-3.8-flash",
    }
)

import jwt  # noqa: E402
import pytest  # noqa: E402
from cryptography.hazmat.primitives.asymmetric import ec  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import auth  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.main import app  # noqa: E402

TEST_USER_ID = "6f1d2c5e-8a3b-4c7d-9e10-2b4f6a8c0d12"
TEST_USER_EMAIL = "student@example.com"
TEST_KID = "test-key-1"


@pytest.fixture(scope="session")
def private_key():
    """Key pair standing in for Supabase's signing key (ES256 = P-256)."""
    return ec.generate_private_key(ec.SECP256R1())


@pytest.fixture(scope="session")
def other_private_key():
    """A different key pair, used to forge tokens with a bad signature."""
    return ec.generate_private_key(ec.SECP256R1())


@pytest.fixture(autouse=True)
def offline_signing_key(monkeypatch, private_key):
    """Every test verifies against the local public key, never the real JWKS URL."""
    public_key = private_key.public_key()
    monkeypatch.setattr(auth, "get_signing_key", lambda token: public_key)


@pytest.fixture
def client():
    return TestClient(app)


@pytest.fixture
def user():
    return {"id": TEST_USER_ID, "email": TEST_USER_EMAIL}


@pytest.fixture
def make_token(private_key):
    """Builds a signed JWT. Override any claim by keyword; pass None to remove it."""

    def _make(*, key=None, algorithm="ES256", **overrides):
        now = int(time.time())
        claims = {
            "sub": TEST_USER_ID,
            "email": TEST_USER_EMAIL,
            "aud": "authenticated",
            "iss": get_settings().supabase_issuer,
            "iat": now,
            "exp": now + 3600,
        }
        claims.update(overrides)
        claims = {k: v for k, v in claims.items() if v is not None}
        return jwt.encode(
            claims,
            key if key is not None else private_key,
            algorithm=algorithm,
            headers={"kid": TEST_KID},
        )

    return _make
