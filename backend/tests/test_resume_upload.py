"""Endpoint tests for POST /api/resume/upload."""

import io
import logging
from types import SimpleNamespace
from typing import Annotated

import pytest
from fastapi import Header
from fastapi.testclient import TestClient
from pypdf import PdfReader, PdfWriter

from app import resume_files
from app.auth import CurrentUser, get_current_user
from app.config import get_settings
from app.db import get_db
from app.main import create_app

try:  # Works whether or not tests/ is a package.
    from tests.test_resume_files import GOOD_DOCX, GOOD_PDF, SAMPLE_LINES, make_docx, make_pdf, rewrite_zip
except ImportError:
    from test_resume_files import GOOD_DOCX, GOOD_PDF, SAMPLE_LINES, make_docx, make_pdf, rewrite_zip

URL = "/api/resume/upload"
MARKER = "ZXQ-PRIVATE-RESUME-MARKER"
AUTH = {"Authorization": "Bearer test-token"}
MB = 1024 * 1024


def fake_login(x_test_user: Annotated[str, Header()] = "user-a") -> CurrentUser:
    """Test login: the X-Test-User header names the user a verified token would have identified."""
    return CurrentUser(id=x_test_user, email=f"{x_test_user}@x.com")


class FakeDB:
    """Minimal Supabase fake supporting profile reads and atomic resume creation."""

    def __init__(self, fail=False):
        self.rows = []
        self.fail = fail
        self.calls = 0
        self.plans = {}
        self._table = None
        self._filters = []
        self._columns = None
        self._rpc_args = None

    def table(self, name):
        self._table = name
        self._filters = []
        self._columns = None
        self._rpc_args = None
        return self

    def select(self, columns):
        self._columns = columns.split(",")
        return self

    def eq(self, column, value):
        self._filters.append((column, value))
        return self

    def limit(self, n):
        return self

    def rpc(self, name, args):
        assert name == "create_resume_run_with_limit"
        self._rpc_args = args
        self.calls += 1
        return self

    def execute(self):
        if self.fail:
            raise RuntimeError(f"database failure ({MARKER})")

        if self._rpc_args is not None:
            args = self._rpc_args
            user_id = args["p_user_id"]
            plan = self.plans.get(user_id, "free")
            storage_limit = 50 if plan == "premium" else 5
            count = sum(row["user_id"] == user_id for row in self.rows)

            if count >= storage_limit:
                return SimpleNamespace(
                    data={"created": False, "limit": storage_limit}
                )

            run_id = f"run-{len(self.rows) + 1}"
            row = {
                "id": run_id,
                "user_id": user_id,
                "original_filename": args["p_original_filename"],
                "file_type": args["p_file_type"],
                "page_count": args["p_page_count"],
                "resume_text": args["p_resume_text"],
                "status": "extracted",
            }
            self.rows.append(row)
            return SimpleNamespace(
                data={"created": True, "id": run_id, "limit": storage_limit}
            )

        if self._table == "profiles":
            user_id = dict(self._filters).get("id")
            plan = self.plans.get(user_id)
            return SimpleNamespace(data=[{"plan": plan}] if plan else [])

        if self._table == "resume_runs":
            rows = [
                row for row in self.rows
                if all(row.get(key) == value for key, value in self._filters)
            ]
            if self._columns:
                rows = [{key: row[key] for key in self._columns} for row in rows]
            return SimpleNamespace(data=rows)

        raise AssertionError(f"Unexpected table: {self._table}")

@pytest.fixture
def make_client(monkeypatch):
    clients = []

    def make(max_mb=2, db=None):
        monkeypatch.setenv("MAX_UPLOAD_MB", str(max_mb))
        get_settings.cache_clear()
        app = create_app()
        db = db or FakeDB()
        app.dependency_overrides[get_current_user] = fake_login
        app.dependency_overrides[get_db] = lambda: db
        client = TestClient(app, raise_server_exceptions=False)
        clients.append(client)
        return client, db

    yield make
    get_settings.cache_clear()


def post(client, data, *, name="resume.pdf", ctype="application/pdf", headers=AUTH, **extra):
    return client.post(URL, files={"file": (name, data, ctype)}, headers=headers, **extra)


def padded(data: bytes, size: int) -> bytes:
    return data + b"\n%" + b"0" * (size - len(data) - 2)


# ---------- success ----------


def test_pdf_upload_is_stored_and_response_is_minimal(make_client):
    client, db = make_client()
    response = post(client, GOOD_PDF)
    assert response.status_code == 201
    assert response.json() == {"id": "run-1", "file_type": "pdf", "page_count": 1, "status": "extracted"}
    row = db.rows[0]
    assert row["user_id"] == "user-a" and row["status"] == "extracted" and row["file_type"] == "pdf"
    assert row["original_filename"] == "resume.pdf"
    assert "Asha Rao" in row["resume_text"]


def test_docx_upload_has_no_page_count(make_client):
    client, db = make_client()
    response = post(client, GOOD_DOCX, name="r.docx", ctype="application/octet-stream")
    assert response.status_code == 201
    assert response.json() == {"id": "run-1", "file_type": "docx", "page_count": None, "status": "extracted"}


def test_response_never_contains_text_or_owner(make_client):
    client, _ = make_client()
    body = post(client, make_pdf([[MARKER, *SAMPLE_LINES]])).text
    assert MARKER not in body and "resume_text" not in body and "user" not in body


def test_original_filename_is_stored_even_when_content_type_disagrees(make_client):
    client, db = make_client()
    # File content determines file_type, while the submitted filename remains metadata.
    docx = "Software_Developer_CV.docx"
    pdf = "Sample_Candidate_Resume.pdf"
    assert post(client, GOOD_DOCX, name=docx, ctype="application/pdf").json()["file_type"] == "docx"
    assert post(client, GOOD_PDF, name=pdf, ctype="text/plain").json()["file_type"] == "pdf"
    assert [r["file_type"] for r in db.rows] == ["docx", "pdf"]
    assert [r["original_filename"] for r in db.rows] == [docx, pdf]


def test_file_exactly_at_the_limit_is_accepted(make_client):
    client, _ = make_client(max_mb=1)
    assert post(client, padded(GOOD_PDF, 1 * MB)).status_code == 201


# ---------- authentication ----------


def test_missing_token_is_rejected_before_anything_runs(make_client, monkeypatch):
    client, db = make_client()
    monkeypatch.setattr(resume_files, "extract_resume_text", lambda *a: pytest.fail("must not extract"))
    response = post(client, GOOD_PDF, headers={})
    assert response.status_code == 401 and response.json()["error"]["code"] == "unauthorized"
    assert db.calls == 0


@pytest.mark.parametrize("header", ["Basic dXNlcjpwYXNz", "Bearer", "token-without-scheme"])
def test_non_bearer_authorization_is_rejected(make_client, header):
    client, db = make_client()
    assert post(client, GOOD_PDF, headers={"Authorization": header}).status_code == 401
    assert db.calls == 0


def test_unauthenticated_oversized_request_gets_401_not_413(make_client):
    client, _ = make_client(max_mb=1)
    response = client.post(URL, content=b"x" * (3 * MB), headers={"Content-Type": "multipart/form-data; boundary=x"})
    assert response.status_code == 401


def test_invalid_token_is_rejected_by_the_real_auth_dependency():
    # No dependency override: the real get_current_user decides.
    get_settings.cache_clear()
    client = TestClient(create_app(), raise_server_exceptions=False)
    response = post(client, GOOD_PDF, headers={"Authorization": "Bearer not-a-real-token"})
    assert response.status_code == 401
    get_settings.cache_clear()


def test_other_methods_are_not_allowed(make_client):
    client, _ = make_client()
    assert client.get(URL, headers=AUTH).status_code == 405


# ---------- cross-user isolation ----------


def test_client_supplied_user_ids_are_ignored(make_client):
    client, db = make_client()
    response = client.post(
        URL + "?user_id=victim&owner=victim",
        files={"file": ("r.pdf", GOOD_PDF, "application/pdf")},
        data={"user_id": "victim", "id": "victim-run"},
        headers={**AUTH, "X-User-Id": "victim", "X-Test-User": "user-b"},
    )
    assert response.status_code == 201
    assert db.rows[0]["user_id"] == "user-b"
    assert response.json()["id"] != "victim-run"
    assert not any("victim" in str(value) for value in db.rows[0].values())


def test_each_user_owns_only_their_own_uploads(make_client):
    client, db = make_client()
    post(client, GOOD_PDF, headers={**AUTH, "X-Test-User": "user-a"})
    post(client, GOOD_DOCX, headers={**AUTH, "X-Test-User": "user-b"})
    assert [(r["user_id"], r["file_type"]) for r in db.rows] == [("user-a", "pdf"), ("user-b", "docx")]


def test_there_is_no_endpoint_that_returns_stored_text_by_default(make_client):
    # GET /api/resume and GET /api/resume/{uuid} exist since 4.2.
    client, _ = make_client()
    post(client, GOOD_PDF)
    for path in ("/api/resume/run-1", "/api/resume/run-1/text"):
        assert client.get(path, headers=AUTH).status_code in {404, 405}


# ---------- invalid and malicious files ----------


@pytest.mark.parametrize(
    "data, status, code",
    [
        (b"", 422, "empty_file"),
        (b"<html>not a resume</html>" * 10, 415, "unsupported_type"),
        (b"\x89PNG\r\n\x1a\n" + b"0" * 300, 415, "unsupported_type"),
        (b"MZ" + b"\x00" * 300, 415, "unsupported_type"),
        (b"%PDF-1.4\n" + b"\x00garbage" * 50, 422, None),
        (b"PK\x03\x04" + b"junk" * 100, 422, "unreadable_file"),
        (rewrite_zip(GOOD_DOCX, extra={"word/vbaProject.bin": b"\x00" * 64}), 422, "docx_unsafe"),
        (rewrite_zip(GOOD_DOCX, extra={"word/media/bomb.bin": b"\x00" * (20 * MB)}), 422, "docx_unsafe"),
    ],
)
def test_bad_files_are_rejected_and_nothing_is_stored(make_client, data, status, code):
    client, db = make_client(max_mb=10)
    response = post(client, data)
    assert response.status_code == status
    if code:
        assert response.json()["error"]["code"] == code
    assert db.calls == 0


def test_encrypted_and_scanned_pdfs_get_clear_errors(make_client):
    client, db = make_client()
    writer = PdfWriter(clone_from=PdfReader(io.BytesIO(GOOD_PDF)))
    writer.encrypt("secret")
    encrypted = io.BytesIO()
    writer.write(encrypted)
    assert post(client, encrypted.getvalue()).json()["error"]["code"] == "pdf_encrypted"

    blank = PdfWriter()
    blank.add_blank_page(612, 792)
    scanned = io.BytesIO()
    blank.write(scanned)
    response = post(client, scanned.getvalue())
    assert response.status_code == 422 and response.json()["error"]["code"] == "no_text"
    assert db.calls == 0


def test_extraction_timeout_is_reported_without_storing(make_client, monkeypatch):
    client, db = make_client()
    monkeypatch.setattr(resume_files, "EXTRACT_TIMEOUT_SECONDS", 0.01)
    response = post(client, GOOD_PDF)
    assert response.status_code == 422 and response.json()["error"]["code"] == "extraction_timeout"
    assert db.calls == 0


def test_missing_or_wrong_form_field_is_a_validation_error(make_client):
    client, db = make_client()
    assert client.post(URL, headers=AUTH).status_code == 422
    assert client.post(URL, files={"document": ("r.pdf", GOOD_PDF)}, headers=AUTH).status_code == 422
    assert db.calls == 0


def test_failed_uploads_do_not_block_later_ones(make_client):
    # The extraction slots are released after errors. A leak would hang the sixth request.
    client, _ = make_client()
    for _ in range(5):
        assert post(client, b"PK\x03\x04" + b"junk" * 50).status_code == 422
    assert post(client, GOOD_PDF).status_code == 201


# ---------- size limits ----------


def test_declared_oversize_is_rejected_before_reading_the_body(make_client, monkeypatch):
    client, db = make_client(max_mb=1)
    monkeypatch.setattr(resume_files, "extract_resume_text", lambda *a: pytest.fail("must not extract"))
    response = post(client, b"%PDF-" + b"0" * (3 * MB))
    assert response.status_code == 413 and response.json()["error"]["code"] == "file_too_large"
    assert db.calls == 0


def test_streamed_upload_without_content_length_is_cut_off(make_client):
    client, db = make_client(max_mb=1)

    def chunks():
        for _ in range(40):
            yield b"0" * (256 * 1024)  # 10 MB in total, no Content-Length header

    response = client.post(
        URL, content=chunks(), headers={**AUTH, "Content-Type": "multipart/form-data; boundary=zz"}
    )
    assert response.status_code == 413 and response.json()["error"]["code"] == "file_too_large"
    assert db.calls == 0


def test_a_lying_content_length_does_not_bypass_the_limit(make_client):
    client, db = make_client(max_mb=1)
    body = b"--zz\r\nContent-Disposition: form-data; name=\"file\"; filename=\"r.pdf\"\r\n\r\n" + b"0" * (4 * MB)
    response = client.post(
        URL, content=body, headers={**AUTH, "Content-Type": "multipart/form-data; boundary=zz", "Content-Length": "100"}
    )
    assert response.status_code in {400, 413, 422}  # The HTTP layer may refuse the mismatch first.
    assert db.calls == 0


def test_file_one_byte_over_the_limit_is_rejected_by_the_endpoint(make_client):
    client, db = make_client(max_mb=1)
    response = post(client, padded(GOOD_PDF, 1 * MB + 1))
    assert response.status_code == 413 and response.json()["error"]["code"] == "file_too_large"
    assert db.calls == 0


def test_limit_response_carries_cors_headers(make_client):
    client, _ = make_client(max_mb=1)
    response = post(client, b"%PDF-" + b"0" * (3 * MB), headers={**AUTH, "Origin": "http://localhost:5173"})
    assert response.status_code == 413
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_other_routes_are_not_affected_by_the_upload_limit(make_client):
    client, _ = make_client(max_mb=1)
    assert client.post("/health", content=b"0" * (3 * MB)).status_code == 405  # Reached the router, not the limiter.


# ---------- database failure and privacy ----------


def test_database_error_is_generic_and_leaks_nothing(make_client, caplog):
    client, db = make_client(db=FakeDB(fail=True))
    with caplog.at_level(logging.DEBUG):
        response = post(client, make_pdf([[MARKER, *SAMPLE_LINES]]))
    assert response.status_code == 503
    assert response.json() == {"error": {"code": "database_error", "message": "We couldn't save your resume. Please try again."}}
    assert MARKER not in response.text and MARKER not in caplog.text
    assert db.rows == []


def test_resume_text_never_reaches_the_logs(make_client, caplog):
    client, _ = make_client()
    with caplog.at_level(logging.DEBUG):
        assert post(client, make_pdf([[MARKER, *SAMPLE_LINES]])).status_code == 201
        post(client, make_docx([MARKER]) + b"corrupt")
    assert MARKER not in caplog.text


# ---------- the layers on their own ----------


def test_limiter_refuses_a_declared_oversize_without_reading_any_body():
    import asyncio

    from app.upload_limit import UploadSizeLimitMiddleware

    sent = []

    async def app(scope, receive, send):
        pytest.fail("the app must not run")

    async def receive():
        pytest.fail("the body must not be read")

    async def send(message):
        sent.append(message)

    scope = {
        "type": "http", "method": "POST", "path": URL,
        "headers": [(b"authorization", b"Bearer x"), (b"content-length", str(50 * MB).encode())],
    }
    asyncio.run(UploadSizeLimitMiddleware(app, max_file_bytes=1 * MB)(scope, receive, send))
    assert sent[0]["status"] == 413


def test_read_capped_stops_reading_an_endless_upload():
    import asyncio

    from app.resume_files import ResumeFileError
    from app.routers.resume import CHUNK_BYTES, _read_capped

    class Endless:
        reads = 0

        async def read(self, size):
            Endless.reads += 1
            # Failsafe: if the cap is ever broken the test fails instead of eating memory.
            return b"0" * size if Endless.reads < 200 else b""

    with pytest.raises(ResumeFileError) as info:
        asyncio.run(_read_capped(Endless(), 1 * MB))
    assert info.value.code == "file_too_large"
    assert Endless.reads <= 1 * MB // CHUNK_BYTES + 2  # Stopped right after the limit, not at "forever".
