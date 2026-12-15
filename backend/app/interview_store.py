"""Database operations for interview sessions.

SECURITY: the database client bypasses row-level security, so every query here
filters by the verified user id. Callers never pass a user id from a request.
"""

TABLE = "interview_sessions"

SUMMARY_COLUMNS = (
    "id,target_role,level,focus,status,question_count,overall_score,"
    "resume_id,created_at,completed_at"
)
DETAIL_COLUMNS = SUMMARY_COLUMNS + ",questions,transcript"

SESSION_LIMITS = {"free": 20, "premium": 100}


class InterviewStoreError(Exception):
    """Database failure without exposing database details."""


def session_limit(plan: str) -> int:
    return SESSION_LIMITS.get(plan, SESSION_LIMITS["free"])


def count_sessions(db, user_id: str) -> int:
    try:
        result = db.table(TABLE).select("id").eq("user_id", user_id).execute()
        return len(result.data or [])
    except Exception:
        raise InterviewStoreError from None


class SessionLimitReached(Exception):
    """The user already holds the maximum number of saved sessions."""

    def __init__(self, limit: int):
        super().__init__(limit)
        self.limit = limit


def create_session(
    db,
    user_id: str,
    *,
    role: str,
    level: str,
    focus: str,
    resume_id: str | None,
    questions: list[dict],
) -> dict:
    """Atomically enforce the saved-session cap and insert the session.

    The count and insert run in one database transaction under a per-user lock
    (see supabase/interview_session_limit.sql), so concurrent creates cannot
    exceed the cap. Returns the stored summary row.
    """
    try:
        result = db.rpc(
            "create_interview_session_with_limit",
            {
                "p_user_id": user_id,
                "p_target_role": role,
                "p_level": level,
                "p_focus": focus,
                "p_resume_id": resume_id,
                "p_question_count": len(questions),
                "p_questions": questions,
            },
        ).execute()
        data = result.data
        if isinstance(data, list):
            data = data[0] if data else {}
        if not data.get("created"):
            raise SessionLimitReached(int(data.get("limit", SESSION_LIMITS["free"])))
        stored = data["row"]
        return {key: stored.get(key) for key in SUMMARY_COLUMNS.split(",")}
    except SessionLimitReached:
        raise
    except Exception:
        raise InterviewStoreError from None


def list_sessions(db, user_id: str, limit: int) -> list[dict]:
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
        raise InterviewStoreError from None


def get_session(db, user_id: str, session_id: str) -> dict | None:
    try:
        result = (
            db.table(TABLE)
            .select(DETAIL_COLUMNS)
            .eq("id", session_id)
            .eq("user_id", user_id)
            .limit(1)
            .execute()
        )
        return result.data[0] if result.data else None
    except Exception:
        raise InterviewStoreError from None
