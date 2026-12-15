"""FastAPI dependency that supplies the deliberately unconfigured AI client.

No provider has been selected for production, so requests fail safely with
`ai_unavailable`. Tests override `get_ai_client` with a fake.
"""

from functools import lru_cache

from app.ai.client import AiClient, AiError
from app.config import get_settings


class _NoProvider:
    def build_request(self, **_kwargs):
        raise AiError("ai_unavailable", "no_provider")

    def extract_text(self, _data):
        raise AiError("ai_unavailable", "no_provider")


@lru_cache
def get_ai_client() -> AiClient:
    settings = get_settings()
    return AiClient(
        adapter=_NoProvider(),
        api_key="",  # empty key => "not configured" before any network call
        model="",
        timeout_s=settings.ai_timeout_s,
        max_concurrency=settings.ai_max_concurrency,
    )
