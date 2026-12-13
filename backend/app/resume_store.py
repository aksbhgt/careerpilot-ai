"""Saves an extracted resume. The only code that writes resume text to the database."""

from app.resume_files import ExtractedResume

TABLE = "resume_runs"
STATUS_EXTRACTED = "extracted"


class ResumeStoreError(Exception):
    """The database did not confirm the save. Carries no details on purpose: a database error
    message can quote the row it rejected, which would put resume text in the logs."""


def create_resume_run(db, user_id: str, resume: ExtractedResume) -> str:
    """Insert a row owned by `user_id` and return its id.

    `user_id` must be the id from the verified login token, never a value from the request.
    The original file is not kept, only the extracted text.
    """
    row = {
        "user_id": user_id,
        "file_type": resume.file_type,
        "page_count": resume.pages,
        "status": STATUS_EXTRACTED,
        "resume_text": resume.text,
    }
    try:
        result = db.table(TABLE).insert(row).execute()
        return str(result.data[0]["id"])
    except Exception:
        raise ResumeStoreError from None
# Columns the API may return.
SUMMARY_COLUMNS = "id,file_type,page_count,status,created_at"
DETAIL_COLUMNS = SUMMARY_COLUMNS + ",resume_text"


def list_resume_runs(db, user_id: str, limit: int) -> list[dict]:
    """Return the newest resumes owned by this user."""
    try:
        result = (
            db.table(TABLE)
            .select(SUMMARY_COLUMNS)
            .eq("user_id", user_id)
            .order("created_at", desc=True)
            .limit(limit)
            .execute()
        )
        return list(result.data)
    except Exception:
        raise ResumeStoreError from None


def get_resume_run(
    db, user_id: str, resume_id: str, include_text: bool = False
) -> dict | None:
    """Return one owned resume, or None if missing/not owned."""
    try:
        result = (
            db.table(TABLE)
            .select(DETAIL_COLUMNS if include_text else SUMMARY_COLUMNS)
            .eq("id", resume_id)
            .eq("user_id", user_id)
            .limit(1)
            .execute()
        )
        return result.data[0] if result.data else None
    except Exception:
        raise ResumeStoreError from None
