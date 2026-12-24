"""Provider-independent AI client: JSON output, bounded retries, safe errors.

A provider (Anthropic, OpenAI, ...) is a small adapter that builds one HTTP
request and pulls the text out of one reply. Everything that matters for
safety lives here and is shared: concurrency cap, retry limits, error mapping,
size limits, and the rule that nothing sensitive is ever logged.

Never logged: prompts, model output, request bodies, headers, or the API key.
Logs carry only a short reason label such as "http_503".
"""

import json
import logging
import random
import re
import threading
import time
from typing import Callable, Protocol, TypeVar

import httpx
from pydantic import ValidationError

from app.errors import AppError
from app.ai.budget import BudgetExhausted, BudgetUnavailable, estimate_reserved_tokens
from app.ai.metrics import log_perf, ms, now

log = logging.getLogger(__name__)
T = TypeVar("T")

MAX_RETRIES = 2  # two retries, so at most three requests per call
RETRY_STATUSES = {429, 500, 502, 503, 504, 529}
MAX_RETRY_AFTER_S = 5.0
QUEUE_WAIT_S = 10.0  # how long a request waits for a free AI slot
MAX_RESPONSE_BYTES = 256 * 1024

_MODEL_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$")

# code -> (HTTP status, message shown to the user)
_PUBLIC = {
    "ai_unavailable": (503, "AI feedback is temporarily unavailable. Please try again shortly."),
    "ai_rate_limited": (503, "Our AI service is busy right now. Please try again in a minute."),
    "ai_busy": (503, "We're handling a lot of requests. Please try again in a moment."),
    "ai_bad_output": (502, "We couldn't generate a usable response. Please try again."),
    "ai_budget_exhausted": (429, "The shared daily AI capacity has been reached. Please try again tomorrow."),
    "ai_budget_unavailable": (503, "AI service protection is temporarily unavailable. Please try again shortly."),
}


class AiError(Exception):
    """An AI failure. `reason` is a short internal label, never user or model text."""

    def __init__(self, code: str, reason: str = ""):
        super().__init__(code)
        self.code = code
        self.reason = reason

    def to_app_error(self) -> AppError:
        status, message = _PUBLIC[self.code]
        return AppError(status, self.code, message)


def bad_output(reason: str) -> AiError:
    return AiError("ai_bad_output", reason)


class ProviderAdapter(Protocol):
    """What a provider must supply. Keep adapters small and free of logging."""

    def build_request(
        self,
        *,
        api_key: str,
        model: str,
        system: str,
        user: str,
        schema: dict,
        temperature: float,
        max_output_tokens: int,
    ) -> tuple[str, dict, dict]:
        """Returns (url, headers, json_body). The key belongs in headers only."""

    def extract_text(self, data: dict) -> str:
        """Returns the model's text, or raises bad_output(reason) for blocked,
        cut-off or empty replies."""


def _load_json(text: str) -> dict:
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text).strip()
    try:
        value = json.loads(text)
    except ValueError:
        raise bad_output("not_json") from None
    if not isinstance(value, dict):
        raise bad_output("not_object")
    return value


class AiClient:
    def __init__(
        self,
        *,
        adapter: ProviderAdapter,
        api_key: str,
        model: str,
        timeout_s: float = 25.0,
        max_concurrency: int = 2,
        transport: httpx.BaseTransport | None = None,
        sleep: Callable[[float], None] = time.sleep,
        token_budget=None,
    ):
        self._adapter = adapter
        self._api_key = api_key.strip()
        self._model = model.strip()
        self._timeout_s = timeout_s
        self._transport = transport
        self._sleep = sleep
        self._token_budget = token_budget
        self._slots = threading.BoundedSemaphore(max_concurrency)

    def _configured(self) -> bool:
        return bool(self._api_key) and bool(_MODEL_NAME.match(self._model))

    @staticmethod
    def _backoff(retry_after: str | None) -> float:
        if retry_after and retry_after.strip().isdigit():
            return min(float(retry_after), MAX_RETRY_AFTER_S)
        # Retry jitter only; not used for security-sensitive randomness.
        return 1.0 + random.random()  # nosec B311

    def _post(self, url: str, headers: dict, body: dict, max_output_tokens: int, meta_out: dict | None = None) -> tuple[dict, dict]:
        started = time.monotonic()
        provider_started = now()
        attempts = 0
        budget_reserve_ms = None
        provider_http_ms = 0
        retry_backoff_ms = 0
        budget_reconcile_ms = None
        usage_input_tokens = None
        usage_output_tokens = None
        usage_total_tokens = None
        meta_out = meta_out if isinstance(meta_out, dict) else {}

        def _set_meta():
            meta_out.clear()
            meta_out.update({
                "provider_ms": ms(provider_started),
                "budget_reserve_ms": budget_reserve_ms,
                "provider_http_ms": provider_http_ms,
                "retry_backoff_ms": retry_backoff_ms,
                "budget_reconcile_ms": budget_reconcile_ms,
                "attempts": attempts,
                "retries": max(0, attempts - 1),
                "input_tokens": usage_input_tokens,
                "output_tokens": usage_output_tokens,
                "total_tokens": usage_total_tokens,
            })

        with httpx.Client(timeout=self._timeout_s, transport=self._transport) as http:
            for attempt in range(MAX_RETRIES + 1):
                reservation = None
                if self._token_budget is not None:
                    t_reserve = now()
                    try:
                        estimate = estimate_reserved_tokens(body, max_output_tokens)
                        reservation = self._token_budget.reserve(estimate)
                        budget_reserve_ms = (budget_reserve_ms or 0) + ms(t_reserve)
                    except BudgetExhausted:
                        budget_reserve_ms = (budget_reserve_ms or 0) + ms(t_reserve)
                        _set_meta()
                        raise AiError("ai_budget_exhausted", "daily_budget") from None
                    except BudgetUnavailable:
                        budget_reserve_ms = (budget_reserve_ms or 0) + ms(t_reserve)
                        _set_meta()
                        raise AiError("ai_budget_unavailable", "budget_backend") from None

                can_retry = (
                    attempt < MAX_RETRIES
                    and time.monotonic() - started < self._timeout_s
                )
                attempts += 1
                t_http = now()
                try:
                    response = http.post(url, headers=headers, json=body)
                    provider_http_ms += ms(t_http)
                except httpx.TimeoutException:
                    provider_http_ms += ms(t_http)
                    _set_meta()
                    log.warning("AI request failed: reason=timeout")
                    raise AiError("ai_unavailable", "timeout") from None
                except httpx.HTTPError:
                    provider_http_ms += ms(t_http)
                    log.warning("AI request failed: reason=network attempt=%d", attempt + 1)
                    if can_retry:
                        t_sleep = now()
                        self._sleep(self._backoff(None))
                        retry_backoff_ms += ms(t_sleep)
                        continue
                    _set_meta()
                    raise AiError("ai_unavailable", "network") from None

                status = response.status_code
                if status == 200:
                    if len(response.content) > MAX_RESPONSE_BYTES:
                        _set_meta()
                        raise bad_output("too_large")
                    try:
                        data = response.json()
                    except ValueError:
                        _set_meta()
                        raise bad_output("body_not_json") from None
                    if not isinstance(data, dict):
                        _set_meta()
                        raise bad_output("body_not_object")

                    if reservation is not None:
                        usage_reader = getattr(self._adapter, "extract_usage_tokens", None)
                        try:
                            actual_tokens = usage_reader(data) if callable(usage_reader) else None
                        except Exception:
                            log.warning("AI token budget usage metadata unavailable; reservation retained")
                            actual_tokens = None

                        if isinstance(actual_tokens, int) and not isinstance(actual_tokens, bool) and actual_tokens > 0:
                            usage_total_tokens = actual_tokens
                            t_reconcile = now()
                            try:
                                self._token_budget.reconcile(reservation, actual_tokens)
                            except BudgetUnavailable:
                                log.warning("AI token budget reconciliation outcome uncertain; request completed")
                            finally:
                                budget_reconcile_ms = (budget_reconcile_ms or 0) + ms(t_reconcile)

                    # Best-effort token usage metadata (no prompt/content).
                    usage = data.get("usageMetadata")
                    if isinstance(usage, dict):
                        in_tok = usage.get("promptTokenCount")
                        out_tok = usage.get("candidatesTokenCount")
                        total_tok = usage.get("totalTokenCount")
                        if isinstance(in_tok, int) and not isinstance(in_tok, bool) and in_tok >= 0:
                            usage_input_tokens = in_tok
                        if isinstance(out_tok, int) and not isinstance(out_tok, bool) and out_tok >= 0:
                            usage_output_tokens = out_tok
                        if isinstance(total_tok, int) and not isinstance(total_tok, bool) and total_tok > 0:
                            usage_total_tokens = total_tok

                    _set_meta()
                    return data, dict(meta_out)

                if status in RETRY_STATUSES and can_retry:
                    log.warning("AI request failed: reason=http_%d attempt=%d", status, attempt + 1)
                    t_sleep = now()
                    self._sleep(self._backoff(response.headers.get("retry-after")))
                    retry_backoff_ms += ms(t_sleep)
                    continue

                if status == 429:
                    _set_meta()
                    log.warning("AI rate limited: reason=http_429")
                    raise AiError("ai_rate_limited", "http_429")
                _set_meta()
                if status in (400, 401, 402, 403, 404):
                    # Our configuration (key, model, billing, region), not the user's input.
                    log.error("AI provider rejected the request: reason=http_%d", status)
                else:
                    log.warning("AI request failed: reason=http_%d", status)
                raise AiError("ai_unavailable", f"http_{status}")
        _set_meta()
        raise AiError("ai_unavailable", "exhausted")  # pragma: no cover

    def generate_json(
        self,
        *,
        system: str,
        user: str,
        schema: dict,
        parse: Callable[[dict], T],
        temperature: float = 0.4,
        max_output_tokens: int = 2048,
        feature: str | None = None,
        operation: str | None = None,
    ) -> T:
        started = now()
        queue_started = now()
        provider_meta: dict = {}
        queue_ms = 0
        parse_validate_ms = 0
        success = False
        failure_reason = None

        def _log(outcome: str):
            log_perf(
                "ai.request",
                feature=feature,
                operation=operation or "generate_json",
                outcome=outcome,
                queue_ms=queue_ms,
                budget_reserve_ms=provider_meta.get("budget_reserve_ms"),
                provider_http_ms=provider_meta.get("provider_http_ms"),
                retry_backoff_ms=provider_meta.get("retry_backoff_ms"),
                budget_reconcile_ms=provider_meta.get("budget_reconcile_ms"),
                provider_ms=provider_meta.get("provider_ms"),
                parse_validate_ms=parse_validate_ms,
                total_ms=ms(started),
                attempts=provider_meta.get("attempts"),
                retries=provider_meta.get("retries"),
                input_tokens=provider_meta.get("input_tokens"),
                output_tokens=provider_meta.get("output_tokens"),
                total_tokens=provider_meta.get("total_tokens"),
                failure_reason=failure_reason,
            )

        if not self._configured():
            log.error("AI provider is not configured (API key / model)")
            failure_reason = "not_configured"
            _log("failure")
            raise AiError("ai_unavailable", "not_configured")

        if not self._slots.acquire(timeout=QUEUE_WAIT_S):
            queue_ms = ms(queue_started)
            log.warning("AI concurrency limit reached")
            failure_reason = "queue_full"
            _log("failure")
            raise AiError("ai_busy", "queue_full")
        queue_ms = ms(queue_started)
        try:
            url, headers, body = self._adapter.build_request(
                api_key=self._api_key,
                model=self._model,
                system=system,
                user=user,
                schema=schema,
                temperature=temperature,
                max_output_tokens=max_output_tokens,
            )
            data, provider_meta = self._post(url, headers, body, max_output_tokens, provider_meta)
        except AiError as error:
            failure_reason = error.reason or error.code
            _log("failure")
            raise
        except Exception:
            failure_reason = "unexpected"
            _log("failure")
            raise
        finally:
            self._slots.release()

        parse_started = now()
        try:
            value = _load_json(self._adapter.extract_text(data))
            result = parse(value)
            parse_validate_ms = ms(parse_started)
            success = True
            _log("success")
            return result
        except AiError as error:
            parse_validate_ms = ms(parse_started)
            failure_reason = error.reason or error.code
            _log("failure")
            raise
        except (ValidationError, ValueError, TypeError):
            parse_validate_ms = ms(parse_started)
            failure_reason = "schema"
            _log("failure")
            raise bad_output("schema") from None
