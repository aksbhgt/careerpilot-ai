"""End-to-end database workflow tests using a disposable staging Auth user."""

import hashlib
import os
import secrets
import uuid
from types import SimpleNamespace
from urllib.parse import urlparse

import pytest
from supabase_auth.errors import AuthApiError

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

LEGAL_POLICY_VERSION = "2026-12-18"
EXPECTED_STAGING_PROJECT_REF_SHA256 = (
    "3d9a41f8b05a6d798931f34cdca207ee1218e4168ec334bde75819799b07f85d"
)


def _consent_metadata(**overrides):
    metadata = {
        "full_name": "Synthetic Staging Consent Test",
        "age_over_18": True,
        "terms_accepted": True,
        "privacy_acknowledged": True,
        "legal_policy_version": LEGAL_POLICY_VERSION,
    }
    metadata.update(overrides)
    return metadata


def _assert_user_deleted(db, user_id):
    db.auth.admin.delete_user(user_id)

    for table, owner_column in (
        ("profiles", "id"),
        ("legal_consents", "user_id"),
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
            raise AssertionError(f"Staging cleanup left records in {table}.")

    try:
        db.auth.admin.get_user_by_id(user_id)
    except AuthApiError as error:
        if error.status != 404:
            raise
    else:
        raise AssertionError("Staging cleanup left the synthetic Auth user.")


@pytest.fixture(scope="module")
def staging_context():
    settings = get_settings()
    project_ref = os.environ["STAGING_PROJECT_REF"].strip()
    parsed = urlparse(settings.supabase_url)

    if (
        not project_ref
        or hashlib.sha256(project_ref.encode("utf-8")).hexdigest()
        != EXPECTED_STAGING_PROJECT_REF_SHA256
    ):
        raise RuntimeError("Refusing to run staging tests outside the authorized staging project.")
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
            "user_metadata": _consent_metadata(),
        })
        user_id = str(created.user.id)
        yield db, user_id
    finally:
        if user_id:
            _assert_user_deleted(db, user_id)


def _rpc_data(response):
    data = response.data
    if isinstance(data, list):
        return data[0] if data else {}
    return data if isinstance(data, dict) else {}


def test_staging_backend_database_workflows(staging_context):
    db, user_id = staging_context

    # Signup must persist the accepted policy and create a Free profile.
    consent = (
        db.table("legal_consents")
        .select(
            "policy_version,age_over_18,terms_accepted,privacy_acknowledged,accepted_at"
        )
        .eq("user_id", user_id)
        .limit(1)
        .execute()
    )
    assert len(consent.data) == 1
    persisted_consent = consent.data[0]
    assert persisted_consent["policy_version"] == LEGAL_POLICY_VERSION
    assert persisted_consent["age_over_18"] is True
    assert persisted_consent["terms_accepted"] is True
    assert persisted_consent["privacy_acknowledged"] is True
    assert persisted_consent["accepted_at"]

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


@pytest.mark.parametrize(
    "invalid_consent",
    [
        {"full_name": "Synthetic Missing Consent"},
        _consent_metadata(age_over_18=False),
        _consent_metadata(terms_accepted=False),
        _consent_metadata(privacy_acknowledged=False),
        _consent_metadata(legal_policy_version="invalid-policy-version"),
    ],
    ids=("missing", "under-18", "terms-false", "privacy-false", "wrong-policy"),
)
def test_staging_signup_rejects_invalid_consent(invalid_consent):
    settings = get_settings()
    project_ref = os.environ["STAGING_PROJECT_REF"].strip()
    parsed = urlparse(settings.supabase_url)

    if (
        not project_ref
        or hashlib.sha256(project_ref.encode("utf-8")).hexdigest()
        != EXPECTED_STAGING_PROJECT_REF_SHA256
    ):
        raise RuntimeError("Refusing to run staging tests outside the authorized staging project.")
    if parsed.hostname != f"{project_ref}.supabase.co":
        raise RuntimeError("Refusing to create a test user outside the configured staging project.")

    db = get_db()
    email = f"careerpilot-staging-consent-{uuid.uuid4().hex}@example.com"
    password = secrets.token_urlsafe(32)
    invalid_user = {
        "email": email,
        "password": password,
        "email_confirm": True,
        "user_metadata": invalid_consent,
    }

    try:
        unexpected_user = db.auth.admin.create_user(invalid_user)
    except AuthApiError as error:
        assert error.status >= 500
    else:
        _assert_user_deleted(db, str(unexpected_user.user.id))
        raise AssertionError("Staging accepted signup with invalid consent.")

    valid_user = db.auth.admin.create_user({
        "email": email,
        "password": password,
        "email_confirm": True,
        "user_metadata": _consent_metadata(),
    })
    user_id = str(valid_user.user.id)
    try:
        consent = (
            db.table("legal_consents")
            .select("user_id")
            .eq("user_id", user_id)
            .limit(1)
            .execute()
        )
        assert consent.data == [{"user_id": user_id}]
    finally:
        _assert_user_deleted(db, user_id)
