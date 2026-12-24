"""Read-only checks against the configured staging Supabase project."""

import hashlib
import os
from urllib.parse import urlparse

import pytest

from app.config import get_settings
from app.db import get_db

EXPECTED_STAGING_PROJECT_REF_SHA256 = (
    "3d9a41f8b05a6d798931f34cdca207ee1218e4168ec334bde75819799b07f85d"
)


@pytest.fixture(scope="module")
def staging_db():
    project_ref = os.environ.get("STAGING_PROJECT_REF", "").strip()
    parsed = urlparse(get_settings().supabase_url)

    if (
        not project_ref
        or hashlib.sha256(project_ref.encode("utf-8")).hexdigest()
        != EXPECTED_STAGING_PROJECT_REF_SHA256
    ):
        raise RuntimeError("Refusing to query outside the authorized staging project.")
    if parsed.hostname != f"{project_ref}.supabase.co":
        raise RuntimeError("Refusing to query a URL outside the configured staging project.")

    return get_db()


@pytest.mark.parametrize(
    ("table", "column"),
    [
        ("profiles", "id"),
        ("resume_runs", "id"),
        ("interview_sessions", "id"),
        ("usage_log", "id"),
    ],
)
def test_staging_table_is_accessible(staging_db, table, column):
    """Verify the staging table exists and service-role SELECT access works."""
    response = (
        staging_db.table(table)
        .select(column)
        .limit(0)
        .execute()
    )
    assert response.data == []
