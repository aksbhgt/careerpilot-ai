"""Daily AI usage limits, reserved atomically in the database.

Flow for any AI call:
    with reserved(db, user.id, KIND_GENERATE):
        result = call_gemini(...)

The reservation happens BEFORE the call, inside one SQL function that holds a
per-user lock, so parallel requests cannot exceed the limit. If the call
raises, the reservation is given back.
"""

import logging
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime

from app.errors import AppError
from app.resume_store import get_resume_plan

log = logging.getLogger(__name__)

KIND_GENERATE = "interview_generate"
KIND_EVALUATE = "interview_evaluate"

DAILY_LIMITS = {
    "free": {KIND_GENERATE: 5, KIND_EVALUATE: 20},
    "premium": {KIND_GENERATE: 10, KIND_EVALUATE: 40},
}

_NOUN = {KIND_GENERATE: "question sets", KIND_EVALUATE: "answer reviews"}


class UsageStoreError(Exception):
    """Database failure. Carries no database details."""


class DailyLimitReached(Exception):
    def __init__(self, kind: str, limit: int, resets_at: datetime | None):
        self.kind = kind
        self.limit = limit
        self.resets_at = resets_at
        super().__init__("Daily AI limit reached.")


@dataclass(frozen=True)
class Reservation:
    id: int
    kind: str
    limit: int
    used: int


def daily_limit(plan: str, kind: str) -> int:
    """Limit for a plan. Unknown plans get the free limits."""
    if kind not in _NOUN:
        raise ValueError("unknown usage kind")
    return DAILY_LIMITS.get(plan, DAILY_LIMITS["free"])[kind]


def _row(data):
    if isinstance(data, list):
        data = data[0] if data else {}
    return data if isinstance(data, dict) else {}


def _parse_time(value) -> datetime | None:
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None


def reserve(db, user_id: str, kind: str) -> Reservation:
    """Reserve one unit of today's quota, or raise DailyLimitReached.

    The plan comes from the database, never from the request.
    """
    try:
        limit = daily_limit(get_resume_plan(db, user_id), kind)
        data = _row(
            db.rpc(
                "reserve_ai_usage",
                {"p_user_id": user_id, "p_kind": kind, "p_limit": limit},
            )
            .execute()
            .data
        )
    except Exception:
        raise UsageStoreError from None

    if not data.get("reserved"):
        raise DailyLimitReached(kind, limit, _parse_time(data.get("resets_at")))

    try:
        return Reservation(
            id=int(data["id"]),
            kind=kind,
            limit=limit,
            used=int(data.get("used", 0)),
        )
    except (KeyError, TypeError, ValueError):
        raise UsageStoreError from None


def release(db, user_id: str, reservation: Reservation) -> None:
    """Give a reservation back. Never raises, so it cannot hide the real error."""
    try:
        db.rpc(
            "release_ai_usage",
            {"p_user_id": user_id, "p_id": reservation.id},
        ).execute()
    except Exception:
        log.warning("Could not release an AI usage reservation")


@contextmanager
def reserved(db, user_id: str, kind: str):
    """Reserve quota; release it if the body raises."""
    reservation = reserve(db, user_id, kind)
    try:
        yield reservation
    except BaseException:
        release(db, user_id, reservation)
        raise


def limit_problem(error: DailyLimitReached) -> AppError:
    noun = _NOUN.get(error.kind, "requests")
    return AppError(
        429,
        "daily_limit_reached",
        f"You've used all {error.limit} {noun} for today. "
        "Your limit resets at midnight IST.",
    )


def usage_problem() -> AppError:
    log.error("AI usage reservation failed")
    return AppError(
        503,
        "database_error",
        "We couldn't start that right now. Please try again.",
    )
