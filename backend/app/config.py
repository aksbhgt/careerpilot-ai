from functools import lru_cache
from pathlib import Path
from typing import Literal
from urllib.parse import urlparse

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Always load backend/.env, no matter which directory the app is started from.
ENV_FILE = Path(__file__).resolve().parents[1] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ENV_FILE, extra="ignore")

    app_env: Literal["development", "production", "test"] = "development"

    # Supabase (required: the app refuses to start without them)
    supabase_url: str
    supabase_secret_key: str

    # Transactional email (Resend)
    resend_api_key: SecretStr | None = None

    # Gemini provider configuration
    gemini_api_key: SecretStr | None = None
    gemini_model: str = "gemini-3.1-flash-lite"

    # AI provider-neutral request controls
    ai_timeout_s: float = Field(default=25.0, ge=5, le=60)
    ai_max_concurrency: int = Field(default=2, ge=1, le=8)
    ai_daily_token_budget: int = Field(default=0, ge=0, le=100000000)

    # Shared API rate limiting (Upstash Redis REST)
    rate_limit_enabled: bool = False
    rate_limit_requests_per_minute: int = Field(default=60, ge=1, le=1000)
    rate_limit_key_prefix: str | None = None
    upstash_redis_rest_url: str | None = None
    upstash_redis_rest_token: SecretStr | None = None

    # CORS and uploads
    frontend_origin: str = "http://localhost:5173"
    frontend_origins: str | None = None
    max_upload_mb: int = Field(default=2, ge=1, le=10)

    @model_validator(mode="after")
    def _validate_rate_limit_config(self):
        if self.rate_limit_key_prefix is not None:
            self.rate_limit_key_prefix = self.rate_limit_key_prefix.strip()

        has_url = bool(self.upstash_redis_rest_url)
        has_token = self.upstash_redis_rest_token is not None

        if has_url != has_token:
            raise ValueError(
                "UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN "
                "must be configured together"
            )

        if self.rate_limit_enabled and not (has_url and has_token):
            raise ValueError(
                "Rate limiting is enabled but Upstash credentials are missing"
            )

        if self.ai_daily_token_budget > 0 and not (has_url and has_token):
            raise ValueError("AI daily token budget requires Upstash credentials")

        if self.ai_daily_token_budget > 0 and not self.rate_limit_key_prefix:
            raise ValueError("AI daily token budget requires RATE_LIMIT_KEY_PREFIX")

        if self.rate_limit_enabled and not self.rate_limit_key_prefix:
            raise ValueError(
                "Rate limiting is enabled but RATE_LIMIT_KEY_PREFIX is missing"
            )

        if has_url:
            url = self.upstash_redis_rest_url.strip().rstrip("/")
            parsed = urlparse(url)
            if parsed.scheme != "https" or not parsed.hostname:
                raise ValueError(
                    "UPSTASH_REDIS_REST_URL must be a valid HTTPS URL"
                )
            self.upstash_redis_rest_url = url

        return self

    @field_validator("supabase_url")
    @classmethod
    def _clean_supabase_url(cls, v: str) -> str:
        v = v.strip().rstrip("/")
        parsed = urlparse(v)
        if parsed.scheme != "https" or not parsed.hostname:
            raise ValueError("SUPABASE_URL must be a valid HTTPS URL")
        return v

    @field_validator("supabase_secret_key")
    @classmethod
    def _check_secret_key(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("SUPABASE_SECRET_KEY is empty")
        if v.startswith("sb_publishable_"):
            raise ValueError(
                "SUPABASE_SECRET_KEY holds a publishable key; use the sb_secret_ key"
            )
        return v

    @field_validator("frontend_origin")
    @classmethod
    def _clean_origin(cls, v: str) -> str:
        return cls._normalize_frontend_origin(v)

    @field_validator("frontend_origins")
    @classmethod
    def _clean_origins(cls, v: str | None) -> str | None:
        if v is None:
            return None

        origins = v.split(",")
        if any(not origin.strip() for origin in origins):
            raise ValueError("FRONTEND_ORIGINS entries must not be empty")

        normalized = [cls._normalize_frontend_origin(origin) for origin in origins]
        return ",".join(dict.fromkeys(normalized))

    @classmethod
    def _normalize_frontend_origin(cls, origin: str) -> str:
        origin = origin.strip()
        if not origin or "*" in origin:
            raise ValueError(
                "Frontend origins must be non-empty and cannot contain wildcards"
            )
        if any(character.isspace() for character in origin):
            raise ValueError("Frontend origins must not contain internal whitespace")

        try:
            parsed = urlparse(origin)
            hostname = parsed.hostname
            port = parsed.port
        except ValueError as error:
            raise ValueError("Frontend origin must be a valid HTTP(S) origin") from error

        if (
            parsed.scheme not in {"http", "https"}
            or not parsed.netloc
            or not hostname
            or parsed.username is not None
            or parsed.password is not None
            or parsed.path not in {"", "/"}
            or parsed.query
            or parsed.fragment
            or "?" in origin
            or "#" in origin
            or parsed.netloc.endswith(":")
        ):
            raise ValueError("Frontend origin must be a valid HTTP(S) origin")

        scheme = parsed.scheme.lower()
        hostname = hostname.lower()
        host = f"[{hostname}]" if ":" in hostname else hostname
        default_port = 80 if scheme == "http" else 443
        if port is not None and port != default_port:
            host = f"{host}:{port}"

        return f"{scheme}://{host}"

    @property
    def allowed_frontend_origins(self) -> list[str]:
        if self.frontend_origins is not None:
            return self.frontend_origins.split(",")
        return [self.frontend_origin]

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"

    @property
    def supabase_issuer(self) -> str:
        return f"{self.supabase_url}/auth/v1"

    @property
    def supabase_jwks_url(self) -> str:
        return f"{self.supabase_issuer}/.well-known/jwks.json"

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    return Settings()