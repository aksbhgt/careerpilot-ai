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
    transcript: dict | None = None,
) -> dict:
    """Atomically enforce the saved-session cap and insert the session.

    The count and insert run in one database transaction under a per-user lock
    (see supabase/interview_session_limit.sql), so concurrent creates cannot
    exceed the cap. Returns the stored summary row.
    """
    try:
        payload = {
            "p_user_id": user_id,
            "p_target_role": role,
            "p_level": level,
            "p_focus": focus,
            "p_resume_id": resume_id,
            "p_question_count": len(questions),
            "p_questions": questions,
        }
        # Backward compatible: only include transcript when provided; older SQL
        # functions may not accept this arg, so fall back on signature mismatch.
        if transcript is not None:
            payload["p_transcript"] = transcript
        try:
            result = db.rpc("create_interview_session_with_limit", payload).execute()
        except Exception:
            if transcript is not None and "p_transcript" in payload:
                # Fallback for deployments where RPC hasn't been updated.
                payload.pop("p_transcript", None)
                result = db.rpc("create_interview_session_with_limit", payload).execute()
                # Best-effort: attach transcript metadata after create (same user-owned row).
                data = result.data
                if isinstance(data, list):
                    data = data[0] if data else {}
                if data.get("created") and data.get("row", {}).get("id"):
                    try:
                        db.table(TABLE).update({"transcript": transcript}).eq("id", data["row"]["id"]).eq("user_id", user_id).execute()
                    except Exception:
                        pass
                # continue with normal processing below
                if isinstance(data, list):
                    data = data[0] if data else {}
                if not data.get("created"):
                    raise SessionLimitReached(int(data.get("limit", SESSION_LIMITS["free"])))
                stored = data["row"]
                return {key: stored.get(key) for key in SUMMARY_COLUMNS.split(",")}
            raise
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


def _rpc_row(result) -> dict:
    """Normalize a Supabase RPC result without exposing database details."""
    data = result.data
    if isinstance(data, list):
        data = data[0] if data else {}
    if not isinstance(data, dict):
        raise InterviewStoreError
    return data


def claim_answer(
    db, user_id: str, session_id: str, question_index: int, claim_token: str
) -> dict:
    """Atomically claim one unanswered question for evaluation."""
    try:
        result = db.rpc(
            "claim_interview_answer",
            {
                "p_user_id": user_id,
                "p_session_id": session_id,
                "p_question_index": question_index,
                "p_claim_token": claim_token,
            },
        ).execute()
        return _rpc_row(result)
    except Exception:
        raise InterviewStoreError from None


def finalize_answer(
    db,
    user_id: str,
    session_id: str,
    question_index: int,
    claim_token: str,
    answer: str,
    evaluation: dict,
) -> dict:
    """Atomically persist an answer, evaluation, and session completion state."""
    try:
        result = db.rpc(
            "finalize_interview_answer",
            {
                "p_user_id": user_id,
                "p_session_id": session_id,
                "p_question_index": question_index,
                "p_claim_token": claim_token,
                "p_answer": answer,
                "p_evaluation": evaluation,
            },
        ).execute()
        return _rpc_row(result)
    except Exception:
        raise InterviewStoreError from None


def release_answer_claim(
    db, user_id: str, session_id: str, question_index: int, claim_token: str
) -> None:
    """Release only this request's claim; cleanup failures are safely ignored."""
    try:
        db.rpc(
            "release_interview_answer_claim",
            {
                "p_user_id": user_id,
                "p_session_id": session_id,
                "p_question_index": question_index,
                "p_claim_token": claim_token,
            },
        ).execute()
    except Exception:
        # The database claim expires automatically and can then be recovered.
        pass

def delete_session(db, user_id: str, session_id: str) -> bool:
    """Delete one user-owned session. Returns True when a row was deleted."""
    try:
        result = (
            db.table(TABLE)
            .delete()
            .eq("id", session_id)
            .eq("user_id", user_id)
            .execute()
        )
        return bool(result.data)
    except Exception:
        raise InterviewStoreError from None
