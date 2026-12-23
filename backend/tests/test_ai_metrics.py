import json
import logging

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
