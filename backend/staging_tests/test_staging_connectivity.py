"""Read-only checks against the configured staging Supabase project."""

import os
from urllib.parse import urlparse

import pytest

from app.config import get_settings
from app.db import get_db

EXPECTED_STAGING_PROJECT_REF = "example-staging-project"


@pytest.fixture(scope="module")
def staging_db():
    project_ref = os.environ.get("STAGING_PROJECT_REF", "").strip()
    parsed = urlparse(get_settings().supabase_url)

    if project_ref != EXPECTED_STAGING_PROJECT_REF:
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
