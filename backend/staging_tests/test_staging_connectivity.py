"""Read-only checks against the configured staging Supabase project."""

import pytest

from app.db import get_db


@pytest.fixture(scope="module")
def staging_db():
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
