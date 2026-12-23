"""Tests for GET /api/resume (list) and GET /api/resume/{id} (read)."""

import logging
from io import BytesIO
import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from pypdf import PdfReader
from docx import Document
from fastapi.testclient import TestClient

from app.config import get_settings
from app.ai.client import AiError
from app.ai.deps import get_ai_client
from app.ai.schemas import ImprovedResume, ResumeAnalysis
from app.db import get_db
from app.main import create_app

try:  # Works whether or not tests/ is a package.
    from tests.test_resume_upload import AUTH, GOOD_DOCX, GOOD_PDF, MARKER, SAMPLE_LINES, make_client, make_pdf, post  # noqa: F401
except ImportError:
    from test_resume_upload import AUTH, GOOD_DOCX, GOOD_PDF, MARKER, SAMPLE_LINES, make_client, make_pdf, post  # noqa: F401

LIST_URL = "/api/resume"
SUMMARY_KEYS = {"id", "original_filename", "file_type", "page_count", "status", "created_at"}
A = {**AUTH, "X-Test-User": "user-a"}
B = {**AUTH, "X-Test-User": "user-b"}


class Query:
    def __init__(self, db, table):
        self.db = db
        self.table = table
        self.columns = None
        self.filters = []
        self.order_by = None
        self.max_rows = None
        self.operation = "select"

    def insert(self, row):
        self.new_row = dict(row)
        self.operation = "insert"
        return self

    def delete(self):
        self.operation = "delete"
        return self

    def update(self, values):
        self.operation = "update"
        self.updated_values = dict(values)
        return self

    def select(self, columns):
        self.columns = columns.split(",")
        return self

    def eq(self, column, value):
        self.filters.append((column, value))
        return self

    def order(self, column, desc=False):
        self.order_by = (column, desc)
        return self

    def limit(self, n):
        self.max_rows = n
        return self

    def execute(self):
        self.db.queries.append(self)

        if self.db.fail:
            raise RuntimeError(f"query failed ({MARKER})")

        if self.table == "profiles":
            user_id = dict(self.filters).get("id")
            plan = self.db.plans.get(user_id)
            return SimpleNamespace(data=[{"plan": plan}] if plan else [])

        if self.operation == "insert":
            row = {
                "id": str(uuid.uuid4()),
                "created_at": self.db.next_timestamp(),
                **self.new_row,
            }
            self.db.rows.append(row)
            return SimpleNamespace(data=[row])

        matches = [
            row for row in self.db.rows
            if all(row.get(key) == value for key, value in self.filters)
        ]

        if self.operation == "delete":
            for row in matches:
                self.db.rows.remove(row)

        if self.operation == "update":
            for row in matches:
                row.update(self.updated_values)

        if self.order_by:
            matches.sort(
                key=lambda row: row[self.order_by[0]],
                reverse=self.order_by[1],
            )

        if self.max_rows is not None:
            matches = matches[:self.max_rows]

        if self.columns:
            matches = [
                {key: row[key] for key in self.columns if key in row}
                for row in matches
            ]

        return SimpleNamespace(data=matches)


class RPC:
    def __init__(self, db, args, name="create_resume_run_with_limit"):
        self.db = db
        self.args = args
        self.name = name

    def execute(self):
        if self.name == "reserve_ai_usage":
            user_id = self.args["p_user_id"]
            kind = self.args["p_kind"]
            used = sum(
                1 for item in self.db.usage
                if item[1] == user_id and item[2] == kind
            )
            limit = self.args["p_limit"]
            if used >= limit:
                return SimpleNamespace(data={
                    "reserved": False, "limit": limit, "used": used,
                    "resets_at": "2026-12-17T00:00:00+05:30",
                })
            rid = self.db.next_usage
            self.db.next_usage += 1
            self.db.usage.append((rid, user_id, kind))
            return SimpleNamespace(data={
                "reserved": True, "id": rid, "limit": limit,
                "used": used + 1,
                "resets_at": "2026-12-17T00:00:00+05:30",
            })

        if self.name == "release_ai_usage":
            before = len(self.db.usage)
            self.db.usage = [
                item for item in self.db.usage
                if not (
                    item[0] == self.args["p_id"]
                    and item[1] == self.args["p_user_id"]
                )
            ]
            return SimpleNamespace(data=len(self.db.usage) < before)

        if self.db.fail:
            raise RuntimeError(f"RPC failed ({MARKER})")

        args = self.args
        user_id = args["p_user_id"]
        plan = self.db.plans.get(user_id, "free")
        storage_limit = 50 if plan == "premium" else 5

        count = sum(row["user_id"] == user_id for row in self.db.rows)
        if count >= storage_limit:
            return SimpleNamespace(
                data={"created": False, "limit": storage_limit}
            )

        row = {
            "id": str(uuid.uuid4()),
            "created_at": self.db.next_timestamp(),
            "user_id": user_id,
            "original_filename": args["p_original_filename"],
            "file_type": args["p_file_type"],
            "page_count": args["p_page_count"],
            "resume_text": args["p_resume_text"],
            "status": "extracted",
        }
        self.db.rows.append(row)
        return SimpleNamespace(
            data={"created": True, "id": row["id"], "limit": storage_limit}
        )


class ReadableFakeDB:
    def __init__(self, fail=False):
        self.rows = []
        self.queries = []
        self.fail = fail
        self._tick = 0
        self.plans = {}
        self.usage = []
        self.next_usage = 1

    def next_timestamp(self):
        self._tick += 1
        return (
            datetime(2026, 12, 13, tzinfo=timezone.utc)
            + timedelta(minutes=self._tick)
        ).isoformat()

    def table(self, name):
        assert name in {"resume_runs", "profiles"}
        return Query(self, name)

    def rpc(self, name, args):
        assert name in {
            "create_resume_run_with_limit",
            "reserve_ai_usage",
            "release_ai_usage",
        }
        return RPC(self, args, name)

    @property
    def reads(self):
        return [
            query for query in self.queries
            if query.operation == "select"
        ]

def upload(client, who, data=GOOD_PDF, name="resume.pdf"):
    response = post(client, data, headers=who, name=name)
    assert response.status_code == 201, response.text
    return response.json()["id"]


@pytest.fixture
def setup(make_client):
    client, db = make_client(db=ReadableFakeDB())
    return client, db


# ---------- unauthenticated ----------


@pytest.fixture
def anonymous():
    """The real auth dependency, with no fake login: only the database is replaced."""
    get_settings.cache_clear()
    app = create_app()
    db = ReadableFakeDB()
    app.dependency_overrides[get_db] = lambda: db
    yield TestClient(app, raise_server_exceptions=False), db
    get_settings.cache_clear()


@pytest.mark.parametrize("path", [LIST_URL, f"{LIST_URL}/{uuid.uuid4()}", f"{LIST_URL}/{uuid.uuid4()}?include_text=true"])
@pytest.mark.parametrize("headers", [{}, {"Authorization": "Basic abc"}, {"Authorization": "Bearer"}, {"Authorization": "Bearer not-a-real-token"}])
def test_reads_require_a_valid_token(anonymous, path, headers):
    client, db = anonymous
    assert client.get(path, headers=headers).status_code == 401
    assert db.reads == []


# ---------- list ----------


def test_empty_list(setup):
    client, _ = setup
    response = client.get(LIST_URL, headers=A)
    assert response.status_code == 200 and response.json() == {"items": []}


def test_list_contains_only_my_resumes_newest_first(setup):
    client, _ = setup
    a1, a2 = upload(client, A), upload(client, A, GOOD_DOCX)
    b1 = upload(client, B)
    mine = client.get(LIST_URL, headers=A).json()["items"]
    theirs = client.get(LIST_URL, headers=B).json()["items"]
    assert [i["id"] for i in mine] == [a2, a1]  # Newest first.
    assert [i["id"] for i in theirs] == [b1]
    assert not {i["id"] for i in mine} & {i["id"] for i in theirs}


def test_list_items_have_only_the_public_fields(setup):
    client, db = setup
    upload(client, A, name="Sample_Candidate_Resume.pdf")
    response = client.get(LIST_URL, headers=A)
    item = response.json()["items"][0]
    assert set(item) == SUMMARY_KEYS
    assert item["original_filename"] == "Sample_Candidate_Resume.pdf"
    assert item["file_type"] == "pdf" and item["page_count"] == 1 and item["status"] == "extracted"
    assert "user" not in response.text and "resume_text" not in response.text and "Asha Rao" not in response.text


def test_list_query_never_loads_resume_text_or_owner_id(setup):
    client, db = setup
    upload(client, A)
    client.get(LIST_URL, headers=A)
    columns = db.reads[-1].columns
    assert "resume_text" not in columns and "user_id" not in columns


def test_list_query_is_filtered_by_the_verified_user(setup):
    client, db = setup
    upload(client, B)
    client.get(LIST_URL, headers=A)
    assert ("user_id", "user-a") in db.reads[-1].filters


def test_client_supplied_user_ids_cannot_widen_the_list(setup):
    client, _ = setup
    upload(client, B)
    mine = client.get(LIST_URL + "?user_id=user-b&owner=user-b", headers={**A, "X-User-Id": "user-b"})
    assert mine.status_code == 200 and mine.json() == {"items": []}


def test_list_limit(setup):
    client, _ = setup
    for _ in range(3):
        upload(client, A)
    assert len(client.get(LIST_URL + "?limit=2", headers=A).json()["items"]) == 2
    assert len(client.get(LIST_URL, headers=A).json()["items"]) == 3


@pytest.mark.parametrize("bad", ["0", "-1", "101", "abc", "1.5"])
def test_invalid_limit_is_a_validation_error(setup, bad):
    client, db = setup
    assert client.get(f"{LIST_URL}?limit={bad}", headers=A).status_code == 422
    assert db.reads == []


def test_reads_are_not_cacheable(setup):
    client, _ = setup
    run_id = upload(client, A)
    assert client.get(LIST_URL, headers=A).headers["cache-control"] == "private, no-store"
    assert client.get(f"{LIST_URL}/{run_id}", headers=A).headers["cache-control"] == "private, no-store"


# ---------- read one ----------


def test_owner_can_read_their_resume_without_the_text(setup):
    client, _ = setup
    run_id = upload(client, A)
    response = client.get(f"{LIST_URL}/{run_id}", headers=A)
    assert response.status_code == 200
    body = response.json()
    assert set(body) == SUMMARY_KEYS and body["id"] == run_id  # No "text" key at all.
    assert "Asha Rao" not in response.text and "user" not in response.text


def test_owner_can_ask_for_the_text(setup):
    client, db = setup
    run_id = upload(client, A, make_pdf([[MARKER, *SAMPLE_LINES]]))
    body = client.get(f"{LIST_URL}/{run_id}?include_text=true", headers=A).json()
    assert set(body) == SUMMARY_KEYS | {"text"} and MARKER in body["text"]
    assert "user_id" not in body
    assert db.reads[-1].columns[-1] == "resume_text"


def test_text_is_not_loaded_unless_asked_for(setup):
    client, db = setup
    run_id = upload(client, A)
    client.get(f"{LIST_URL}/{run_id}", headers=A)
    assert "resume_text" not in db.reads[-1].columns


def test_another_users_resume_looks_exactly_like_a_missing_one(setup):
    client, db = setup
    victim_id = upload(client, B, make_pdf([[MARKER, *SAMPLE_LINES]]))
    stolen = client.get(f"{LIST_URL}/{victim_id}", headers=A)
    missing = client.get(f"{LIST_URL}/{uuid.uuid4()}", headers=A)
    assert stolen.status_code == missing.status_code == 404
    assert stolen.json() == missing.json() == {"error": {"code": "not_found", "message": "Resume not found."}}
    assert MARKER not in stolen.text


def test_another_users_text_cannot_be_requested(setup):
    client, _ = setup
    victim_id = upload(client, B, make_pdf([[MARKER, *SAMPLE_LINES]]))
    response = client.get(f"{LIST_URL}/{victim_id}?include_text=true", headers=A)
    assert response.status_code == 404 and MARKER not in response.text


def test_client_supplied_user_id_cannot_unlock_someone_elses_resume(setup):
    client, _ = setup
    victim_id = upload(client, B)
    attack = client.get(f"{LIST_URL}/{victim_id}?user_id=user-b", headers={**A, "X-User-Id": "user-b"})
    assert attack.status_code == 404


def test_read_query_filters_by_both_id_and_verified_user(setup):
    client, db = setup
    run_id = upload(client, A)
    client.get(f"{LIST_URL}/{run_id}", headers=A)
    assert set(db.reads[-1].filters) == {("id", run_id), ("user_id", "user-a")}


def test_each_user_can_read_their_own_resume(setup):
    client, _ = setup
    a_id, b_id = upload(client, A), upload(client, B)
    assert client.get(f"{LIST_URL}/{a_id}", headers=A).status_code == 200
    assert client.get(f"{LIST_URL}/{b_id}", headers=B).status_code == 200
    assert client.get(f"{LIST_URL}/{a_id}", headers=B).status_code == 404
    assert client.get(f"{LIST_URL}/{b_id}", headers=A).status_code == 404


@pytest.mark.parametrize("bad_id", ["not-a-uuid", "1", "upload-1", "' or 1=1 --", "..%2Fupload", "00000000-0000-0000-0000-00000000000g"])
def test_malformed_ids_never_reach_the_database(setup, bad_id):
    client, db = setup
    assert client.get(f"{LIST_URL}/{bad_id}", headers=A).status_code in {404, 422}
    assert db.reads == []


def test_upload_route_still_wins_over_the_read_route(setup):
    client, _ = setup
    assert client.get("/api/resume/upload", headers=A).status_code == 405  # Not treated as an id.
    assert post(client, GOOD_PDF, headers=A).status_code == 201


def test_only_get_is_allowed_on_a_resume(setup):
    client, _ = setup
    run_id = upload(client, A)
    for method in ("put", "patch", "post"):
        assert getattr(client, method)(f"{LIST_URL}/{run_id}", headers=A).status_code == 405


# ---------- failure and privacy ----------


@pytest.mark.parametrize("path", [LIST_URL, f"{LIST_URL}/{uuid.uuid4()}?include_text=true"])
def test_database_errors_are_generic_and_leak_nothing(make_client, caplog, path):
    client, _ = make_client(db=ReadableFakeDB(fail=True))
    with caplog.at_level(logging.DEBUG):
        response = client.get(path, headers=A)
    assert response.status_code == 503
    assert response.json() == {"error": {"code": "database_error", "message": "We couldn't load your resumes. Please try again."}}
    assert MARKER not in response.text and MARKER not in caplog.text


def test_reading_text_never_writes_it_to_the_logs(setup, caplog):
    client, _ = setup
    run_id = upload(client, A, make_pdf([[MARKER, *SAMPLE_LINES]]))
    with caplog.at_level(logging.DEBUG):
        assert MARKER in client.get(f"{LIST_URL}/{run_id}?include_text=true", headers=A).json()["text"]
        client.get(LIST_URL, headers=A)
    assert MARKER not in caplog.text

def test_delete_resume_succeeds_for_owner(setup):
    client, db = setup
    run_id = upload(client, A)

    response = client.delete(f"{LIST_URL}/{run_id}", headers=A)

    assert response.status_code == 204
    assert response.content == b""
    assert response.headers["cache-control"] == "private, no-store"
    assert all(row["id"] != run_id for row in db.rows)


def test_user_cannot_delete_another_users_resume(setup):
    client, db = setup
    run_id = upload(client, A)

    response = client.delete(f"{LIST_URL}/{run_id}", headers=B)

    assert response.status_code == 404
    assert any(row["id"] == run_id for row in db.rows)


def test_delete_resume_frees_storage_slot(setup):
    client, db = setup

    ids = [upload(client, A) for _ in range(5)]

    blocked = post(client, GOOD_PDF, headers=A)
    assert blocked.status_code == 409

    deleted = client.delete(f"{LIST_URL}/{ids[0]}", headers=A)
    assert deleted.status_code == 204

    accepted = post(client, GOOD_PDF, headers=A)
    assert accepted.status_code == 201


def test_delete_database_failure_returns_clear_error_and_keeps_resume(setup):
    client, db = setup
    run_id = upload(client, A)
    db.fail = True

    response = client.delete(f"{LIST_URL}/{run_id}", headers=A)

    assert response.status_code == 503
    assert response.json()["error"]["message"] == (
        "We couldn't delete your resume. Please try again."
    )
    assert any(row["id"] == run_id for row in db.rows)


def test_premium_plan_allows_fifty_resumes(setup):
    client, db = setup
    db.plans["user-a"] = "premium"

    ids = [upload(client, A) for _ in range(50)]

    assert len(ids) == 50
    blocked = post(client, GOOD_PDF, headers=A)
    assert blocked.status_code == 409


# ---------- AI resume analysis ----------

ANALYSIS_DATA = {
    "ats_score": 78,
    "summary": "A relevant early-career resume with useful project evidence.",
    "section_assessments": [
        {"section": "Education", "status": "strong", "feedback": "Clearly presented."},
        {"section": "Skills", "status": "adequate", "feedback": "Add role-specific detail."},
        {"section": "Projects", "status": "strong", "feedback": "Projects show practical work."},
        {"section": "Experience", "status": "missing", "feedback": "No experience section was found."},
    ],
    "strengths": ["Relevant technical projects"],
    "weaknesses": ["Limited quantified outcomes"],
    "missing_keywords": ["REST API"],
    "recommendations": [
        "Add measurable outcomes to project descriptions.",
        "Group technical skills by category.",
        "Include relevant role-specific keywords where supported by your experience.",
    ],
}


@pytest.fixture
def analysis_setup(setup, monkeypatch):
    from app.routers import resume as resume_router

    client, db = setup
    calls = []

    def fake_analysis(ai, *, role, resume_text):
        calls.append((role, resume_text))
        if getattr(fake_analysis, "error", None):
            raise fake_analysis.error
        return ResumeAnalysis.model_validate(ANALYSIS_DATA)

    monkeypatch.setattr(resume_router, "analyze_resume", fake_analysis)
    client.app.dependency_overrides[get_ai_client] = lambda: object()
    yield client, db, calls, fake_analysis
    client.app.dependency_overrides.pop(get_ai_client, None)


def test_resume_analysis_saves_report_and_returns_no_resume_text(analysis_setup):
    client, db, calls, _ = analysis_setup
    run_id = upload(client, A, make_pdf([[MARKER, *SAMPLE_LINES]]))

    response = client.post(
        f"{LIST_URL}/{run_id}/analyze",
        headers=A,
        json={"role": "Python Developer"},
    )

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["id"] == run_id
    assert body["status"] == "analyzed"
    assert body["target_role"] == "Python Developer"
    assert body["ats_score"] == 78
    assert body["analysis"]["summary"] == ANALYSIS_DATA["summary"]
    assert MARKER not in response.text
    assert response.headers["cache-control"] == "private, no-store"

    row = next(row for row in db.rows if row["id"] == run_id)
    assert row["target_role"] == "Python Developer"
    assert row["ats_score"] == 78
    assert row["status"] == "analyzed"
    assert row["analysis"]["ats_score"] == 78
    assert len(calls) == 1
    assert MARKER in calls[0][1]
    assert len(db.usage) == 1


def test_resume_analysis_reads_each_record_once(analysis_setup):
    client, db, _, _ = analysis_setup
    run_id = upload(client, A)
    db.queries.clear()

    response = client.post(
        f"{LIST_URL}/{run_id}/analyze",
        headers=A,
        json={"role": "Python Developer"},
    )

    assert response.status_code == 200
    assert [(query.table, query.operation) for query in db.queries] == [
        ("resume_runs", "select"),
        ("profiles", "select"),
        ("resume_runs", "update"),
    ]


def test_saved_analysis_is_available_from_resume_detail(analysis_setup):
    client, _, _, _ = analysis_setup
    run_id = upload(client, A)
    analysed = client.post(
        f"{LIST_URL}/{run_id}/analyze",
        headers=A,
        json={"role": "Backend Developer"},
    )
    assert analysed.status_code == 200

    response = client.get(f"{LIST_URL}/{run_id}", headers=A)

    assert response.status_code == 200
    body = response.json()
    assert body["ats_score"] == 78
    assert body["target_role"] == "Backend Developer"
    assert body["analysis"]["summary"] == ANALYSIS_DATA["summary"]
    assert "text" not in body and "resume_text" not in body
    assert response.headers["cache-control"] == "private, no-store"


def test_resume_analysis_does_not_add_report_to_list_items(analysis_setup):
    client, _, _, _ = analysis_setup
    run_id = upload(client, A)
    assert client.post(
        f"{LIST_URL}/{run_id}/analyze",
        headers=A,
        json={"role": "Backend Developer"},
    ).status_code == 200

    item = client.get(LIST_URL, headers=A).json()["items"][0]
    assert item["id"] == run_id
    assert set(item) == SUMMARY_KEYS
    assert "analysis" not in item and "ats_score" not in item


def test_resume_analysis_cannot_access_another_users_resume(analysis_setup):
    client, db, calls, _ = analysis_setup
    run_id = upload(client, B)

    response = client.post(
        f"{LIST_URL}/{run_id}/analyze",
        headers=A,
        json={"role": "Python Developer"},
    )

    assert response.status_code == 404
    assert calls == []
    assert db.usage == []
    assert next(row for row in db.rows if row["id"] == run_id)["status"] == "extracted"


def test_resume_analysis_rejects_invalid_role_before_quota(analysis_setup):
    client, db, calls, _ = analysis_setup
    run_id = upload(client, A)

    response = client.post(
        f"{LIST_URL}/{run_id}/analyze",
        headers=A,
        json={"role": " "},
    )

    assert response.status_code == 422
    assert calls == []
    assert db.usage == []


def test_non_resume_document_is_rejected_before_ai_and_quota(analysis_setup):
    client, db, calls, _ = analysis_setup
    non_resume = make_pdf([[
        "Government of West Bengal",
        "E-Ration Card",
        "Public Distribution System",
        "Fair Price Shop",
        "Name: Asha Rao",
        "Family ID: 12345",
        "Household Members",
    ]])
    run_id = upload(client, A, non_resume)

    response = client.post(
        f"{LIST_URL}/{run_id}/analyze",
        headers=A,
        json={"role": "Python Developer"},
    )

    assert response.status_code == 422
    assert response.json()["error"]["code"] == "invalid_document"
    assert calls == []
    assert db.usage == []
    row = next(row for row in db.rows if row["id"] == run_id)
    assert row["status"] == "extracted"
    assert row.get("analysis") is None


def test_rejected_reanalysis_preserves_previous_report(analysis_setup):
    client, db, calls, _ = analysis_setup
    run_id = upload(client, A)

    first = client.post(
        f"{LIST_URL}/{run_id}/analyze",
        headers=A,
        json={"role": "Python Developer"},
    )
    assert first.status_code == 200

    row = next(row for row in db.rows if row["id"] == run_id)
    previous_analysis = row["analysis"].copy()
    previous_role = row["target_role"]
    previous_score = row["ats_score"]

    row["resume_text"] = (
        "Government of West Bengal E-Ration Card "
        "Public Distribution System Fair Price Shop "
        "Name: Asha Rao Family ID: 12345 Household Members"
    )

    rejected = client.post(
        f"{LIST_URL}/{run_id}/analyze",
        headers=A,
        json={"role": "Data Analyst"},
    )

    assert rejected.status_code == 422
    assert rejected.json()["error"]["code"] == "invalid_document"
    assert len(calls) == 1
    assert len(db.usage) == 1

    assert row["analysis"] == previous_analysis
    assert row["target_role"] == previous_role
    assert row["ats_score"] == previous_score
    assert row["status"] == "analyzed"


def test_resume_analysis_quota_exhaustion_skips_ai(analysis_setup):
    client, db, calls, _ = analysis_setup
    run_id = upload(client, A)
    db.usage.extend((i, "user-a", "analyze") for i in range(1, 6))
    db.next_usage = 6

    response = client.post(
        f"{LIST_URL}/{run_id}/analyze",
        headers=A,
        json={"role": "Python Developer"},
    )

    assert response.status_code == 429
    assert response.json()["error"]["code"] == "daily_limit_reached"
    assert calls == []
    assert len(db.usage) == 5


def test_failed_reanalysis_preserves_previous_successful_report(analysis_setup):
    client, db, _, fake_analysis = analysis_setup
    run_id = upload(client, A)

    first = client.post(
        f"{LIST_URL}/{run_id}/analyze",
        headers=A,
        json={"role": "Python Developer"},
    )
    assert first.status_code == 200
    previous = next(row for row in db.rows if row["id"] == run_id)["analysis"].copy()

    fake_analysis.error = AiError("ai_unavailable", "private provider detail")
    failed = client.post(
        f"{LIST_URL}/{run_id}/analyze",
        headers=A,
        json={"role": "Data Analyst"},
    )

    row = next(row for row in db.rows if row["id"] == run_id)
    assert failed.status_code == 503
    assert "private provider detail" not in failed.text
    assert row["analysis"] == previous
    assert row["ats_score"] == 78
    assert row["target_role"] == "Python Developer"
    assert row["status"] == "analyzed"
    assert len(db.usage) == 1  # Failed reservation was released.


# ---------- AI resume improvement ----------

IMPROVED_DATA = {
    "target_role": "Python Developer",
    "professional_title": "Aspiring Python Developer",
    "sections": [
        {
            "heading": "Professional Summary",
            "content": "BCA student with practical Python and database project experience.",
            "bullets": [],
        },
        {
            "heading": "Technical Skills",
            "content": "",
            "bullets": ["Python", "JavaScript", "PostgreSQL"],
        },
    ],
    "change_summary": [
        "Improved summary clarity and role relevance.",
        "Organised technical skills for easier scanning.",
    ],
    "verification_notes": [
        "Add measurable project outcomes where available.",
    ],
}


@pytest.fixture
def improvement_setup(analysis_setup, monkeypatch):
    from app.routers import resume as resume_router

    client, db, _, _ = analysis_setup
    calls = []

    def fake_improvement(ai, *, role, resume_text):
        calls.append((role, resume_text))
        if getattr(fake_improvement, "error", None):
            raise fake_improvement.error
        data = {**IMPROVED_DATA, "target_role": role}
        return ImprovedResume.model_validate(data)

    monkeypatch.setattr(resume_router, "improve_resume", fake_improvement)
    yield client, db, calls, fake_improvement


def test_resume_improvement_saves_version_without_changing_analysis_fields(
    improvement_setup,
):
    client, db, calls, _ = improvement_setup
    run_id = upload(client, A, make_pdf([[MARKER, *SAMPLE_LINES]]))

    response = client.post(
        f"{LIST_URL}/{run_id}/improve",
        headers=A,
        json={"role": "Python Developer"},
    )

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["id"] == run_id
    assert body["improved"]["target_role"] == "Python Developer"
    assert body["improved"]["sections"][0]["heading"] == "Professional Summary"
    assert MARKER not in response.text
    assert response.headers["cache-control"] == "private, no-store"

    row = next(row for row in db.rows if row["id"] == run_id)
    assert row["improved"]["target_role"] == "Python Developer"
    assert row["status"] == "extracted"
    assert row.get("target_role") is None
    assert row.get("ats_score") is None
    assert row.get("analysis") is None
    assert len(calls) == 1
    assert MARKER in calls[0][1]
    assert len(db.usage) == 1
    assert db.usage[0][2] == "improve"


def test_resume_improvement_reads_each_record_once(improvement_setup):
    client, db, _, _ = improvement_setup
    run_id = upload(client, A)
    db.queries.clear()

    response = client.post(
        f"{LIST_URL}/{run_id}/improve",
        headers=A,
        json={"role": "Python Developer"},
    )

    assert response.status_code == 200
    assert [(query.table, query.operation) for query in db.queries] == [
        ("resume_runs", "select"),
        ("profiles", "select"),
        ("resume_runs", "update"),
    ]


def test_saved_improvement_is_available_from_resume_detail(improvement_setup):
    client, _, _, _ = improvement_setup
    run_id = upload(client, A)

    improved = client.post(
        f"{LIST_URL}/{run_id}/improve",
        headers=A,
        json={"role": "Python Developer"},
    )
    assert improved.status_code == 200

    response = client.get(f"{LIST_URL}/{run_id}", headers=A)

    assert response.status_code == 200
    body = response.json()
    assert body["improved"]["target_role"] == "Python Developer"
    assert body["improved"]["professional_title"] == "Aspiring Python Developer"
    assert "text" not in body and "resume_text" not in body


def test_improvement_preserves_existing_analysis(improvement_setup):
    client, db, _, _ = improvement_setup
    run_id = upload(client, A)

    analysed = client.post(
        f"{LIST_URL}/{run_id}/analyze",
        headers=A,
        json={"role": "Backend Developer"},
    )
    assert analysed.status_code == 200

    row = next(row for row in db.rows if row["id"] == run_id)
    previous_analysis = row["analysis"].copy()
    previous_role = row["target_role"]
    previous_score = row["ats_score"]
    previous_status = row["status"]

    improved = client.post(
        f"{LIST_URL}/{run_id}/improve",
        headers=A,
        json={"role": "Python Developer"},
    )

    assert improved.status_code == 200
    assert row["analysis"] == previous_analysis
    assert row["target_role"] == previous_role
    assert row["ats_score"] == previous_score
    assert row["status"] == previous_status
    assert row["improved"]["target_role"] == "Python Developer"


def test_improvement_cannot_access_another_users_resume(improvement_setup):
    client, db, calls, _ = improvement_setup
    run_id = upload(client, B)

    response = client.post(
        f"{LIST_URL}/{run_id}/improve",
        headers=A,
        json={"role": "Python Developer"},
    )

    assert response.status_code == 404
    assert calls == []
    assert db.usage == []


def test_improvement_quota_exhaustion_skips_ai(improvement_setup):
    client, db, calls, _ = improvement_setup
    run_id = upload(client, A)
    db.usage.extend((i, "user-a", "improve") for i in range(1, 6))
    db.next_usage = 6

    response = client.post(
        f"{LIST_URL}/{run_id}/improve",
        headers=A,
        json={"role": "Python Developer"},
    )

    assert response.status_code == 429
    assert response.json()["error"]["code"] == "daily_limit_reached"
    assert calls == []
    assert len(db.usage) == 5


def test_failed_regeneration_preserves_previous_improvement(improvement_setup):
    client, db, _, fake_improvement = improvement_setup
    run_id = upload(client, A)

    first = client.post(
        f"{LIST_URL}/{run_id}/improve",
        headers=A,
        json={"role": "Python Developer"},
    )
    assert first.status_code == 200

    row = next(row for row in db.rows if row["id"] == run_id)
    previous = row["improved"].copy()

    fake_improvement.error = AiError(
        "ai_unavailable", "private provider detail"
    )
    failed = client.post(
        f"{LIST_URL}/{run_id}/improve",
        headers=A,
        json={"role": "Data Analyst"},
    )

    assert failed.status_code == 503
    assert "private provider detail" not in failed.text
    assert row["improved"] == previous
    assert row["status"] == "extracted"
    assert len(db.usage) == 1
    assert db.usage[0][2] == "improve"


# ---------- saved improvement PDF export ----------

def saved_improvement():
    return {
        "target_role": "Python Developer",
        "professional_title": "Asha Rao",
        "sections": [
            {
                "heading": "Professional Summary",
                "content": "BCA student with Python and database fundamentals.",
                "bullets": [],
            },
            {
                "heading": "Technical Skills",
                "content": "",
                "bullets": ["Python", "PostgreSQL"],
            },
        ],
        "change_summary": ["Internal editing summary must not appear in the PDF."],
        "verification_notes": ["Verify contact details before submitting."],
    }


def test_export_returns_saved_improvement_as_pdf(setup):
    client, db = setup
    resume_id = upload(client, A)
    db.rows[0]["improved"] = saved_improvement()

    response = client.get(f"{LIST_URL}/{resume_id}/export.pdf", headers=A)

    assert response.status_code == 200
    assert response.content.startswith(b"%PDF")
    assert response.headers["content-type"] == "application/pdf"
    assert "attachment;" in response.headers["content-disposition"]
    assert f"careerpilot-resume-{resume_id}.pdf" in response.headers["content-disposition"]
    assert response.headers["cache-control"] == "private, no-store"
    assert response.headers["x-content-type-options"] == "nosniff"

    pdf = PdfReader(BytesIO(response.content))
    text = "\n".join(page.extract_text() or "" for page in pdf.pages)

    assert "Asha Rao" in text
    assert "Python Developer" in text
    assert "Professional Summary" in text
    assert "PostgreSQL" in text
    assert "Review before submitting" in text
    assert "Verify contact details" in text
    assert "Internal editing summary" not in text


def test_export_query_loads_only_improvement_for_verified_owner(setup):
    client, db = setup
    resume_id = upload(client, A)
    db.rows[0]["improved"] = saved_improvement()

    response = client.get(f"{LIST_URL}/{resume_id}/export.pdf", headers=A)

    assert response.status_code == 200
    query = db.reads[-1]
    assert query.columns == ["id", "improved"]
    assert ("id", resume_id) in query.filters
    assert ("user_id", "user-a") in query.filters


def test_export_does_not_disclose_another_users_resume(setup):
    client, _ = setup
    resume_id = upload(client, B)

    response = client.get(f"{LIST_URL}/{resume_id}/export.pdf", headers=A)

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"


def test_export_without_saved_improvement_returns_conflict(setup):
    client, _ = setup
    resume_id = upload(client, A)

    response = client.get(f"{LIST_URL}/{resume_id}/export.pdf", headers=A)

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "improvement_not_found"


def test_export_requires_authentication(anonymous):
    client, db = anonymous
    response = client.get(f"{LIST_URL}/{uuid.uuid4()}/export.pdf")

    assert response.status_code == 401
    assert db.reads == []


# ---------- saved improvement DOCX export ----------

def test_export_returns_editable_saved_improvement_as_docx(setup):
    client, db = setup
    resume_id = upload(client, A)
    db.rows[0]["improved"] = saved_improvement()

    response = client.get(f"{LIST_URL}/{resume_id}/export.docx", headers=A)

    assert response.status_code == 200
    assert response.content.startswith(b"PK")
    assert response.headers["content-type"].startswith(
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )
    assert "attachment;" in response.headers["content-disposition"]
    assert f"careerpilot-resume-{resume_id}.docx" in response.headers["content-disposition"]
    assert response.headers["cache-control"] == "private, no-store"
    assert response.headers["x-content-type-options"] == "nosniff"

    document = Document(BytesIO(response.content))
    text = "\\n".join(paragraph.text for paragraph in document.paragraphs)

    assert "Asha Rao" in text
    assert "Python Developer" in text
    assert "Professional Summary" in text
    assert "BCA student with Python" in text
    assert "Python" in text
    assert "PostgreSQL" in text
    assert "Review before submitting" in text
    assert "Verify contact details" in text
    assert "Internal editing summary" not in text

    bullet_text = [
        paragraph.text for paragraph in document.paragraphs
        if paragraph.style.name == "List Bullet"
    ]
    assert "Python" in bullet_text
    assert "PostgreSQL" in bullet_text
    assert "Verify contact details before submitting." in bullet_text


def test_docx_export_query_loads_only_improvement_for_verified_owner(setup):
    client, db = setup
    resume_id = upload(client, A)
    db.rows[0]["improved"] = saved_improvement()

    response = client.get(f"{LIST_URL}/{resume_id}/export.docx", headers=A)

    assert response.status_code == 200
    query = db.reads[-1]
    assert query.columns == ["id", "improved"]
    assert ("id", resume_id) in query.filters
    assert ("user_id", "user-a") in query.filters


def test_docx_export_does_not_disclose_another_users_resume(setup):
    client, _ = setup
    resume_id = upload(client, B)

    response = client.get(f"{LIST_URL}/{resume_id}/export.docx", headers=A)

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"


def test_docx_export_without_saved_improvement_returns_conflict(setup):
    client, _ = setup
    resume_id = upload(client, A)

    response = client.get(f"{LIST_URL}/{resume_id}/export.docx", headers=A)

    assert response.status_code == 409
    assert response.json()["error"]["code"] == "improvement_not_found"


def test_docx_export_requires_authentication(anonymous):
    client, db = anonymous
    response = client.get(f"{LIST_URL}/{uuid.uuid4()}/export.docx")

    assert response.status_code == 401
    assert db.reads == []
