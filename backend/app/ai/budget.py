"""Atomic shared daily token budget backed by Upstash Redis REST."""

from dataclasses import dataclass
from datetime import datetime, timezone
import math

import httpx


RESERVE_SCRIPT = """
local current = tonumber(redis.call('GET', KEYS[1]) or '0')
local amount = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
if current + amount > limit then
    return 0
end
local updated = redis.call('INCRBY', KEYS[1], amount)
if redis.call('TTL', KEYS[1]) < 0 then
    redis.call('EXPIRE', KEYS[1], tonumber(ARGV[3]))
end
return updated
"""

RECONCILE_SCRIPT = """
local current = tonumber(redis.call('GET', KEYS[1]) or '0')
local reserved = tonumber(ARGV[1])
local actual = tonumber(ARGV[2])
local updated = math.max(0, current - reserved + actual)
local ttl = redis.call('TTL', KEYS[1])
if ttl > 0 then
    redis.call('SET', KEYS[1], updated, 'EX', ttl)
else
    redis.call('SET', KEYS[1], updated, 'EX', tonumber(ARGV[3]))
end
return updated
"""


class BudgetExhausted(Exception):
    pass


class BudgetUnavailable(Exception):
    pass


@dataclass(frozen=True)
class Reservation:
    key: str
    tokens: int


class UpstashDailyTokenBudget:
    def __init__(self, url: str, token: str, prefix: str, daily_limit: int):
        self.url = url
        self.token = token
        self.prefix = prefix.rstrip(":")
        self.daily_limit = daily_limit

    @staticmethod
    def _day_and_ttl():
        now = datetime.now(timezone.utc)
        midnight = now.replace(hour=0, minute=0, second=0, microsecond=0)
        next_midnight = midnight.timestamp() + 86400
        ttl = max(60, math.ceil(next_midnight - now.timestamp()) + 3600)
        return now.strftime("%Y-%m-%d"), ttl

    def _eval(self, script: str, key: str, args: list[str]):
        try:
            response = httpx.post(
                self.url,
                json=["EVAL", script, "1", key, *args],
                headers={"Authorization": f"Bearer {self.token}"},
                timeout=3.0,
            )
            response.raise_for_status()
            payload = response.json()
            if payload.get("error") or "result" not in payload:
                raise RuntimeError("Invalid Redis response")
            return int(payload["result"])
        except Exception:
            raise BudgetUnavailable() from None

    def reserve(self, tokens: int) -> Reservation:
        day, ttl = self._day_and_ttl()
        key = f"{self.prefix}:ai:daily:{day}"
        result = self._eval(
            RESERVE_SCRIPT,
            key,
            [str(tokens), str(self.daily_limit), str(ttl)],
        )
        if result == 0:
            raise BudgetExhausted()
        return Reservation(key=key, tokens=tokens)

    def reconcile(self, reservation: Reservation, actual_tokens: int) -> None:
        _, ttl = self._day_and_ttl()
        self._eval(
            RECONCILE_SCRIPT,
            reservation.key,
            [str(reservation.tokens), str(actual_tokens), str(ttl)],
        )


def estimate_reserved_tokens(request_body: dict, max_output_tokens: int) -> int:
    """Conservative provider-neutral estimate; never inspect/log prompt contents."""
    import json

    encoded = len(
        json.dumps(request_body, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    )
    estimated_input = math.ceil(encoded / 3)
    return max(1, math.ceil((estimated_input + max_output_tokens) * 1.2))
