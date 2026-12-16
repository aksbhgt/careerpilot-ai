"""End-to-end database workflow tests using a disposable staging Auth user."""

import os
import secrets
import uuid
from types import SimpleNamespace
from urllib.parse import urlparse

import pytest

from app.config import get_settings
from app.db import get_db
from app.interview_store import (
    claim_answer,
    create_session,
    finalize_answer,
    get_session,
)
from app.resume_store import (
    create_resume_run,
    delete_resume_run,
    get_resume_run,
)
from app.usage import KIND_GENERATE, release, reserve


@pytest.fixture(scope="module")
def staging_context():
    settings = get_settings()
    project_ref = os.environ["STAGING_PROJECT_REF"].strip()
    parsed = urlparse(settings.supabase_url)

    if parsed.hostname != f"{project_ref}.supabase.co":
        raise RuntimeError("Refusing to create a test user outside the configured staging project.")

    db = get_db()
    email = f"careerpilot-staging-{uuid.uuid4().hex}@example.com"
    user_id = None

    try:
        created = db.auth.admin.create_user({
            "email": email,
            "password": secrets.token_urlsafe(32),
            "email_confirm": True,
        })
        user_id = str(created.user.id)
        yield db, user_id
    finally:
        if user_id:
            db.auth.admin.delete_user(user_id)

            # Auth deletion must cascade through every test-owned table.
            for table, owner_column in (
                ("profiles", "id"),
                ("resume_runs", "user_id"),
                ("interview_sessions", "user_id"),
                ("usage_log", "user_id"),
                ("interview_answer_claims", "user_id"),
            ):
                remaining = (
                    db.table(table)
                    .select(owner_column)
                    .eq(owner_column, user_id)
                    .limit(1)
                    .execute()
                )
                if remaining.data:
                    raise AssertionError(
                        f"Staging cleanup left records in {table}."
                    )


def _rpc_data(response):
    data = response.data
    if isinstance(data, list):
        return data[0] if data else {}
    return data if isinstance(data, dict) else {}


def test_staging_backend_database_workflows(staging_context):
    db, user_id = staging_context

    # Auth signup must create a Free profile.
    profile = (
        db.table("profiles")
        .select("id,plan")
        .eq("id", user_id)
        .limit(1)
        .execute()
    )
    assert profile.data and profile.data[0]["plan"] == "free"

    # Resume creation, retrieval and deletion through backend store functions.
    resume_id = create_resume_run(
        db,
        user_id,
        SimpleNamespace(
            file_type="pdf",
            pages=1,
            text="Disposable staging integration test resume.",
        ),
    )
    stored_resume = get_resume_run(db, user_id, resume_id, include_text=True)
    assert stored_resume is not None
    assert stored_resume["resume_text"] == "Disposable staging integration test resume."
    assert delete_resume_run(db, user_id, resume_id) is True
    assert get_resume_run(db, user_id, resume_id) is None

    # Create a session and exercise answer claim, release and finalization.
    questions = [
        {"text": "Describe a technical project you built.", "hint": "Explain your role."},
        {"text": "How do you troubleshoot a difficult bug?", "hint": "Give an example."},
    ]
    session = create_session(
        db,
        user_id,
        role="Staging Integration Test",
        level="fresher",
        focus="technical",
        resume_id=None,
        questions=questions,
    )
    session_id = str(session["id"])

    first_token = str(uuid.uuid4())
    first_claim = claim_answer(db, user_id, session_id, 0, first_token)
    assert first_claim.get("status") == "claimed"

    released = db.rpc(
        "release_interview_answer_claim",
        {
            "p_user_id": user_id,
            "p_session_id": session_id,
            "p_question_index": 0,
            "p_claim_token": first_token,
        },
    ).execute().data
    assert released is True

    # Reclaim and finalize the first answer.
    first_token = str(uuid.uuid4())
    assert claim_answer(db, user_id, session_id, 0, first_token).get("status") == "claimed"
    first_result = finalize_answer(
        db, user_id, session_id, 0, first_token,
        "I designed and implemented the project.",
        {"score": 8, "strengths": ["Clear explanation"]},
    )
    assert first_result.get("status") == "saved"
    assert first_result.get("completed") is False

    # Finalize the second answer and verify session completion.
    second_token = str(uuid.uuid4())
    assert claim_answer(db, user_id, session_id, 1, second_token).get("status") == "claimed"
    second_result = finalize_answer(
        db, user_id, session_id, 1, second_token,
        "I reproduce the issue, inspect logs and isolate the cause.",
        {"score": 9, "strengths": ["Structured approach"]},
    )
    assert second_result.get("status") == "saved"
    assert second_result.get("completed") is True

    stored_session = get_session(db, user_id, session_id)
    assert stored_session is not None
    assert stored_session["status"] == "completed"
    assert stored_session["transcript"]["answers"].keys() == {"0", "1"}

    # Reserve and release one unit of AI quota.
    reservation = reserve(db, user_id, KIND_GENERATE)
    usage_id = reservation.id
    release(db, user_id, reservation)

    remaining_usage = (
        db.table("usage_log")
        .select("id")
        .eq("user_id", user_id)
        .eq("id", usage_id)
        .execute()
    )
    assert remaining_usage.data == []
