"""Secure database operations for stored resumes."""

TABLE = "resume_runs"
PROFILE_TABLE = "profiles"
STATUS_EXTRACTED = "extracted"

SUMMARY_COLUMNS = "id,original_filename,file_type,page_count,status,created_at"
DETAIL_COLUMNS = SUMMARY_COLUMNS + ",resume_text"
ANALYSIS_COLUMNS = SUMMARY_COLUMNS + ",target_role,ats_score,analysis"
REPORT_COLUMNS = ANALYSIS_COLUMNS + ",improved"


class ResumeStoreError(Exception):
    """Database failure without exposing sensitive database details."""


class ResumeLimitReached(Exception):
    def __init__(self, limit: int):
        self.limit = limit
        super().__init__("Resume storage limit reached.")


def get_resume_plan(db, user_id: str) -> str:
    """Read the plan from the database, never from client input."""
    try:
        result = (
            db.table(PROFILE_TABLE)
            .select("plan")
            .eq("id", user_id)
            .limit(1)
            .execute()
        )
        return result.data[0]["plan"] if result.data else "free"
    except Exception:
        raise ResumeStoreError from None


def count_resume_runs(db, user_id: str) -> int:
    """Count only resumes belonging to the verified user."""
    try:
        result = (
            db.table(TABLE)
            .select("id")
            .eq("user_id", user_id)
            .execute()
        )
        return len(result.data or [])
    except Exception:
        raise ResumeStoreError from None


def create_resume_run(db, user_id: str, resume, original_filename: str | None = None) -> str:
    """Atomically enforce the plan limit and insert the resume."""
    try:
        result = db.rpc(
            "create_resume_run_with_limit",
            {
                "p_user_id": user_id,
                "p_file_type": resume.file_type,
                "p_page_count": resume.pages,
                "p_resume_text": resume.text,
                "p_original_filename": original_filename,
            },
        ).execute()

        data = result.data
        if isinstance(data, list):
            data = data[0] if data else {}

        if not data.get("created"):
            raise ResumeLimitReached(int(data.get("limit", 5)))

        return str(data["id"])
    except ResumeLimitReached:
        raise
    except Exception:
        raise ResumeStoreError from None


def list_resume_runs(db, user_id: str, limit: int) -> list[dict]:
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
    db, user_id: str, resume_id: str,
    include_text: bool = False, include_analysis: bool = False,
) -> dict | None:
    try:
        columns = (
            DETAIL_COLUMNS if include_text
            else REPORT_COLUMNS if include_analysis
            else SUMMARY_COLUMNS
        )
        result = (
            db.table(TABLE)
            .select(columns)
            .eq("id", resume_id)
            .eq("user_id", user_id)
            .limit(1)
            .execute()
        )
        return result.data[0] if result.data else None
    except Exception:
        raise ResumeStoreError from None



def get_resume_improvement(db, user_id: str, resume_id: str) -> dict | None:
    """Read only the saved improvement for a resume owned by this user."""
    try:
        result = (
            db.table(TABLE)
            .select("id,improved")
            .eq("id", resume_id)
            .eq("user_id", user_id)
            .limit(1)
            .execute()
        )
        return result.data[0] if result.data else None
    except Exception:
        raise ResumeStoreError from None


def delete_resume_run(db, user_id: str, resume_id: str) -> bool:
    """Delete only a resume owned by this user."""
    try:
        result = (
            db.table(TABLE)
            .delete()
            .eq("id", resume_id)
            .eq("user_id", user_id)
            .select("id")
            .execute()
        )
        return bool(result.data)
    except Exception:
        raise ResumeStoreError from None



def save_resume_analysis(
    db, user_id: str, resume_id: str, role: str, analysis
) -> bool:
    """Atomically save a validated report, scoped to its verified owner."""
    try:
        result = (
            db.table(TABLE)
            .update({
                "target_role": role,
                "ats_score": analysis.ats_score,
                "analysis": analysis.model_dump(),
                "status": "analyzed",
            })
            .eq("id", resume_id)
            .eq("user_id", user_id)
            .select("id")
            .execute()
        )
        return bool(result.data)
    except Exception:
        raise ResumeStoreError from None



def save_resume_improvement(
    db, user_id: str, resume_id: str, improvement
) -> bool:
    """Save only the improved version, scoped to its verified owner."""
    try:
        result = (
            db.table(TABLE)
            .update({"improved": improvement.model_dump()})
            .eq("id", resume_id)
            .eq("user_id", user_id)
            .select("id")
            .execute()
        )
        return bool(result.data)
    except Exception:
        raise ResumeStoreError from None
