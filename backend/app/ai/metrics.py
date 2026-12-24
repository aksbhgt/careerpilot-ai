"""Structured, privacy-safe AI performance logging."""

from __future__ import annotations

import logging
import time
from typing import Any

log = logging.getLogger("app.ai.metrics")


def now() -> float:
    return time.perf_counter()


def ms(start: float, end: float | None = None) -> int:
    finish = now() if end is None else end
    return max(0, int((finish - start) * 1000))


def log_perf(event: str, **fields: Any) -> None:
    """Emit a searchable structured log line. Never include prompts/content/secrets."""
    safe: dict[str, Any] = {"event": event}
    for key, value in fields.items():
        if value is None:
            continue
        safe[key] = value
    try:
        parts = " ".join(f"{k}={v}" for k, v in safe.items())
        log.info(parts)
    except Exception:  # nosec B110
        # Metrics must never affect feature execution.
        pass
