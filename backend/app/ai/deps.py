"""FastAPI dependency supplying the configured Gemini AI client."""

from functools import lru_cache

from app.ai.client import AiClient
from app.ai.budget import UpstashDailyTokenBudget
from app.ai.gemini import GeminiAdapter
from app.config import get_settings


@lru_cache
def get_ai_client() -> AiClient:
    settings = get_settings()
    token_budget = None
    if settings.ai_daily_token_budget > 0:
        token_budget = UpstashDailyTokenBudget(
            url=str(settings.upstash_redis_rest_url),
            token=settings.upstash_redis_rest_token.get_secret_value(),
            prefix=settings.rate_limit_key_prefix,
            daily_limit=settings.ai_daily_token_budget,
        )
    return AiClient(
        adapter=GeminiAdapter(),
        api_key=(settings.gemini_api_key.get_secret_value() if settings.gemini_api_key else ""),
        model=settings.gemini_model,
        timeout_s=settings.ai_timeout_s,
        max_concurrency=settings.ai_max_concurrency,
        token_budget=token_budget,
    )
