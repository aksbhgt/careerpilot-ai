import logging
import threading
import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.ai.client import AiError
from app.ai.deps import get_ai_client
from app.ai.schemas import GeneratedQuestion
from app.db import get_db
from app.main import app
from tests.conftest import TEST_USER_ID

USER_A = TEST_USER_ID
USER_B = "11111111-2222-4333-8444-555555555555"
ROLE_MARK = "ROLE-MARKER-4410"
RESUME_MARK = "RESUME-MARKER-8802"
ANSWER_MARK = "ANSWER-MARKER-3317"
SECRET_HINT = "SECRET-HINT-6641"


# ---------- fakes ----------

class Query:
    def __init__(self, db, table):
        self.db, self.table_name = db, table
        self.cols = None
        self.filters = []
        self.order_by = None
        self.max_rows = None
        self.new_row = None

    def select(self, cols="*"):
        self.cols = None if cols == "*" else cols.split(",")
        return self

    def eq(self, col, value):
        self.filters.append((col, value))
        return self

    def order(self, col, desc=False):
        self.order_by = (col, desc)
        return self

    def limit(self, n):
        self.max_rows = n
        return self

    def insert(self, row):
        self.new_row = row
        return self

    def execute(self):
        db = self.db
        if db.fail_table == self.table_name:
            raise RuntimeError("secret database internals")
        rows = db.tables.setdefault(self.table_name, [])
        if self.new_row is not None:
            row = {
                "id": str(uuid.uuid4()), "status": "in_progress", "mode": "practice",
                "overall_score": None, "completed_at": None, "transcript": None,
                "created_at": datetime.now(timezone.utc).isoformat(), **self.new_row,
            }
            rows.append(row)
            return SimpleNamespace(data=[dict(row)])
        found = [r for r in rows if all(r.get(c) == v for c, v in self.filters)]
        if self.order_by:
            found.sort(key=lambda r: r[self.order_by[0]], reverse=self.order_by[1])
        if self.max_rows is not None:
            found = found[: self.max_rows]
        if self.cols:  # honour the column list, like the real database
            found = [{c: r.get(c) for c in self.cols} for r in found]
        return SimpleNamespace(data=[dict(r) for r in found])


class FakeDb:
    def __init__(self):
        self.tables = {}
        self.usage = []  # (id, user_id, kind)
        self.next_usage = 1
        self.lock = threading.Lock()
        self.fail_table = None
        self.fail_rpc = False
        self.fail_rpc_name = None
        self.fail_rpc_after = None  # name -> callable(db, params)
        self.claims = {}
        self.expire_claim_before_finalize = False
        self.table_calls = []

    def table(self, name):
        self.table_calls.append(name)
        return Query(self, name)

    def plan(self, user_id, plan):
        self.tables.setdefault("profiles", []).append({"id": user_id, "plan": plan})

    def resume(self, user_id, text=RESUME_MARK):
        rid = str(uuid.uuid4())
        self.tables.setdefault("resume_runs", []).append(
            {"id": rid, "user_id": user_id, "resume_text": text, "file_type": "pdf",
             "page_count": 1, "status": "extracted", "created_at": "2026-01-01T00:00:00+00:00"})
        return rid

    def sessions(self, user_id=None):
        rows = self.tables.get("interview_sessions", [])
        return [r for r in rows if user_id is None or r["user_id"] == user_id]

    def used(self, user_id, kind="interview_generate"):
        return sum(1 for u in self.usage if u[1] == user_id and u[2] == kind)

    def seed_session(self, user_id, **over):
        row = {
            "id": str(uuid.uuid4()), "user_id": user_id, "target_role": "Data Analyst",
            "level": "fresher", "focus": "mixed", "status": "in_progress", "mode": "practice",
            "question_count": 2, "overall_score": None, "resume_id": None, "completed_at": None,
            "created_at": datetime.now(timezone.utc).isoformat(), "transcript": None,
            "questions": [
                {"text": "What is SQL?", "category": "technical", "difficulty": "easy", "hint": SECRET_HINT},
                {"text": "Why this role?", "category": "hr", "difficulty": "easy", "hint": SECRET_HINT},
            ],
        }
        row.update(over)
        self.tables.setdefault("interview_sessions", []).append(row)
        return row

    def rpc(self, name, params):
        db = self

        class Call:
            def execute(_self):
                if db.fail_rpc and (db.fail_rpc_name is None or db.fail_rpc_name == name):
                    raise RuntimeError("secret rpc internals")

                with db.lock:
                    if name == "create_interview_session_with_limit":
                        owner = params["p_user_id"]
                        resume_id = params["p_resume_id"]
                        if resume_id is not None and not any(
                            r["id"] == resume_id and r["user_id"] == owner
                            for r in db.tables.get("resume_runs", [])
                        ):
                            raise RuntimeError("Resume not found")

                        plan = next(
                            (p["plan"] for p in db.tables.get("profiles", []) if p["id"] == owner),
                            "free",
                        )
                        limit = 100 if plan == "premium" else 20
                        rows = db.tables.setdefault("interview_sessions", [])
                        if len([r for r in rows if r["user_id"] == owner]) >= limit:
                            return SimpleNamespace(data={"created": False, "limit": limit})

                        row = {
                            "id": str(uuid.uuid4()), "user_id": owner,
                            "target_role": params["p_target_role"],
                            "level": params["p_level"], "focus": params["p_focus"],
                            "status": "in_progress", "mode": "practice",
                            "question_count": params["p_question_count"],
                            "overall_score": None, "resume_id": params["p_resume_id"],
                            "completed_at": None,
                            "created_at": datetime.now(timezone.utc).isoformat(),
                            "transcript": params.get("p_transcript"),
                            "questions": params["p_questions"],
                        }
                        rows.append(row)
                        # Test hook: simulate failure after row insert (e.g. transcript update failure)
                        hook = (db.fail_rpc_after or {}).get(name)
                        if hook:
                            hook(db, params, row)
                        summary = {k: row[k] for k in (
                            "id", "target_role", "level", "focus", "status",
                            "question_count", "overall_score", "resume_id",
                            "created_at", "completed_at",
                        )}
                        return SimpleNamespace(data={
                            "created": True, "limit": limit, "row": summary
                        })

                    if name == "reserve_ai_usage":
                        used = db.used(params["p_user_id"], params["p_kind"])
                        if used >= params["p_limit"]:
                            return SimpleNamespace(data={
                                "reserved": False, "limit": params["p_limit"],
                                "used": used,
                                "resets_at": "2026-12-15T00:00:00+05:30",
                            })
                        rid = db.next_usage
                        db.next_usage += 1
                        db.usage.append((rid, params["p_user_id"], params["p_kind"]))
                        return SimpleNamespace(data={
                            "reserved": True, "id": rid, "limit": params["p_limit"],
                            "used": used + 1,
                            "resets_at": "2026-12-15T00:00:00+05:30",
                        })

                    if name == "release_ai_usage":
                        before = len(db.usage)
                        db.usage = [
                            u for u in db.usage
                            if not (u[0] == params["p_id"] and u[1] == params["p_user_id"])
                        ]
                        return SimpleNamespace(data=len(db.usage) < before)

                    if name == "claim_interview_answer":
                        owner = params["p_user_id"]
                        sid = params["p_session_id"]
                        index = params["p_question_index"]
                        token = params["p_claim_token"]
                        row = next(
                            (r for r in db.tables.get("interview_sessions", [])
                             if r["id"] == sid and r["user_id"] == owner),
                            None,
                        )
                        if row is None:
                            return SimpleNamespace(data={"status": "not_found"})
                        if row["status"] != "in_progress":
                            return SimpleNamespace(data={"status": "session_closed"})
                        questions = row.get("questions")
                        if not isinstance(questions, list):
                            return SimpleNamespace(data={"status": "invalid_session_data"})

                        question_count = row.get("question_count")
                        if (
                            not isinstance(question_count, int)
                            or isinstance(question_count, bool)
                            or question_count < 1
                            or question_count > 15
                            or question_count != len(questions)
                        ):
                            return SimpleNamespace(data={"status": "invalid_session_data"})

                        if index < 0 or index >= len(questions):
                            return SimpleNamespace(data={"status": "invalid_question"})

                        question = questions[index]
                        if (
                            not isinstance(question, dict)
                            or not isinstance(question.get("text"), str)
                            or not question["text"].strip()
                        ):
                            return SimpleNamespace(data={"status": "invalid_session_data"})

                        transcript = row.get("transcript")
                        if transcript is None:
                            transcript = {}
                        if not isinstance(transcript, dict):
                            return SimpleNamespace(data={"status": "invalid_session_data"})

                        answers = transcript.get("answers", {})
                        if not isinstance(answers, dict):
                            return SimpleNamespace(data={"status": "invalid_session_data"})

                        if str(index) in answers:
                            return SimpleNamespace(data={"status": "already_answered"})

                        key = (sid, index)
                        existing_claim = db.claims.get(key)
                        if (
                            existing_claim is not None
                            and existing_claim[2] < datetime.now(timezone.utc) - timedelta(minutes=15)
                        ):
                            db.claims.pop(key, None)

                        if key in db.claims:
                            return SimpleNamespace(data={"status": "already_submitting"})

                        db.claims[key] = (owner, token, datetime.now(timezone.utc))
                        return SimpleNamespace(data={
                            "status": "claimed",
                            "role": row["target_role"],
                            "question": question["text"],
                            "hint": question.get("hint"),
                        })

                    if name == "finalize_interview_answer":
                        owner = params["p_user_id"]
                        sid = params["p_session_id"]
                        index = params["p_question_index"]
                        token = params["p_claim_token"]
                        row = next(
                            (r for r in db.tables.get("interview_sessions", [])
                             if r["id"] == sid and r["user_id"] == owner),
                            None,
                        )
                        if row is None:
                            return SimpleNamespace(data={"status": "not_found"})
                        if row["status"] != "in_progress":
                            return SimpleNamespace(data={"status": "session_closed"})
                        claim = db.claims.get((sid, index))

                        if db.expire_claim_before_finalize and claim is not None:
                            claim = (
                                claim[0],
                                claim[1],
                                datetime.now(timezone.utc) - timedelta(minutes=16),
                            )
                            db.claims[(sid, index)] = claim

                        if (
                            claim is None
                            or claim[0] != owner
                            or claim[1] != token
                            or claim[2] < datetime.now(timezone.utc) - timedelta(minutes=15)
                        ):
                            return SimpleNamespace(data={"status": "claim_expired"})

                        transcript = row.get("transcript")
                        transcript = dict(transcript) if isinstance(transcript, dict) else {}
                        answers = transcript.get("answers")
                        answers = dict(answers) if isinstance(answers, dict) else {}
                        if str(index) in answers:
                            db.claims.pop((sid, index), None)
                            return SimpleNamespace(data={"status": "already_answered"})

                        now = datetime.now(timezone.utc).isoformat()
                        answers[str(index)] = {
                            "answer": params["p_answer"],
                            "evaluation": params["p_evaluation"],
                            "answered_at": now,
                        }
                        transcript["answers"] = answers
                        row["transcript"] = transcript
                        scores = [item["evaluation"]["score"] for item in answers.values()]
                        completed = len(answers) >= row["question_count"]
                        row["overall_score"] = (
                            round(sum(scores) / len(scores), 1) if completed else None
                        )
                        row["status"] = "completed" if completed else "in_progress"
                        row["completed_at"] = now if completed else None
                        row["updated_at"] = now
                        db.claims.pop((sid, index), None)
                        return SimpleNamespace(data={
                            "status": "saved",
                            "answered_count": len(answers),
                            "question_count": row["question_count"],
                            "overall_score": row["overall_score"],
                            "completed": completed,
                        })

                    if name == "release_interview_answer_claim":
                        key = (params["p_session_id"], params["p_question_index"])
                        claim = db.claims.get(key)
                        if claim is not None and claim[:2] == (
                            params["p_user_id"], params["p_claim_token"]
                        ):
                            db.claims.pop(key, None)
                            return SimpleNamespace(data=True)
                        return SimpleNamespace(data=False)

                    if name == "delete_interview_session_if_in_progress":
                        sid = params["p_session_id"]
                        owner = params["p_user_id"]
                        row = next(
                            (r for r in db.tables.get("interview_sessions", [])
                             if r["id"] == sid and r["user_id"] == owner),
                            None,
                        )
                        if row is None:
                            return SimpleNamespace(data={"status": "not_found"})
                        if row.get("status") == "completed":
                            return SimpleNamespace(data={"status": "completed"})
                        if row.get("status") != "in_progress":
                            return SimpleNamespace(data={"status": "conflict"})
                        db.tables["interview_sessions"] = [
                            r for r in db.tables.get("interview_sessions", [])
                            if not (r["id"] == sid and r["user_id"] == owner)
                        ]
                        return SimpleNamespace(data={"status": "deleted"})

                    raise AssertionError(f"Unexpected RPC: {name}")

        return Call()


class FakeAi:
    """Stands in for the provider-neutral client. Records what it was asked."""

    def __init__(self):
        self.calls = []
        self.error = None
        self.delay = 0.0

    def generate_json(self, *, system, user, schema, parse, temperature, max_output_tokens, feature=None, operation=None):
        self.calls.append({"system": system, "user": user})
        if self.delay:
            threading.Event().wait(self.delay)
        if self.error:
            raise self.error

        if "score" in schema.get("properties", {}):
            return parse({
                "score": 7,
                "strengths": ["Clear explanation"],
                "gaps": ["Add a concrete example"],
                "improved_answer": "A clearer answer with a practical example.",
                "honesty_note": "",
            })

        count = int(user.split("exactly ")[1].split(" ")[0])
        return parse({"questions": [
            {"text": f"Question {i}?", "category": "technical" if i % 2 else "hr",
             "difficulty": "easy", "hint": SECRET_HINT} for i in range(count)
        ]})


@pytest.fixture
def env():
    db, ai = FakeDb(), FakeAi()
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_ai_client] = lambda: ai
    yield SimpleNamespace(db=db, ai=ai)
    app.dependency_overrides.pop(get_db, None)
    app.dependency_overrides.pop(get_ai_client, None)


@pytest.fixture
def api(make_token):
    def call(method, path, user=USER_A, json=None):
        headers = {"Authorization": f"Bearer {make_token(sub=user)}"} if user else {}
        return TestClient(app).request(method, path, json=json, headers=headers)
    return call


def create(api, user=USER_A, **body):
    body.setdefault("role", "Data Analyst")
    return api("POST", "/api/interview/sessions", user, body)


# ---------- authentication ----------

@pytest.mark.parametrize("method,path", [
    ("POST", "/api/interview/sessions"),
    ("GET", "/api/interview/sessions"),
    ("GET", f"/api/interview/sessions/{uuid.uuid4()}"),
])
def test_every_endpoint_requires_authentication(env, api, method, path):
    response = api(method, path, user=None, json={"role": "Analyst"} if method == "POST" else None)
    assert response.status_code == 401
    assert env.ai.calls == [] and env.db.usage == []


# ---------- validation ----------

@pytest.mark.parametrize("body", [
    {}, {"role": ""}, {"role": "a"}, {"role": "   "}, {"role": "​​​"},
    {"role": "x" * 101}, {"role": 5},
    {"role": "Analyst", "level": "senior"}, {"role": "Analyst", "focus": "poetry"},
    {"role": "Analyst", "count": 4}, {"role": "Analyst", "count": 16},
    {"role": "Analyst", "count": "many"}, {"role": "Analyst", "count": None},
    {"role": "Analyst", "resume_id": "not-a-uuid"},
    {"role": "Analyst", "interview_type": "weird"},
    {"role": "Analyst", "difficulty": "impossible"},
    {"role": "Analyst", "job_description": "x" * 3501},
])
def test_invalid_input_is_rejected_before_any_cost(env, api, body):
    response = api("POST", "/api/interview/sessions", USER_A, body)
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"
    assert env.ai.calls == [] and env.db.usage == [] and env.db.sessions() == []


def test_validation_errors_never_echo_submitted_values(env, api):
    response = api("POST", "/api/interview/sessions", USER_A, {"role": "x", "count": ROLE_MARK})
    assert ROLE_MARK not in response.text


@pytest.mark.parametrize("path", ["/api/interview/sessions?limit=0", "/api/interview/sessions?limit=101"])
def test_list_limit_is_bounded(env, api, path):
    assert api("GET", path).status_code == 422


# ---------- create ----------

def test_create_returns_a_summary_without_hints_or_user_id(env, api):
    response = create(api, level="intern", focus="technical", count=6)
    assert response.status_code == 201
    body = response.json()
    assert body["role"] == "Data Analyst" and body["level"] == "intern"
    assert body["focus"] == "technical" and body["question_count"] == 6
    assert body["status"] == "in_progress" and body["resume_id"] is None
    assert "user_id" not in body and "questions" not in body
    assert SECRET_HINT not in response.text
    assert response.headers["cache-control"] == "private, no-store"


def test_stored_row_belongs_to_the_token_user_even_if_the_body_claims_another(env, api):
    create(api, user_id=USER_B, count=5)
    (row,) = env.db.sessions()
    assert row["user_id"] == USER_A
    assert len(row["questions"]) == 5
    assert row["questions"][0]["hint"] == SECRET_HINT  # stored for later feedback


def test_role_is_cleaned_before_it_is_stored_and_sent(env, api):
    create(api, role="  Data​ Analyst\x00 ")
    assert env.db.sessions()[0]["target_role"] == "Data Analyst"
    assert "Data Analyst" in env.ai.calls[0]["user"]


def test_ai_is_asked_for_the_requested_shape(env, api):
    create(api, level="junior", focus="hr", count=7)
    prompt = env.ai.calls[0]["user"]
    assert "exactly 7" in prompt.lower()
    assert "junior" in prompt.lower()
    assert "hr" in prompt.lower()
    # new structured prompt includes interview type/difficulty/focus areas
    assert "interview type" in prompt.lower()
    assert "difficulty" in prompt.lower()


def test_default_options(env, api):
    body = create(api).json()
    # defaults: fresher, mixed, 10 questions (balanced interview)
    assert body["level"] == "fresher"
    assert body["focus"] == "mixed"
    assert body["question_count"] == 10
    assert body["difficulty"] == "balanced"
    assert body["interview_type"] == "mixed"



def test_create_reserves_exactly_one_generation_unit(env, api):
    create(api)
    assert env.db.used(USER_A) == 1


@pytest.mark.parametrize("plan", ["free", "premium"])
def test_create_reads_the_profile_plan_once_per_request(env, api, plan):
    env.db.plan(USER_A, plan)
    response = create(api, count=5)
    assert response.status_code == 201
    assert env.db.table_calls.count("profiles") == 1
    assert env.db.used(USER_A) == 1


def test_create_quota_exhaustion_still_uses_the_single_plan_lookup(env, api):
    env.db.usage.extend((i, USER_A, "interview_generate") for i in range(1, 6))
    env.db.next_usage = 6
    response = create(api, count=5)
    assert response.status_code == 429
    assert response.json()["error"]["code"] == "daily_limit_reached"
    assert env.ai.calls == [] and env.db.sessions() == []
    assert env.db.table_calls.count("profiles") == 1


def test_create_other_users_resume_is_rejected_with_one_plan_lookup(env, api):
    theirs = env.db.resume(USER_B)
    response = create(api, resume_id=theirs)
    assert response.status_code == 404
    assert env.ai.calls == [] and env.db.usage == [] and env.db.sessions() == []
    assert env.db.table_calls.count("profiles") == 1


# ---------- resume ownership ----------

def test_own_resume_is_used_and_linked(env, api):
    rid = env.db.resume(USER_A)
    response = create(api, resume_id=rid)
    assert response.status_code == 201 and response.json()["resume_id"] == rid
    assert RESUME_MARK in env.ai.calls[0]["user"]
    assert RESUME_MARK not in response.text


def test_another_users_resume_looks_exactly_like_a_missing_one(env, api):
    theirs = env.db.resume(USER_B)
    other = create(api, resume_id=theirs)
    missing = create(api, resume_id=str(uuid.uuid4()))
    assert other.status_code == missing.status_code == 404
    assert other.json() == missing.json()
    assert env.ai.calls == [] and env.db.usage == [] and env.db.sessions() == []


@pytest.mark.parametrize("resume_owner", [USER_B, None])
def test_session_rpc_rejects_resume_not_owned_by_user(env, resume_owner):
    resume_id = str(uuid.uuid4())
    if resume_owner is not None:
        env.db.resume(resume_owner)
        resume_id = env.db.tables["resume_runs"][-1]["id"]

    params = {
        "p_user_id": USER_A,
        "p_target_role": "Data Analyst",
        "p_level": "fresher",
        "p_focus": "mixed",
        "p_resume_id": resume_id,
        "p_question_count": 2,
        "p_questions": [],
    }

    with pytest.raises(RuntimeError, match="Resume not found"):
        env.db.rpc("create_interview_session_with_limit", params).execute()

    assert env.db.sessions() == []


# ---------- limits ----------

def test_session_cap_stops_the_request_before_any_cost(env, api):
    for _ in range(20):
        env.db.seed_session(USER_A)
    response = create(api)
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "interview_limit_reached"
    assert "20" in response.json()["error"]["message"]
    assert env.ai.calls == [] and env.db.usage == []


def test_other_users_sessions_do_not_count_toward_my_cap(env, api):
    for _ in range(20):
        env.db.seed_session(USER_B)
    assert create(api).status_code == 201


def test_premium_cap_is_higher(env, api):
    env.db.plan(USER_A, "premium")
    for _ in range(21):
        env.db.seed_session(USER_A)
    assert create(api).status_code == 201


def test_free_daily_generation_limit(env, api):
    for _ in range(5):
        assert create(api).status_code == 201
    response = create(api)
    assert response.status_code == 429
    assert response.json()["error"]["code"] == "daily_limit_reached"
    assert len(env.ai.calls) == 5 and len(env.db.sessions()) == 5


def test_premium_daily_generation_limit(env, api):
    env.db.plan(USER_A, "premium")
    assert all(create(api).status_code == 201 for _ in range(10))
    assert create(api).status_code == 429


def test_daily_limits_are_per_user(env, api):
    for _ in range(5):
        create(api)
    assert create(api, user=USER_B).status_code == 201


def test_parallel_creates_never_exceed_the_daily_limit(env, api):
    env.ai.delay = 0.05
    codes = []

    def go():
        codes.append(create(api).status_code)

    threads = [threading.Thread(target=go) for _ in range(14)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert codes.count(201) == 5 and codes.count(429) == 9
    assert len(env.db.sessions()) == 5 and env.db.used(USER_A) == 5


# ---------- error handling ----------

@pytest.mark.parametrize("code,status", [
    ("ai_unavailable", 503), ("ai_rate_limited", 503), ("ai_busy", 503), ("ai_bad_output", 502)])
def test_ai_failures_map_to_safe_errors_and_cost_nothing(env, api, code, status):
    env.ai.error = AiError(code, "http_500 secret details")
    response = create(api)
    assert response.status_code == status and response.json()["error"]["code"] == code
    assert "secret" not in response.text
    assert env.db.sessions() == [] and env.db.used(USER_A) == 0


def test_database_failure_on_save_returns_the_quota(env, api):
    original_rpc = env.db.rpc

    def failing_rpc(name, params):
        if name == "create_interview_session_with_limit":
            class Boom:
                def execute(_self):
                    raise RuntimeError("secret database internals")
            return Boom()
        return original_rpc(name, params)

    env.db.rpc = failing_rpc
    response = create(api)
    assert response.status_code == 503 and response.json()["error"]["code"] == "database_error"
    assert "secret" not in response.text
    assert env.db.used(USER_A) == 0 and env.db.sessions() == []


def test_usage_database_failure_makes_no_ai_call(env, api):
    env.db.fail_rpc = True
    response = create(api)
    assert response.status_code == 503 and "secret" not in response.text
    assert env.ai.calls == []


def test_database_failure_before_generation_makes_no_ai_call(env, api):
    env.db.fail_table = "profiles"
    response = create(api)
    assert response.status_code == 503 and "secret" not in response.text
    assert env.ai.calls == [] and env.db.usage == []


def test_without_a_connected_provider_the_app_degrades_safely(env, api):
    app.dependency_overrides.pop(get_ai_client)
    get_ai_client.cache_clear()
    response = create(api)
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "ai_unavailable"
    assert env.db.sessions() == [] and env.db.used(USER_A) == 0
    get_ai_client.cache_clear()


# ---------- list ----------

def test_list_is_empty_for_a_new_user(env, api):
    response = api("GET", "/api/interview/sessions")
    assert response.status_code == 200 and response.json() == {"items": []}
    assert response.headers["cache-control"] == "private, no-store"


def test_list_shows_only_my_sessions_newest_first_without_questions(env, api):
    env.db.seed_session(USER_A, target_role="Old", created_at="2026-01-01T00:00:00+00:00")
    env.db.seed_session(USER_A, target_role="New", created_at="2026-02-01T00:00:00+00:00")
    env.db.seed_session(USER_B, target_role="Theirs")
    items = api("GET", "/api/interview/sessions").json()["items"]
    assert [i["role"] for i in items] == ["New", "Old"]
    assert all("questions" not in i and "user_id" not in i for i in items)
    assert "Theirs" not in str(items) and SECRET_HINT not in str(items)


def test_list_respects_limit(env, api):
    for _ in range(4):
        env.db.seed_session(USER_A)
    assert len(api("GET", "/api/interview/sessions?limit=2").json()["items"]) == 2


def test_list_database_error_is_generic(env, api):
    env.db.fail_table = "interview_sessions"
    response = api("GET", "/api/interview/sessions")
    assert response.status_code == 503 and "secret" not in response.text


# ---------- read one ----------

def test_read_returns_questions_without_hints_before_answering(env, api):
    row = env.db.seed_session(USER_A)
    response = api("GET", f"/api/interview/sessions/{row['id']}")
    body = response.json()
    assert response.status_code == 200 and body["answers"] == []
    assert [q["text"] for q in body["questions"]] == ["What is SQL?", "Why this role?"]
    assert all(q["hint"] is None for q in body["questions"])
    assert SECRET_HINT not in response.text and "user_id" not in body
    assert response.headers["cache-control"] == "private, no-store"


def test_hint_and_feedback_appear_only_for_answered_questions(env, api):
    row = env.db.seed_session(USER_A, transcript={"answers": {"0": {
        "answer": ANSWER_MARK, "answered_at": "2026-01-01T00:00:00+00:00",
        "evaluation": {"score": 6, "strengths": ["Clear"], "gaps": ["Add example"],
                       "improved_answer": "Better.", "honesty_note": ""}}}})
    body = api("GET", f"/api/interview/sessions/{row['id']}").json()
    assert body["questions"][0]["hint"] == SECRET_HINT and body["questions"][1]["hint"] is None
    assert body["answers"][0]["index"] == 0 and body["answers"][0]["evaluation"]["score"] == 6


def test_malformed_stored_data_never_causes_a_500(env, api):
    row = env.db.seed_session(USER_A, transcript={"answers": {"x": 1, "0": {"answer": 5}, "1": "bad"}},
                              questions=[{"text": "ok?", "category": "hr", "difficulty": "easy"}, "junk", None])
    response = api("GET", f"/api/interview/sessions/{row['id']}")
    assert response.status_code == 200
    assert len(response.json()["questions"]) == 1 and response.json()["answers"] == []


@pytest.mark.parametrize("transcript", [None, [], "text", {"answers": []}, {"answers": None}])
def test_odd_transcripts_read_as_no_answers(env, api, transcript):
    row = env.db.seed_session(USER_A, transcript=transcript)
    assert api("GET", f"/api/interview/sessions/{row['id']}").json()["answers"] == []


def test_another_users_session_looks_exactly_like_a_missing_one(env, api):
    theirs = env.db.seed_session(USER_B)
    other = api("GET", f"/api/interview/sessions/{theirs['id']}")
    missing = api("GET", f"/api/interview/sessions/{uuid.uuid4()}")
    assert other.status_code == missing.status_code == 404
    assert other.json() == missing.json()
    assert SECRET_HINT not in other.text


def test_non_uuid_session_ids_do_not_match(env, api):
    assert api("GET", "/api/interview/sessions/not-a-uuid").status_code == 404


def test_read_database_error_is_generic(env, api):
    env.db.fail_table = "interview_sessions"
    response = api("GET", f"/api/interview/sessions/{uuid.uuid4()}")
    assert response.status_code == 503 and "secret" not in response.text


# ---------- isolation and privacy ----------

def test_two_users_never_see_each_other(env, api):
    a = create(api, user=USER_A, role=f"{ROLE_MARK} A").json()["id"]
    b = create(api, user=USER_B, role="Other role").json()["id"]
    assert [i["id"] for i in api("GET", "/api/interview/sessions", USER_A).json()["items"]] == [a]
    assert [i["id"] for i in api("GET", "/api/interview/sessions", USER_B).json()["items"]] == [b]
    assert api("GET", f"/api/interview/sessions/{a}", USER_B).status_code == 404
    assert api("GET", f"/api/interview/sessions/{b}", USER_A).status_code == 404


def test_nothing_sensitive_is_logged(env, api, caplog):
    caplog.set_level(logging.DEBUG)
    rid = env.db.resume(USER_A)
    created = create(api, role=f"{ROLE_MARK} Analyst", resume_id=rid)
    api("GET", f"/api/interview/sessions/{created.json()['id']}")
    api("GET", "/api/interview/sessions")
    env.ai.error = AiError("ai_unavailable", "x")
    create(api, role=f"{ROLE_MARK} again")
    for secret in (ROLE_MARK, RESUME_MARK, SECRET_HINT):
        assert secret not in caplog.text


# ---------- answer evaluation ----------

def submit(api, session_id, index=0, answer=ANSWER_MARK, user=USER_A):
    return api(
        "POST",
        f"/api/interview/sessions/{session_id}/answers",
        user=user,
        json={"question_index": index, "answer": answer},
    )


def test_submit_answer_returns_evaluation_and_persists_it(env, api):
    row = env.db.seed_session(USER_A)
    response = submit(api, row["id"])

    assert response.status_code == 200
    body = response.json()
    assert body["index"] == 0
    assert body["answer"] == ANSWER_MARK
    assert body["evaluation"]["score"] == 7
    assert body["evaluation"]["strengths"] == ["Clear explanation"]
    assert body["status"] == "in_progress"
    assert body["answered_count"] == 1
    assert body["question_count"] == 2
    assert body["overall_score"] is None
    assert response.headers["cache-control"] == "private, no-store"

    stored = api("GET", f"/api/interview/sessions/{row['id']}").json()
    assert stored["answers"][0]["answer"] == ANSWER_MARK
    assert stored["answers"][0]["evaluation"]["score"] == 7
    assert stored["questions"][0]["hint"] == SECRET_HINT
    assert stored["questions"][1]["hint"] is None
    assert env.db.used(USER_A, "interview_evaluate") == 1


def test_submit_answer_reads_plan_once_and_keeps_single_category_lookup(env, api):
    row = env.db.seed_session(USER_A)
    response = submit(api, row["id"])
    assert response.status_code == 200
    assert env.db.table_calls.count("profiles") == 1
    # claim/finalize RPCs are not table reads; only the category fallback reads
    # the session row once because claim_interview_answer does not return it.
    assert env.db.table_calls.count("interview_sessions") == 1
    assert env.db.used(USER_A, "interview_evaluate") == 1


def test_final_answer_completes_session_and_calculates_score(env, api):
    row = env.db.seed_session(USER_A)

    first = submit(api, row["id"], index=0)
    second = submit(api, row["id"], index=1, answer="My second answer.")

    assert first.status_code == second.status_code == 200
    body = second.json()
    assert body["status"] == "completed"
    assert body["answered_count"] == 2
    assert body["overall_score"] == 7

    stored = api("GET", f"/api/interview/sessions/{row['id']}").json()
    assert stored["status"] == "completed"
    assert stored["overall_score"] == 7
    assert stored["completed_at"] is not None
    assert len(stored["answers"]) == 2
    assert all(q["hint"] == SECRET_HINT for q in stored["questions"])


@pytest.mark.parametrize("body", [
    {"question_index": -1, "answer": "Valid answer"},
    {"question_index": 0, "answer": ""},
    {"question_index": 0, "answer": "   "},
    {"question_index": 0, "answer": "x" * 2001},
    {"question_index": "invalid", "answer": "Valid answer"},
    {"question_index": 0, "answer": 123},
])
def test_invalid_answer_is_rejected_before_claim_or_ai(env, api, body):
    row = env.db.seed_session(USER_A)
    response = api(
        "POST", f"/api/interview/sessions/{row['id']}/answers", json=body
    )
    assert response.status_code == 422
    assert env.ai.calls == []
    assert env.db.used(USER_A, "interview_evaluate") == 0
    assert env.db.claims == {}


@pytest.mark.parametrize("overrides", [
    {"questions": None},
    {"question_count": None},
    {"question_count": 1},
    {"questions": [{"text": "   "}, {"text": "Second question"}]},
    {"transcript": []},
    {"transcript": {"answers": []}},
])
def test_malformed_session_data_is_rejected_before_ai(env, api, overrides):
    row = env.db.seed_session(USER_A, **overrides)

    response = submit(api, row["id"])

    assert response.status_code == 503
    assert env.ai.calls == []
    assert env.db.used(USER_A, "interview_evaluate") == 0
    assert env.db.claims == {}


def test_stale_claim_is_replaced_before_submission(env, api):
    row = env.db.seed_session(USER_A)
    env.db.claims[(row["id"], 0)] = (
        USER_A,
        str(uuid.uuid4()),
        datetime.now(timezone.utc) - timedelta(minutes=16),
    )

    response = submit(api, row["id"])

    assert response.status_code == 200
    assert len(env.ai.calls) == 1
    assert env.db.used(USER_A, "interview_evaluate") == 1
    assert env.db.claims == {}


def test_invalid_question_index_is_rejected_without_ai(env, api):
    row = env.db.seed_session(USER_A)
    response = submit(api, row["id"], index=99)
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "invalid_question"
    assert env.ai.calls == [] and env.db.claims == {}


def test_duplicate_answer_is_rejected_without_second_evaluation(env, api):
    row = env.db.seed_session(USER_A)
    first = submit(api, row["id"])
    second = submit(api, row["id"])

    assert first.status_code == 200
    assert second.status_code == 409
    assert second.json()["error"]["code"] == "already_answered"
    assert len(env.ai.calls) == 1
    assert env.db.used(USER_A, "interview_evaluate") == 1


def test_another_users_session_cannot_be_submitted(env, api):
    theirs = env.db.seed_session(USER_B)
    response = submit(api, theirs["id"], user=USER_A)
    missing = submit(api, str(uuid.uuid4()), user=USER_A)

    assert response.status_code == missing.status_code == 404
    assert response.json() == missing.json()
    assert env.ai.calls == []
    assert env.db.used(USER_A, "interview_evaluate") == 0


def test_completed_session_rejects_further_answers(env, api):
    row = env.db.seed_session(
        USER_A,
        status="completed",
        transcript={"answers": {"0": {"answer": "Done"}}},
    )
    response = submit(api, row["id"], index=1)
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "session_completed"
    assert env.ai.calls == []


def test_evaluation_quota_exhaustion_releases_claim(env, api):
    row = env.db.seed_session(USER_A)
    env.db.usage.extend(
        (i, USER_A, "interview_evaluate") for i in range(1, 21)
    )

    response = submit(api, row["id"])

    assert response.status_code == 429
    assert response.json()["error"]["code"] == "daily_limit_reached"
    assert env.ai.calls == []
    assert env.db.claims == {}
    assert len(env.db.usage) == 20


def test_ai_failure_releases_quota_and_claim(env, api):
    row = env.db.seed_session(USER_A)
    env.ai.error = AiError("ai_unavailable", "private provider detail")

    response = submit(api, row["id"])

    assert response.status_code == 503
    assert "private provider detail" not in response.text
    assert env.db.used(USER_A, "interview_evaluate") == 0
    assert env.db.claims == {}
    assert api("GET", f"/api/interview/sessions/{row['id']}").json()["answers"] == []


def test_expired_claim_cannot_finalize_answer(env, api):
    row = env.db.seed_session(USER_A)
    env.db.expire_claim_before_finalize = True

    response = submit(api, row["id"])

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "answer_claim_expired"
    assert len(env.ai.calls) == 1
    assert env.db.used(USER_A, "interview_evaluate") == 0
    assert env.db.claims == {}
    stored = api("GET", f"/api/interview/sessions/{row['id']}").json()
    assert stored["answers"] == []
    assert stored["status"] == "in_progress"


def test_parallel_submissions_cannot_evaluate_same_question_twice(env, api):
    from concurrent.futures import ThreadPoolExecutor

    row = env.db.seed_session(USER_A)
    env.ai.delay = 0.2

    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [
            pool.submit(submit, api, row["id"], 0, f"Concurrent answer {i}")
            for i in range(2)
        ]
        responses = [future.result() for future in futures]

    assert sorted(response.status_code for response in responses) == [200, 409]
    assert len(env.ai.calls) == 1
    assert env.db.used(USER_A, "interview_evaluate") == 1
    assert len(api("GET", f"/api/interview/sessions/{row['id']}").json()["answers"]) == 1


def test_answer_content_is_not_logged(env, api, caplog):
    caplog.set_level(logging.DEBUG)
    row = env.db.seed_session(USER_A)
    submit(api, row["id"], answer=ANSWER_MARK)

    assert ANSWER_MARK not in caplog.text
    assert SECRET_HINT not in caplog.text

def test_create_session_persists_transcript_atomically(env, api):
    response = create(api, count=5)
    assert response.status_code == 201
    body = response.json()
    rows = env.db.sessions(USER_A)
    assert len(rows) == 1
    row = rows[0]
    assert row["id"] == body["id"]
    assert row["transcript"] == {
        "settings": {
            "experience_level": "fresher",
            "interview_type": "mixed",
            "difficulty": "balanced",
            "focus_areas": [],
            "has_job_description": False,
        },
        "answers": {},
    }


def test_create_session_limit_behavior_with_transcript_payload(env, api):
    ok = create(api, count=5)
    assert ok.status_code == 201
    assert env.db.sessions(USER_A)[-1]["transcript"]["answers"] == {}

    # Fill remaining cap directly (avoids rate-limit noise).
    for i in range(19):
        env.db.seed_session(USER_A, target_role=f"Role {i}")

    denied = create(api)
    assert denied.status_code == 409
    assert denied.json()["error"]["code"] == "interview_limit_reached"
    assert len(env.db.sessions(USER_A)) == 20


def test_create_session_rpc_failure_does_not_create_duplicate_or_retry(env, api):
    calls = []
    original_rpc = env.db.rpc

    def counting_rpc(name, params):
        if name == "create_interview_session_with_limit":
            calls.append(dict(params))
        return original_rpc(name, params)

    env.db.rpc = counting_rpc
    env.db.fail_rpc = True
    env.db.fail_rpc_name = "create_interview_session_with_limit"

    response = create(api, count=5)

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "database_error"
    assert env.db.sessions(USER_A) == []
    assert env.db.used(USER_A, "interview_generate") == 0
    assert len(calls) == 1
    assert "p_transcript" in calls[0]


def test_create_session_transcript_update_failure_is_not_swallowed(env, api):
    calls = []

    def fail_after_insert(db, params, row):
        calls.append(row["id"])
        # Simulate DB function raising after insert/update failure; in real SQL this rolls back.
        # The store must not swallow or retry.
        raise RuntimeError("secret transcript update failure")

    env.db.fail_rpc_after = {"create_interview_session_with_limit": fail_after_insert}

    response = create(api, count=5)

    assert response.status_code == 503
    assert response.json()["error"]["code"] == "database_error"
    assert env.db.used(USER_A, "interview_generate") == 0
    # No retry: hook ran only once.
    assert len(calls) == 1


def test_delete_session_endpoint_cancels_in_progress_session(env, api):
    session = env.db.seed_session(USER_A, status="in_progress")

    response = api("DELETE", f"/api/interview/sessions/{session['id']}", USER_A)

    assert response.status_code == 200
    assert response.json() == {"deleted": True, "id": session["id"]}
    assert env.db.sessions(USER_A) == []


def test_delete_session_endpoint_rejects_completed_session(env, api):
    session = env.db.seed_session(USER_A, status="completed")

    response = api("DELETE", f"/api/interview/sessions/{session['id']}", USER_A)

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "conflict"
    assert len(env.db.sessions(USER_A)) == 1


def test_delete_session_endpoint_returns_404_for_other_users_session(env, api):
    session = env.db.seed_session(USER_B, status="in_progress")

    response = api("DELETE", f"/api/interview/sessions/{session['id']}", USER_A)

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"
    assert len(env.db.sessions(USER_B)) == 1


def test_delete_session_atomic_rpc_blocks_completed_race(env, api):
    # Simulate completion happening atomically inside DB function decision window:
    # the fake RPC returns completed status, so endpoint must not delete.
    session = env.db.seed_session(USER_A, status="in_progress")
    original_rpc = env.db.rpc

    def race_rpc(name, params):
        if name == "delete_interview_session_if_in_progress":
            return type("Call", (), {"execute": lambda self: SimpleNamespace(data={"status": "completed"})})()
        return original_rpc(name, params)

    env.db.rpc = race_rpc
    response = api("DELETE", f"/api/interview/sessions/{session['id']}", USER_A)

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "conflict"
