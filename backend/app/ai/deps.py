"""FastAPI dependency supplying the configured Gemini AI client."""

from functools import lru_cache

from app.ai.client import AiClient
from app.ai.gemini import GeminiAdapter
from app.config import get_settings


@lru_cache
def get_ai_client() -> AiClient:
    settings = get_settings()
    return AiClient(
        adapter=GeminiAdapter(),
        api_key=(settings.gemini_api_key.get_secret_value() if settings.gemini_api_key else ""),
        model=settings.gemini_model,
        timeout_s=settings.ai_timeout_s,
        max_concurrency=settings.ai_max_concurrency,
    )
