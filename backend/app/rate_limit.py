import hashlib
import math
from typing import Protocol

import httpx
from fastapi import HTTPException

from app.config import get_settings

WINDOW_SECONDS = 60

# INCR and PEXPIRE execute atomically inside Redis.
FIXED_WINDOW_SCRIPT = """
local current = redis.call('INCR', KEYS[1])
if current == 1 then
    redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local ttl = redis.call('PTTL', KEYS[1])
return {current, ttl}
"""


class RateLimitStore(Protocol):
    def consume(self, key: str, window_ms: int) -> tuple[int, int]:
        """Return the request count and remaining window in milliseconds."""


class UpstashRateLimitStore:
    def __init__(self, url: str, token: str):
        self.url = url
        self.token = token

    def consume(self, key: str, window_ms: int) -> tuple[int, int]:
        response = httpx.post(
            self.url,
            json=[
                "EVAL",
                FIXED_WINDOW_SCRIPT,
                "1",
                key,
                str(window_ms),
            ],
            headers={"Authorization": f"Bearer {self.token}"},
            timeout=3.0,
        )
        response.raise_for_status()

        payload = response.json()
        if payload.get("error") or not isinstance(payload.get("result"), list):
            raise RuntimeError("Invalid response from rate-limit store")

        count, ttl_ms = payload["result"]
        return int(count), max(0, int(ttl_ms))


def enforce_user_rate_limit(user_id: str) -> None:
    settings = get_settings()

    if not settings.rate_limit_enabled:
        return

    try:
        token = settings.upstash_redis_rest_token
        key_prefix = settings.rate_limit_key_prefix
        if not settings.upstash_redis_rest_url or token is None or not key_prefix:
            raise RuntimeError("Rate-limit store configuration is missing")

        # Hash the verified user ID; never send raw IDs as Redis keys.
        user_hash = hashlib.sha256(user_id.encode("utf-8")).hexdigest()
        key = f"{key_prefix}:user:{user_hash}"

        store = UpstashRateLimitStore(
            settings.upstash_redis_rest_url,
            token.get_secret_value(),
        )
        count, ttl_ms = store.consume(key, WINDOW_SECONDS * 1000)

        if count > settings.rate_limit_requests_per_minute:
            retry_after = max(1, math.ceil(ttl_ms / 1000))
            raise HTTPException(
                status_code=429,
                detail="Too many requests. Please try again shortly.",
                headers={"Retry-After": str(retry_after)},
            )

    except HTTPException:
        raise
    except Exception:
        # Do not silently bypass an enabled production rate limiter.
        raise HTTPException(
            status_code=503,
            detail="Request protection is temporarily unavailable.",
        ) from None
