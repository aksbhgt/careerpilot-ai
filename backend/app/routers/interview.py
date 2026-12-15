import logging
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from app.ai.client import AiClient, AiError
from app.ai.deps import get_ai_client
from app.ai.interview import generate_questions
from app.ai.prompts import MAX_ROLE_CHARS, PromptInputError, clean_text
from app.ai.schemas import AnswerEvaluation
from app.auth import CurrentUserDep
from app.db import get_db
from app.errors import AppError
from app.interview_store import (
    InterviewStoreError,
    SessionLimitReached,
    count_sessions,
    create_session,
    get_session,
    list_sessions,
    session_limit,
)
from app.resume_store import ResumeStoreError, get_resume_plan, get_resume_run
from app.usage import (
    KIND_GENERATE,
    DailyLimitReached,
    UsageStoreError,
    limit_problem,
    reserved,
    usage_problem,
)

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api/interview", tags=["interview"])

DEFAULT_LIST_LIMIT = 50
MAX_LIST_LIMIT = 100
_NO_STORE = "private, no-store"


# ---------- request / response models ----------

class CreateSessionRequest(BaseModel):
    # Unknown fields (for example a smuggled user_id) are ignored, never used.
    model_config = ConfigDict(extra="ignore")

    role: str
    level: Literal["intern", "fresher", "junior"] = "fresher"
    focus: Literal["technical", "hr", "mixed"] = "mixed"
    count: int = Field(default=8, ge=5, le=10)
    resume_id: UUID | None = None

    @field_validator("role")
    @classmethod
    def _clean_role(cls, value: str) -> str:
        value = clean_text(value, MAX_ROLE_CHARS + 1)
        if not 2 <= len(value) <= MAX_ROLE_CHARS:
            raise ValueError(f"Role must be 2 to {MAX_ROLE_CHARS} characters.")
        return value


class SessionSummary(BaseModel):
    id: str
    role: str
    level: str | None
    focus: str | None
    status: str
    question_count: int | None
    overall_score: float | None
    resume_id: str | None
    created_at: datetime
    completed_at: datetime | None


class QuestionView(BaseModel):
    index: int
    text: str
    category: str
    difficulty: str
    hint: str | None = None  # shown only after the question has been answered


class AnswerView(BaseModel):
    index: int
    answer: str
    evaluation: AnswerEvaluation | None = None
    answered_at: datetime | None = None


class SessionDetail(SessionSummary):
    questions: list[QuestionView]
    answers: list[AnswerView]


class SessionList(BaseModel):
    items: list[SessionSummary]


# ---------- helpers ----------

def _problem(status_code: int, code: str, message: str) -> AppError:
    return AppError(status_code, code, message)


def _database_problem(message: str) -> AppError:
    log.error("Interview database operation failed")
    return _problem(503, "database_error", message)


def _summary(row: dict) -> SessionSummary:
    return SessionSummary(
        id=str(row["id"]),
        role=row["target_role"],
        level=row.get("level"),
        focus=row.get("focus"),
        status=row["status"],
        question_count=row.get("question_count"),
        overall_score=row.get("overall_score"),
        resume_id=str(row["resume_id"]) if row.get("resume_id") else None,
        created_at=row["created_at"],
        completed_at=row.get("completed_at"),
    )


def _answers(transcript) -> list[AnswerView]:
    """Read answers defensively: a malformed entry is skipped, never a 500."""
    raw = transcript.get("answers") if isinstance(transcript, dict) else None
    if not isinstance(raw, dict):
        return []
    views = []
    for key, item in raw.items():
        try:
            evaluation = item.get("evaluation")
            views.append(
                AnswerView(
                    index=int(key),
                    answer=item["answer"],
                    evaluation=AnswerEvaluation.model_validate(evaluation) if evaluation else None,
                    answered_at=item.get("answered_at"),
                )
            )
        except (AttributeError, KeyError, TypeError, ValueError, ValidationError):
            continue
    return sorted(views, key=lambda view: view.index)


def _questions(stored, answered: set[int]) -> list[QuestionView]:
    views = []
    for index, item in enumerate(stored if isinstance(stored, list) else []):
        try:
            views.append(
                QuestionView(
                    index=index,
                    text=item["text"],
                    category=item["category"],
                    difficulty=item["difficulty"],
                    hint=item.get("hint") if index in answered else None,
                )
            )
        except (AttributeError, KeyError, TypeError, ValueError, ValidationError):
            continue
    return views


def _detail(row: dict) -> SessionDetail:
    answers = _answers(row.get("transcript"))
    return SessionDetail(
        **_summary(row).model_dump(),
        questions=_questions(row.get("questions"), {a.index for a in answers}),
        answers=answers,
    )


def _generate_and_store(db, client: AiClient, user_id: str, body: CreateSessionRequest, resume_text):
    """Reserve quota, call the AI, store the session. Quota is returned on any failure."""
    with reserved(db, user_id, KIND_GENERATE):
        questions = generate_questions(
            client,
            role=body.role,
            level=body.level,
            focus=body.focus,
            count=body.count,
            resume_text=resume_text,
        )
        return create_session(
            db,
            user_id,
            role=body.role,
            level=body.level,
            focus=body.focus,
            resume_id=str(body.resume_id) if body.resume_id else None,
            questions=[
                {"text": q.text, "category": q.category, "difficulty": q.difficulty, "hint": q.hint}
                for q in questions
            ],
        )


def _session_limit_problem(limit: int):
    return _problem(
        409,
        "interview_limit_reached",
        f"You've reached your limit of {limit} saved interview sessions. "
        "Delete one to make room.",
    )


def _check_capacity_and_resume(db, user_id: str, resume_id: UUID | None):
    """Cheap checks first, so a rejected request never reserves quota or calls the AI."""
    plan = get_resume_plan(db, user_id)
    limit = session_limit(plan)
    if count_sessions(db, user_id) >= limit:
        raise _session_limit_problem(limit)
    if resume_id is None:
        return None
    # Ownership is part of the query: another user's resume looks like a missing one.
    resume = get_resume_run(db, user_id, str(resume_id), include_text=True)
    if resume is None:
        raise _problem(404, "not_found", "Resume not found.")
    return resume["resume_text"]


# ---------- routes ----------

@router.post("/sessions", response_model=SessionSummary, status_code=201)
async def create_interview_session(
    body: CreateSessionRequest,
    user: CurrentUserDep,
    response: Response,
    db=Depends(get_db),
    client: AiClient = Depends(get_ai_client),
):
    try:
        resume_text = await run_in_threadpool(
            _check_capacity_and_resume, db, user.id, body.resume_id
        )
    except (InterviewStoreError, ResumeStoreError):
        raise _database_problem("We couldn't start your session. Please try again.") from None

    try:
        row = await run_in_threadpool(
            _generate_and_store, db, client, user.id, body, resume_text
        )
    except DailyLimitReached as error:
        raise limit_problem(error) from None
    except UsageStoreError:
        raise usage_problem() from None
    except AiError as error:
        raise error.to_app_error() from None
    except PromptInputError:
        raise _problem(422, "validation_error", "Invalid request") from None
    except SessionLimitReached as error:
        raise _session_limit_problem(error.limit) from None
    except InterviewStoreError:
        raise _database_problem("We couldn't save your session. Please try again.") from None

    log.info("Interview session created: id=%s", row["id"])
    response.headers["Cache-Control"] = _NO_STORE
    return _summary(row)


@router.get("/sessions", response_model=SessionList)
async def list_interview_sessions(
    user: CurrentUserDep,
    response: Response,
    limit: Annotated[int, Query(ge=1, le=MAX_LIST_LIMIT)] = DEFAULT_LIST_LIMIT,
    db=Depends(get_db),
):
    try:
        rows = await run_in_threadpool(list_sessions, db, user.id, limit)
    except InterviewStoreError:
        raise _database_problem("We couldn't load your sessions. Please try again.") from None

    response.headers["Cache-Control"] = _NO_STORE
    return SessionList(items=[_summary(row) for row in rows])


@router.get("/sessions/{session_id:uuid}", response_model=SessionDetail)
async def read_interview_session(
    session_id: UUID,
    user: CurrentUserDep,
    response: Response,
    db=Depends(get_db),
):
    try:
        row = await run_in_threadpool(get_session, db, user.id, str(session_id))
    except InterviewStoreError:
        raise _database_problem("We couldn't load your session. Please try again.") from None

    if row is None:
        raise _problem(404, "not_found", "Interview session not found.")

    response.headers["Cache-Control"] = _NO_STORE
    return _detail(row)
