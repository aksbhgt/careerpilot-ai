import json
import logging
import threading

import httpx
import pytest

from app.ai import client as client_module
from app.ai.client import AiClient, AiError, bad_output
from app.ai.deps import get_ai_client
from app.ai.interview import evaluate_answer, generate_questions
from app.ai.schemas import EVALUATION_SCHEMA, QUESTIONS_SCHEMA

KEY = "fake-provider-key-for-tests"
MODEL = "test-model-1"
URL = "https://ai.example.test/v1/generate"
PROMPT_MARK = "PROMPT-MARKER-7731"
ANSWER_MARK = "ANSWER-MARKER-5521"
OUTPUT_MARK = "MODEL-OUTPUT-MARKER-9910"


class TestAdapter:
    """Stands in for a real provider adapter: one request shape, one reply shape."""

    __test__ = False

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


def reply(payload, *, stop="end", status=200):
    text = payload if isinstance(payload, str) else json.dumps(payload)
    return httpx.Response(status, json={"text": text, "stop": stop})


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


def gen(client, count=5):
    return generate_questions(client, role="Data Analyst", level="fresher",
                              focus="mixed", count=count)


def test_success_returns_validated_questions_and_uses_the_adapter_request():
    rec = Recorder(reply({"questions": [question(i) for i in range(5)]}))
    client, _ = make(rec)
    result = gen(client)
    assert [q.text for q in result] == [f"Question {i} about SQL?" for i in range(5)]

    request = rec.requests[0]
    assert str(request.url) == URL
    assert request.headers["x-api-key"] == KEY
    body = json.loads(request.content)
    assert KEY not in json.dumps(body) and KEY not in str(request.url)
    assert body["model"] == MODEL
    assert body["schema"] == QUESTIONS_SCHEMA
    assert body["max_tokens"] == 4096
    assert "Data Analyst" not in body["system"]  # user text never enters the rules
    assert "Data Analyst" in body["user"]


def test_evaluation_uses_its_own_schema_and_low_temperature():
    rec = Recorder(reply(evaluation()))
    client, _ = make(rec)
    result = evaluate_answer(client, role="Analyst", question="What is a join?",
                             answer="It combines tables.", hint="Types of joins")
    assert result.score == 7
    body = json.loads(rec.requests[0].content)
    assert body["schema"] == EVALUATION_SCHEMA and body["temperature"] == 0.2


def test_code_fenced_json_is_accepted():
    fenced = "```json\n" + json.dumps({"questions": [question(i) for i in range(5)]}) + "\n```"
    client, _ = make(Recorder(reply(fenced)))
    assert len(gen(client, 5)) == 5


def test_extra_questions_are_trimmed_to_the_requested_count():
    client, _ = make(Recorder(reply({"questions": [question(i) for i in range(8)]})))
    assert len(gen(client, 5)) == 5


@pytest.mark.parametrize("status", [429, 500, 503, 529])
def test_one_retry_then_success(status):
    rec = Recorder(httpx.Response(status), reply({"questions": [question(i) for i in range(5)]}))
    client, sleeps = make(rec)
    assert len(gen(client, 5)) == 5
    assert len(rec.requests) == 2 and len(sleeps) == 1


def test_retries_are_bounded_for_rate_limits():
    rec = Recorder(httpx.Response(429))
    client, _ = make(rec)
    with pytest.raises(AiError) as caught:
        gen(client)
    assert caught.value.code == "ai_rate_limited"
    assert len(rec.requests) == 3


def test_persistent_provider_failure_is_ai_unavailable():
    rec = Recorder(httpx.Response(503))
    client, _ = make(rec)
    with pytest.raises(AiError) as caught:
        gen(client)
    assert caught.value.code == "ai_unavailable"
    assert len(rec.requests) == 3


def test_retry_after_is_honoured_but_capped():
    rec = Recorder(httpx.Response(429, headers={"retry-after": "120"}), reply({"questions": [question(i) for i in range(5)]}))
    client, sleeps = make(rec)
    gen(client, 5)
    assert sleeps == [client_module.MAX_RETRY_AFTER_S]


@pytest.mark.parametrize("status", [400, 401, 402, 403, 404])
def test_configuration_errors_are_not_retried(status):
    rec = Recorder(httpx.Response(status, json={"error": {"message": OUTPUT_MARK}}))
    client, sleeps = make(rec)
    with pytest.raises(AiError) as caught:
        gen(client)
    assert caught.value.code == "ai_unavailable"
    assert len(rec.requests) == 1 and sleeps == []


def test_timeout_is_not_retried():
    rec = Recorder(httpx.ReadTimeout("slow"))
    client, _ = make(rec)
    with pytest.raises(AiError) as caught:
        gen(client)
    assert (caught.value.code, caught.value.reason) == ("ai_unavailable", "timeout")
    assert len(rec.requests) == 1


def test_network_error_is_retried_once():
    rec = Recorder(httpx.ConnectError("down"), reply({"questions": [question(i) for i in range(5)]}))
    client, _ = make(rec)
    assert len(gen(client, 5)) == 5
    assert len(rec.requests) == 2


def test_network_error_twice_fails_safely():
    rec = Recorder(httpx.ConnectError("down"))
    client, _ = make(rec)
    with pytest.raises(AiError) as caught:
        gen(client)
    assert caught.value.code == "ai_unavailable"
    assert len(rec.requests) == 3


BAD_OUTPUTS = {
    "not json": lambda: reply("sorry, I cannot do that"),
    "json array": lambda: reply("[1, 2]"),
    "wrong shape": lambda: reply({"items": []}),
    "bad category": lambda: reply({"questions": [{**question(), "category": "poetry"}]}),
    "too few questions": lambda: reply({"questions": [question()]}),
    "empty text": lambda: reply(""),
    "adapter says cut off": lambda: reply({"questions": [question(0), question(1)]}, stop="length"),
    "body not json": lambda: httpx.Response(200, content=b"<html>"),
    "body is a list": lambda: httpx.Response(200, json=[1]),
    "oversized": lambda: reply("x" * (client_module.MAX_RESPONSE_BYTES + 1)),
}


@pytest.mark.parametrize("name", BAD_OUTPUTS)
def test_unusable_output_is_ai_bad_output_and_is_not_retried(name):
    rec = Recorder(BAD_OUTPUTS[name]())
    client, _ = make(rec)
    with pytest.raises(AiError) as caught:
        gen(client)
    assert caught.value.code == "ai_bad_output"
    assert len(rec.requests) == 1  # no second paid call for bad output


def test_evaluation_rejects_an_out_of_range_score():
    client, _ = make(Recorder(reply(evaluation(score=11))))
    with pytest.raises(AiError) as caught:
        evaluate_answer(client, role="Analyst", question="Q?", answer="A.")
    assert caught.value.code == "ai_bad_output"


def test_evaluation_rounds_a_fractional_score():
    client, _ = make(Recorder(reply(evaluation(score=7.6))))
    assert evaluate_answer(client, role="Analyst", question="Q?", answer="A.").score == 8


@pytest.mark.parametrize("kwargs", [
    {"api_key": ""}, {"api_key": "   "}, {"model": ""}, {"model": "a/b"},
    {"model": "../x"}, {"model": "m?key=1"},
])
def test_unconfigured_or_unsafe_settings_make_no_request(kwargs):
    rec = Recorder(reply({"questions": [question(i) for i in range(5)]}))
    client, _ = make(rec, **kwargs)
    with pytest.raises(AiError) as caught:
        gen(client, 5)
    assert (caught.value.code, caught.value.reason) == ("ai_unavailable", "not_configured")
    assert rec.requests == []


def test_default_dependency_fails_safely_without_a_provider():
    with pytest.raises(AiError) as caught:
        gen(get_ai_client(), 5)

    assert (caught.value.code, caught.value.reason) == (
        "ai_unavailable",
        "not_configured",
    )


def test_concurrency_is_capped_and_waiting_requests_get_ai_busy(monkeypatch):
    monkeypatch.setattr(client_module, "QUEUE_WAIT_S", 0.2)
    release = threading.Event()
    state = {"active": 0, "peak": 0}
    lock = threading.Lock()

    def handler(request):
        with lock:
            state["active"] += 1
            state["peak"] = max(state["peak"], state["active"])
        release.wait(5)
        with lock:
            state["active"] -= 1
        return reply({"questions": [question(i) for i in range(5)]})

    client = AiClient(adapter=TestAdapter(), api_key=KEY, model=MODEL, max_concurrency=2,
                      transport=httpx.MockTransport(handler), sleep=lambda s: None)
    outcomes = []

    def call():
        try:
            gen(client, 5)
            outcomes.append("ok")
        except AiError as error:
            outcomes.append(error.code)

    threads = [threading.Thread(target=call) for _ in range(3)]
    for t in threads:
        t.start()
    while len(outcomes) < 1:
        threading.Event().wait(0.01)
    release.set()
    for t in threads:
        t.join()
    assert sorted(outcomes) == ["ai_busy", "ok", "ok"]
    assert state["peak"] == 2


def test_slot_is_released_after_failures(monkeypatch):
    monkeypatch.setattr(client_module, "QUEUE_WAIT_S", 0.05)
    rec = Recorder(httpx.Response(403))
    client, _ = make(rec, max_concurrency=1)
    for _ in range(3):
        with pytest.raises(AiError) as caught:
            gen(client)
        assert caught.value.reason == "http_403"  # "queue_full" would mean the slot leaked


def test_public_errors_have_safe_status_codes_and_messages():
    expected = {"ai_unavailable": 503, "ai_rate_limited": 503, "ai_busy": 503, "ai_bad_output": 502}
    for code, status in expected.items():
        problem = AiError(code, "http_500 secret details").to_app_error()
        assert (problem.status_code, problem.code) == (status, code)
        assert "secret" not in problem.message and "500" not in problem.message


@pytest.mark.parametrize("scenario", ["success", "provider_error", "bad_output", "schema_mismatch"])
def test_nothing_sensitive_is_ever_logged(scenario, caplog):
    caplog.set_level(logging.DEBUG)
    responses = {
        "success": reply(evaluation(improved_answer=OUTPUT_MARK)),
        "provider_error": httpx.Response(503, json={"error": {"message": OUTPUT_MARK}}),
        "bad_output": reply(OUTPUT_MARK),
        "schema_mismatch": reply(evaluation(score=99, improved_answer=OUTPUT_MARK)),
    }
    client, _ = make(Recorder(responses[scenario]))
    try:
        evaluate_answer(client, role=PROMPT_MARK, question=PROMPT_MARK,
                        answer=ANSWER_MARK, hint=PROMPT_MARK)
    except AiError as error:
        assert OUTPUT_MARK not in str(error) and OUTPUT_MARK not in repr(error)
    for secret in (KEY, PROMPT_MARK, ANSWER_MARK, OUTPUT_MARK):
        assert secret not in caplog.text


class FakeTokenBudget:
    def __init__(self, error=None):
        self.error = error
        self.reservations = []
        self.reconciliations = []

    def reserve(self, tokens):
        if self.error:
            raise self.error
        reservation = {"tokens": tokens}
        self.reservations.append(reservation)
        return reservation

    def reconcile(self, reservation, actual_tokens):
        self.reconciliations.append((reservation, actual_tokens))


class UsageTestAdapter(TestAdapter):
    def extract_usage_tokens(self, data):
        return data.get("usage")


def make_budget_client(recorder, budget, adapter=None):
    return AiClient(
        adapter=adapter or TestAdapter(),
        api_key=KEY,
        model=MODEL,
        transport=httpx.MockTransport(recorder),
        sleep=lambda _: None,
        token_budget=budget,
    )


def test_budget_exhaustion_blocks_provider_request():
    from app.ai.budget import BudgetExhausted

    rec = Recorder(reply({"questions": [question(i) for i in range(5)]}))
    budget = FakeTokenBudget(error=BudgetExhausted())
    client = make_budget_client(rec, budget)

    with pytest.raises(AiError) as caught:
        gen(client, 5)

    assert caught.value.code == "ai_budget_exhausted"
    assert rec.requests == []


def test_budget_backend_failure_blocks_provider_request():
    from app.ai.budget import BudgetUnavailable

    rec = Recorder(reply({"questions": [question(i) for i in range(5)]}))
    budget = FakeTokenBudget(error=BudgetUnavailable())
    client = make_budget_client(rec, budget)

    with pytest.raises(AiError) as caught:
        gen(client, 5)

    assert caught.value.code == "ai_budget_unavailable"
    assert rec.requests == []


def test_each_provider_retry_gets_a_separate_reservation():
    rec = Recorder(
        httpx.Response(503),
        reply({"questions": [question(i) for i in range(5)]}),
    )
    budget = FakeTokenBudget()
    client = make_budget_client(rec, budget)

    assert len(gen(client, 5)) == 5
    assert len(budget.reservations) == 2
    assert budget.reconciliations == []


def test_success_reconciles_actual_usage():
    response = httpx.Response(
        200,
        json={
            "text": json.dumps({"questions": [question(i) for i in range(5)]}),
            "stop": "end",
            "usage": 321,
        },
    )
    rec = Recorder(response)
    budget = FakeTokenBudget()
    client = make_budget_client(rec, budget, UsageTestAdapter())

    assert len(gen(client, 5)) == 5
    assert len(budget.reservations) == 1
    assert budget.reconciliations == [(budget.reservations[0], 321)]


def test_missing_usage_metadata_retains_full_reservation():
    rec = Recorder(reply({"questions": [question(i) for i in range(5)]}))
    budget = FakeTokenBudget()
    client = make_budget_client(rec, budget)

    assert len(gen(client, 5)) == 5
    assert len(budget.reservations) == 1
    assert budget.reconciliations == []
