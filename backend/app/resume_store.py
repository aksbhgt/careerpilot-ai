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
