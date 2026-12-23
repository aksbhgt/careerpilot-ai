import json
import logging
import sys

import httpx

from app.ai.client import AiClient, AiError, bad_output
from app.ai.interview import evaluate_answer, generate_questions


KEY = "fake-provider-key-for-tests"
MODEL = "test-model-1"
URL = "https://ai.example.test/v1/generate"
PROMPT_MARK = "PROMPT-MARKER-7731"
ANSWER_MARK = "ANSWER-MARKER-5521"
OUTPUT_MARK = "MODEL-OUTPUT-MARKER-9910"


class TestAdapter:
    def build_request(self, *, api_key, model, system, user, schema, temperature, max_output_tokens):
        return (
            URL,
            {"x-api-key": api_key},
            {"model": model, "system": system, "user": user, "schema": schema,
             "temperature": temperature, "max_tokens": max_output_tokens},
        )

    def extract_text(self, data):
        text = data.get("text")
        if data.get("stop") not in (None, "end"):
            raise bad_output("stopped_early")
        if not isinstance(text, str) or not text.strip():
            raise bad_output("empty")
        return text


def question(i=0):
    return {"text": f"Question {i} about SQL?", "category": "technical",
            "difficulty": "easy", "hint": "Mention joins."}


def reply(payload, *, stop="end", status=200, usage=None):
    text = payload if isinstance(payload, str) else json.dumps(payload)
    body = {"text": text, "stop": stop}
    if usage is not None:
        body["usageMetadata"] = usage
    return httpx.Response(status, json=body)


def evaluation(**over):
    base = {"score": 7, "strengths": ["Clear"], "gaps": ["No example"],
            "improved_answer": "Better answer.", "honesty_note": ""}
    base.update(over)
    return base


class Recorder:
    def __init__(self, *responses):
        self.responses = list(responses)
        self.requests = []

    def __call__(self, request):
        self.requests.append(request)
        item = self.responses.pop(0) if len(self.responses) > 1 else self.responses[0]
        if isinstance(item, Exception):
            raise item
        return item


def make(recorder, **kw):
    sleeps = []
    client = AiClient(
        adapter=TestAdapter(),
        api_key=kw.pop("api_key", KEY),
        model=kw.pop("model", MODEL),
        transport=httpx.MockTransport(recorder),
        sleep=sleeps.append,
        **kw,
    )
    return client, sleeps


def perf_records(caplog):
    return [r for r in caplog.records if r.name == "app.ai.metrics"]


def test_success_logs_perf_metrics_without_prompt_content(caplog):
    caplog.set_level(logging.INFO)
    rec = Recorder(reply(
        {"questions": [question(i) for i in range(5)]},
        usage={"promptTokenCount": 120, "candidatesTokenCount": 80, "totalTokenCount": 200},
    ))
    client, _ = make(rec)

    result = generate_questions(
        client,
        role=f"Data Analyst {PROMPT_MARK}",
        level="fresher",
        focus="mixed",
        count=5,
        resume_text=f"Resume {ANSWER_MARK}",
    )

    assert len(result) == 5
    logs = perf_records(caplog)
    assert len(logs) == 1
    msg = logs[0].message
    assert "event=ai.request" in msg
    assert "feature=interview_generate" in msg
    assert "operation=generate_interview_questions" in msg
    assert "outcome=success" in msg
    assert "queue_ms=" in msg
    assert "budget_reserve_ms=" not in msg  # no budget configured
    assert "provider_http_ms=" in msg
    assert "retry_backoff_ms=0" in msg
    assert "budget_reconcile_ms=" not in msg  # no budget configured
    assert "provider_ms=" in msg
    assert "parse_validate_ms=" in msg
    assert "total_ms=" in msg
    assert "attempts=1" in msg
    assert "retries=0" in msg
    assert "input_tokens=120" in msg
    assert "output_tokens=80" in msg
    assert "total_tokens=200" in msg
    # privacy: no prompts/answers/content
    assert PROMPT_MARK not in msg
    assert ANSWER_MARK not in msg
    assert OUTPUT_MARK not in msg
    assert "Question 0" not in msg


def test_retry_failure_logs_attempts_and_failure(caplog):
    caplog.set_level(logging.INFO)
    rec = Recorder(
        httpx.Response(503, json={"error": "busy"}),
        httpx.Response(503, json={"error": "busy"}),
        httpx.Response(503, json={"error": "busy"}),
    )
    client, sleeps = make(rec)

    try:
        generate_questions(client, role="Data Analyst", level="fresher", focus="mixed", count=5)
        assert False, "expected AiError"
    except AiError as err:
        assert err.code == "ai_unavailable"

    assert len(sleeps) == 2  # backoff between 3 attempts
    logs = perf_records(caplog)
    assert len(logs) == 1
    msg = logs[0].message
    assert "outcome=failure" in msg
    assert "attempts=3" in msg
    assert "retries=2" in msg
    assert "failure_reason=http_503" in msg
    assert "provider_http_ms=" in msg
    assert "retry_backoff_ms=" in msg
    assert "budget_reserve_ms=" not in msg
    assert "provider_ms=" in msg


def test_token_usage_omitted_when_metadata_unavailable(caplog):
    caplog.set_level(logging.INFO)
    rec = Recorder(reply(evaluation()))
    client, _ = make(rec)

    result = evaluate_answer(
        client,
        role=f"Backend Developer {PROMPT_MARK}",
        question=f"Explain REST APIs? {PROMPT_MARK}",
        answer=f"My answer {ANSWER_MARK}",
        hint="Mention resources.",
        category="technical",
    )

    assert result.score == 7
    logs = perf_records(caplog)
    assert len(logs) == 1
    msg = logs[0].message
    assert "feature=interview_evaluate" in msg
    assert "outcome=success" in msg
    assert "attempts=1" in msg
    assert "input_tokens=" not in msg
    assert "output_tokens=" not in msg
    assert "total_tokens=" not in msg
    assert PROMPT_MARK not in msg
    assert ANSWER_MARK not in msg


def test_parse_failure_still_logs_perf(caplog):
    caplog.set_level(logging.INFO)
    rec = Recorder(reply("not json at all", usage={"promptTokenCount": 10, "candidatesTokenCount": 2, "totalTokenCount": 12}))
    client, _ = make(rec)

    try:
        generate_questions(client, role="Data Analyst", level="fresher", focus="mixed", count=5)
        assert False, "expected AiError"
    except AiError as err:
        assert err.code == "ai_bad_output"

    logs = perf_records(caplog)
    assert len(logs) == 1
    msg = logs[0].message
    assert "outcome=failure" in msg
    assert "failure_reason=not_json" in msg
    assert "parse_validate_ms=" in msg
    assert "provider_http_ms=" in msg
    assert "retry_backoff_ms=0" in msg
    assert "input_tokens=10" in msg
    assert "total_tokens=12" in msg


class FakeBudget:
    def __init__(self, *, fail_reserve=False, fail_reconcile=False):
        self.fail_reserve = fail_reserve
        self.fail_reconcile = fail_reconcile
        self.reserved = []
        self.reconciled = []

    def reserve(self, tokens):
        self.reserved.append(tokens)
        if self.fail_reserve == "exhausted":
            from app.ai.budget import BudgetExhausted
            raise BudgetExhausted()
        if self.fail_reserve == "unavailable":
            from app.ai.budget import BudgetUnavailable
            raise BudgetUnavailable()
        return {"id": "r1", "tokens": tokens}

    def reconcile(self, reservation, actual_tokens):
        self.reconciled.append((reservation, actual_tokens))
        if self.fail_reconcile:
            from app.ai.budget import BudgetUnavailable
            raise BudgetUnavailable()


def test_budget_timings_logged_on_success(caplog):
    caplog.set_level(logging.INFO)
    rec = Recorder(reply(evaluation(), usage={"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15}))
    budget = FakeBudget()
    client, _ = make(rec, token_budget=budget)

    result = evaluate_answer(client, role="Backend Developer", question="Explain REST?", answer="Answer")

    assert result.score == 7
    assert budget.reserved
    # Reconciliation uses adapter.extract_usage_tokens(); this test adapter has none,
    # so no reconcile call happens (pre-existing behavior). Timing fields still logged.
    assert budget.reconciled == []
    msg = perf_records(caplog)[0].message
    assert "outcome=success" in msg
    assert "budget_reserve_ms=" in msg
    assert "provider_http_ms=" in msg
    assert "budget_reconcile_ms=" not in msg
    assert "retry_backoff_ms=0" in msg


def test_budget_reserve_failure_logs_timing(caplog):
    caplog.set_level(logging.INFO)
    rec = Recorder(reply(evaluation()))
    budget = FakeBudget(fail_reserve="exhausted")
    client, _ = make(rec, token_budget=budget)

    try:
        evaluate_answer(client, role="Backend Developer", question="Explain REST?", answer="Answer")
        assert False, "expected AiError"
    except AiError as err:
        assert err.code == "ai_budget_exhausted"

    msg = perf_records(caplog)[0].message
    assert "outcome=failure" in msg
    assert "failure_reason=daily_budget" in msg
    assert "budget_reserve_ms=" in msg
    assert "provider_http_ms=0" in msg
    assert "attempts=0" in msg


class UsageAdapter(TestAdapter):
    def extract_usage_tokens(self, data):
        usage = data.get("usageMetadata", {})
        return usage.get("totalTokenCount")


def test_budget_reconcile_timing_logged_when_usage_available(caplog):
    caplog.set_level(logging.INFO)
    rec = Recorder(reply(evaluation(), usage={"promptTokenCount": 10, "candidatesTokenCount": 5, "totalTokenCount": 15}))
    budget = FakeBudget()
    sleeps = []
    client = AiClient(
        adapter=UsageAdapter(),
        api_key=KEY,
        model=MODEL,
        transport=httpx.MockTransport(rec),
        sleep=sleeps.append,
        token_budget=budget,
    )

    result = evaluate_answer(client, role="Backend Developer", question="Explain REST?", answer="Answer")
    assert result.score == 7
    assert budget.reconciled == [({"id": "r1", "tokens": budget.reserved[0]}, 15)]
    msg = perf_records(caplog)[0].message
    assert "budget_reserve_ms=" in msg
    assert "budget_reconcile_ms=" in msg
    assert "provider_http_ms=" in msg


def test_log_perf_emits_info_when_no_handler_configured(capsys):
    # Simulate default-Uvicorn-like case: no handlers on app logger or ancestors.
    from app.ai import metrics

    perf_logger = logging.getLogger("app.ai.metrics")
    root = logging.getLogger()

    old_logger_handlers = perf_logger.handlers[:]
    old_logger_level = perf_logger.level
    old_logger_propagate = perf_logger.propagate
    old_root_handlers = root.handlers[:]
    old_root_level = root.level
    old_configured = metrics._HANDLER_CONFIGURED

    try:
        for h in perf_logger.handlers[:]:
            perf_logger.removeHandler(h)
        for h in root.handlers[:]:
            root.removeHandler(h)
        perf_logger.setLevel(logging.NOTSET)
        perf_logger.propagate = True
        root.setLevel(logging.WARNING)
        metrics._HANDLER_CONFIGURED = False

        metrics.log_perf("ai.request", feature="resume_analyze", outcome="success", total_ms=12)
        metrics.log_perf("ai.feature", feature="resume_analyze", outcome="success", total_ms=20)

        captured = capsys.readouterr()
        lines = [line for line in captured.out.splitlines() if "event=ai.request" in line or "event=ai.feature" in line]
        assert len(lines) == 2
        assert all(line.startswith("INFO:app.ai.metrics:") for line in lines)
        assert "event=ai.request feature=resume_analyze outcome=success total_ms=12" in lines[0]
        # no duplicate output
        assert captured.err == ""
        assert sum(1 for line in captured.out.splitlines() if "event=ai.request" in line) == 1
        assert len(perf_logger.handlers) == 1
    finally:
        # cleanup: remove fallback handler if added
        for h in perf_logger.handlers[:]:
            perf_logger.removeHandler(h)
        for h in old_logger_handlers:
            perf_logger.addHandler(h)
        perf_logger.setLevel(old_logger_level)
        perf_logger.propagate = old_logger_propagate
        for h in root.handlers[:]:
            root.removeHandler(h)
        for h in old_root_handlers:
            root.addHandler(h)
        root.setLevel(old_root_level)
        metrics._HANDLER_CONFIGURED = old_configured


def _snapshot_logging_state():
    from app.ai import metrics

    perf_logger = logging.getLogger("app.ai.metrics")
    root = logging.getLogger()
    return {
        "metrics": metrics,
        "perf_logger": perf_logger,
        "root": root,
        "logger_handlers": perf_logger.handlers[:],
        "logger_level": perf_logger.level,
        "logger_propagate": perf_logger.propagate,
        "root_handlers": root.handlers[:],
        "root_level": root.level,
        "configured": metrics._HANDLER_CONFIGURED,
    }


def _restore_logging_state(state):
    perf_logger = state["perf_logger"]
    root = state["root"]
    metrics = state["metrics"]
    for h in perf_logger.handlers[:]:
        perf_logger.removeHandler(h)
    for h in state["logger_handlers"]:
        perf_logger.addHandler(h)
    perf_logger.setLevel(state["logger_level"])
    perf_logger.propagate = state["logger_propagate"]
    for h in root.handlers[:]:
        root.removeHandler(h)
    for h in state["root_handlers"]:
        root.addHandler(h)
    root.setLevel(state["root_level"])
    metrics._HANDLER_CONFIGURED = state["configured"]


def test_log_perf_fallback_when_root_handler_level_blocks_info(capsys):
    # Case 1: root handler exists but handler level is WARNING.
    state = _snapshot_logging_state()
    metrics = state["metrics"]
    perf_logger = state["perf_logger"]
    root = state["root"]
    try:
        for h in perf_logger.handlers[:]:
            perf_logger.removeHandler(h)
        for h in root.handlers[:]:
            root.removeHandler(h)
        root_handler = logging.StreamHandler(sys.stdout)
        root_handler.setLevel(logging.WARNING)
        root.addHandler(root_handler)
        root.setLevel(logging.NOTSET)
        perf_logger.handlers.clear()
        perf_logger.setLevel(logging.NOTSET)
        perf_logger.propagate = True
        metrics._HANDLER_CONFIGURED = False

        metrics.log_perf("ai.request", feature="resume_analyze", outcome="success", total_ms=1)

        captured = capsys.readouterr()
        lines = [line for line in captured.out.splitlines() if "event=ai.request" in line]
        assert len(lines) == 1
        assert "feature=resume_analyze" in lines[0]
        # No duplicate: fallback handler installed on logger, propagation disabled.
        assert len(perf_logger.handlers) == 1
        assert perf_logger.propagate is False
    finally:
        _restore_logging_state(state)


def test_log_perf_fallback_when_handler_filters_out_info(capsys):
    # Case 2: handler exists but filter rejects INFO records.
    class DropInfo(logging.Filter):
        def filter(self, record):
            return record.levelno > logging.INFO

    state = _snapshot_logging_state()
    metrics = state["metrics"]
    perf_logger = state["perf_logger"]
    root = state["root"]
    try:
        for h in perf_logger.handlers[:]:
            perf_logger.removeHandler(h)
        for h in root.handlers[:]:
            root.removeHandler(h)
        root_handler = logging.StreamHandler(sys.stdout)
        root_handler.setLevel(logging.INFO)
        root_handler.addFilter(DropInfo())
        root.addHandler(root_handler)
        root.setLevel(logging.NOTSET)
        perf_logger.handlers.clear()
        perf_logger.setLevel(logging.NOTSET)
        perf_logger.propagate = True
        metrics._HANDLER_CONFIGURED = False

        metrics.log_perf("ai.feature", feature="interview_generate", outcome="success", total_ms=2)

        captured = capsys.readouterr()
        lines = [line for line in captured.out.splitlines() if "event=ai.feature" in line]
        assert len(lines) == 1
        assert "feature=interview_generate" in lines[0]
        assert len(perf_logger.handlers) == 1
        assert perf_logger.propagate is False
    finally:
        _restore_logging_state(state)


def test_log_perf_uses_existing_info_handler_when_ancestor_level_blocks(capsys):
    # Case 3: ancestor/root logger level blocks INFO, but an existing INFO-capable
    # root handler exists. Must not add duplicate handler; must emit via existing handler.
    state = _snapshot_logging_state()
    metrics = state["metrics"]
    perf_logger = state["perf_logger"]
    root = state["root"]
    try:
        for h in perf_logger.handlers[:]:
            perf_logger.removeHandler(h)
        for h in root.handlers[:]:
            root.removeHandler(h)

        root_handler = logging.StreamHandler(sys.stdout)
        root_handler.setLevel(logging.INFO)  # handler can emit INFO
        root.addHandler(root_handler)
        root.setLevel(logging.WARNING)       # ancestor level blocks effective INFO
        perf_logger.handlers.clear()
        perf_logger.setLevel(logging.NOTSET)  # inherits WARNING effective level
        perf_logger.propagate = True
        metrics._HANDLER_CONFIGURED = False

        metrics.log_perf("ai.request", feature="resume_improve", outcome="success", total_ms=3)

        captured = capsys.readouterr()
        lines = [l for l in captured.out.splitlines() if "event=ai.request" in l and "feature=resume_improve" in l]
        assert len(lines) == 1  # emitted once via existing root handler, no duplicate
        assert perf_logger.handlers == []  # no fallback handler added
        assert perf_logger.level == logging.INFO  # adjusted so record is not blocked
    finally:
        _restore_logging_state(state)


def test_log_perf_fallback_when_metrics_logger_has_warning_handler(capsys):
    # Regression: metrics logger's own WARNING handler should not suppress INFO perf logs.
    state = _snapshot_logging_state()
    metrics = state["metrics"]
    perf_logger = state["perf_logger"]
    root = state["root"]
    try:
        for h in perf_logger.handlers[:]:
            perf_logger.removeHandler(h)
        for h in root.handlers[:]:
            root.removeHandler(h)

        own_handler = logging.StreamHandler(sys.stdout)
        own_handler.setLevel(logging.WARNING)
        perf_logger.addHandler(own_handler)
        perf_logger.setLevel(logging.NOTSET)
        perf_logger.propagate = True
        root.setLevel(logging.NOTSET)
        metrics._HANDLER_CONFIGURED = False

        metrics.log_perf("ai.request", feature="interview_evaluate", outcome="success", total_ms=4)

        captured = capsys.readouterr()
        lines = [l for l in captured.out.splitlines() if "event=ai.request" in l and "feature=interview_evaluate" in l]
        assert len(lines) == 1
        assert "outcome=success" in lines[0]
        # existing WARNING handler remains, fallback added once; no duplicate output
        assert len(perf_logger.handlers) == 2
        assert sum(1 for h in perf_logger.handlers if getattr(h, "level", None) == logging.INFO) == 1
    finally:
        _restore_logging_state(state)
