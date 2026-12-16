from functools import lru_cache
from pathlib import Path
from typing import Literal
from urllib.parse import urlparse

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Always load backend/.env, no matter which directory the app is started from.
ENV_FILE = Path(__file__).resolve().parents[1] / ".env"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ENV_FILE, extra="ignore")

    app_env: Literal["development", "production", "test"] = "development"

    # Supabase (required: the app refuses to start without them)
    supabase_url: str
    supabase_secret_key: str

    # AI provider-neutral request controls
    ai_timeout_s: float = Field(default=25.0, ge=5, le=60)
    ai_max_concurrency: int = Field(default=2, ge=1, le=8)

    # CORS and uploads
    frontend_origin: str = "http://localhost:5173"
    max_upload_mb: int = Field(default=2, ge=1, le=10)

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
        # CORS compares origins exactly, so a trailing slash would break it.
        v = v.strip().rstrip("/")
        return v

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