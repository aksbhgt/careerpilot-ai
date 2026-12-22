import pytest
from pydantic import ValidationError

from app.config import Settings


def make_settings(**overrides):
    values = {
        "app_env": "test",
        "supabase_url": "https://test-project.supabase.co",
        "supabase_secret_key": "sb_secret_fake_for_tests",
        "frontend_origin": "http://localhost:5173",
    }
    values.update(overrides)
    return Settings(_env_file=None, **values)


def test_supabase_url_requires_https():
    with pytest.raises(ValidationError):
        make_settings(supabase_url="http://test-project.supabase.co")


def test_supabase_url_accepts_https():
    settings = make_settings()
    assert settings.supabase_url == "https://test-project.supabase.co"


def test_production_environment_is_recognized():
    settings = make_settings(app_env="production")
    assert settings.is_production is True


@pytest.mark.parametrize("prefix", [None, "", "   "])
def test_enabled_rate_limit_requires_non_empty_key_prefix(prefix):
    with pytest.raises(ValidationError, match="RATE_LIMIT_KEY_PREFIX"):
        make_settings(
            rate_limit_enabled=True,
            rate_limit_key_prefix=prefix,
            upstash_redis_rest_url="https://example.upstash.io",
            upstash_redis_rest_token="test-token",
        )


def test_disabled_rate_limit_does_not_require_key_prefix():
    settings = make_settings()

    assert settings.rate_limit_enabled is False
    assert settings.rate_limit_key_prefix is None


def test_frontend_origin_trailing_slash_is_removed():
    settings = make_settings(frontend_origin="https://example.com/")
    assert settings.frontend_origin == "https://example.com"
    assert settings.allowed_frontend_origins == ["https://example.com"]


@pytest.mark.parametrize(
    ("origin", "expected"),
    [
        ("HTTPS://EXAMPLE.COM/", "https://example.com"),
        ("https://example.com:443", "https://example.com"),
        ("http://example.com:80", "http://example.com"),
        ("https://EXAMPLE.COM:8443", "https://example.com:8443"),
        ("http://[::1]", "http://[::1]"),
        ("http://[::1]:5173/", "http://[::1]:5173"),
        ("https://[2001:DB8::1]:9443", "https://[2001:db8::1]:9443"),
    ],
)
def test_frontend_origins_are_canonicalized(origin, expected):
    settings = make_settings(frontend_origins=origin)

    assert settings.allowed_frontend_origins == [expected]


def test_legacy_frontend_origin_environment_variable_is_supported(monkeypatch):
    monkeypatch.delenv("FRONTEND_ORIGINS", raising=False)
    monkeypatch.setenv("FRONTEND_ORIGIN", "https://legacy.example/")

    settings = Settings(
        _env_file=None,
        app_env="test",
        supabase_url="https://test-project.supabase.co",
        supabase_secret_key="sb_secret_fake_for_tests",
    )

    assert settings.allowed_frontend_origins == ["https://legacy.example"]


def test_frontend_origins_environment_variable_takes_precedence(monkeypatch):
    monkeypatch.setenv(
        "FRONTEND_ORIGINS",
        " https://one.example/ , http://localhost:5173/ ",
    )
    monkeypatch.setenv("FRONTEND_ORIGIN", "https://legacy.example")

    settings = Settings(
        _env_file=None,
        app_env="test",
        supabase_url="https://test-project.supabase.co",
        supabase_secret_key="sb_secret_fake_for_tests",
    )

    assert settings.allowed_frontend_origins == [
        "https://one.example",
        "http://localhost:5173",
    ]


@pytest.mark.parametrize(
    "origins",
    [
        "",
        " ",
        ",",
        "https://one.example,",
        ",https://one.example",
        "https://one.example,,https://two.example",
        "not-an-origin",
        "ftp://one.example",
        "https://one.example/path",
        "https://user:pass@one.example",
        "https://one.example?",
        "https://one.example:invalid",
        "https://one.example:99999",
        "https://[not-ipv6]",
    ],
)
def test_frontend_origins_reject_empty_or_malformed_entries(origins):
    with pytest.raises(ValidationError):
        make_settings(frontend_origins=origins)


@pytest.mark.parametrize(
    ("field", "origin"),
    [
        ("frontend_origin", "*"),
        ("frontend_origins", "https://*.example.com"),
    ],
)
def test_frontend_origins_reject_wildcards(field, origin):
    with pytest.raises(ValidationError):
        make_settings(**{field: origin})

def test_resend_api_key_is_optional():
    settings = make_settings()
    assert settings.resend_api_key is None


def test_resend_api_key_is_loaded_as_secret():
    settings = make_settings(resend_api_key="test-resend-key")
    assert settings.resend_api_key.get_secret_value() == "test-resend-key"
    assert "test-resend-key" not in str(settings.resend_api_key)