"""Tests for GET /api/resume (list) and GET /api/resume/{id} (read)."""

import logging
import uuid
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.db import get_db
from app.main import create_app

try:  # Works whether or not tests/ is a package.
    from tests.test_resume_upload import AUTH, GOOD_DOCX, GOOD_PDF, MARKER, SAMPLE_LINES, make_client, make_pdf, post  # noqa: F401
except ImportError:
    from test_resume_upload import AUTH, GOOD_DOCX, GOOD_PDF, MARKER, SAMPLE_LINES, make_client, make_pdf, post  # noqa: F401

LIST_URL = "/api/resume"
SUMMARY_KEYS = {"id", "file_type", "page_count", "status", "created_at"}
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
    def __init__(self, db, args):
        self.db = db
        self.args = args

    def execute(self):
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
        assert name == "create_resume_run_with_limit"
        return RPC(self, args)

    @property
    def reads(self):
        return [
            query for query in self.queries
            if query.operation == "select"
        ]

def upload(client, who, data=GOOD_PDF):
    response = post(client, data, headers=who)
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
    upload(client, A)
    response = client.get(LIST_URL, headers=A)
    item = response.json()["items"][0]
    assert set(item) == SUMMARY_KEYS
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


def test_premium_plan_allows_fifty_resumes(setup):
    client, db = setup
    db.plans["user-a"] = "premium"

    ids = [upload(client, A) for _ in range(50)]

    assert len(ids) == 50
    blocked = post(client, GOOD_PDF, headers=A)
    assert blocked.status_code == 409
