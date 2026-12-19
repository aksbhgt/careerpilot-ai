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
