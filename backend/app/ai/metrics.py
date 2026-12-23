"""Structured, privacy-safe AI performance logging."""

from __future__ import annotations

import logging
import sys
import time
from typing import Any

log = logging.getLogger("app.ai.metrics")
_HANDLER_CONFIGURED = False


def _handler_would_emit_info(handler: logging.Handler, logger: logging.Logger) -> bool:
    if handler.level not in (logging.NOTSET, 0) and handler.level > logging.INFO:
        return False
    if not handler.filters:
        return True
    record = logger.makeRecord(logger.name, logging.INFO, __file__, 0, "perf", (), None)
    try:
        return bool(handler.filter(record))
    except Exception:
        # Be conservative: unknown filter behavior, avoid duplicate handlers.
        return True


def _has_info_capable_handler(logger: logging.Logger) -> bool:
    current: logging.Logger | None = logger
    while current is not None:
        for handler in current.handlers:
            if _handler_would_emit_info(handler, logger):
                return True
        if not current.propagate:
            break
        current = current.parent
    return False


def _ensure_info_handler() -> None:
    """Ensure perf logs are visible under default Uvicorn logging.

    Adds a single stdout INFO handler only when no existing handler would emit INFO.
    Avoids duplicate output when an INFO-capable handler already exists.
    """
    global _HANDLER_CONFIGURED
    if _HANDLER_CONFIGURED:
        return
    if log.handlers:
        # Logger has its own handlers (e.g. caplog/custom). If any would emit INFO,
        # keep them and only ensure logger level does not block INFO.
        if any(_handler_would_emit_info(handler, log) for handler in log.handlers):
            if not log.isEnabledFor(logging.INFO):
                log.setLevel(logging.INFO)
            _HANDLER_CONFIGURED = True
            return
        # fall through to add fallback handler (existing own handlers would not emit INFO)
    elif _has_info_capable_handler(log):
        # Existing ancestor handler can emit INFO; only ensure logger level does not block it.
        if not log.isEnabledFor(logging.INFO):
            log.setLevel(logging.INFO)
        return

    handler = logging.StreamHandler(sys.stdout)
    handler.setLevel(logging.INFO)
    handler.setFormatter(logging.Formatter("%(levelname)s:%(name)s:%(message)s"))
    log.addHandler(handler)
    if log.level == logging.NOTSET or log.level > logging.INFO:
        log.setLevel(logging.INFO)
    # Existing handlers (if any) would not emit INFO; avoid duplicate propagation.
    log.propagate = False
    _HANDLER_CONFIGURED = True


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
        _ensure_info_handler()
        parts = " ".join(f"{k}={v}" for k, v in safe.items())
        log.info(parts)
    except Exception:
        # Metrics must never affect feature execution.
        pass
