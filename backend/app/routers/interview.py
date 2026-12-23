import logging
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, Query, Response
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from app.ai.client import AiClient, AiError
from app.ai.deps import get_ai_client
from app.ai.interview import evaluate_answer, generate_questions
from app.ai.metrics import log_perf, ms, now
from app.ai.prompts import MAX_ANSWER_CHARS, MAX_ROLE_CHARS, PromptInputError, clean_text
from app.ai.schemas import AnswerEvaluation
from app.auth import CurrentUserDep
from app.db import get_db
from app.errors import AppError
from app.interview_store import (
    InterviewStoreError,
    SessionLimitReached,
    count_sessions,
    claim_answer,
    create_session,
    delete_session_if_in_progress,
    finalize_answer,
    get_session,
    list_sessions,
    release_answer_claim,
    session_limit,
)
from app.resume_store import ResumeStoreError, get_resume_plan, get_resume_run
from app.usage import (
    KIND_EVALUATE,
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
    # Legacy value kept for compatibility; new UI also sends one of these mapped values.
    level: Literal["intern", "fresher", "junior", "0_1_years", "1_3_years", "3_5_years", "5_plus_years"] = "fresher"
    # Legacy focus kept for compatibility; interview_type is preferred.
    focus: Literal["technical", "hr", "mixed"] = "mixed"
    interview_type: Literal["technical", "hr", "behavioral", "mixed"] | None = None
    difficulty: Literal["easy", "balanced", "challenging"] = "balanced"
    count: int = Field(default=10, ge=5, le=15)
    resume_id: UUID | None = None
    focus_areas: list[str] = Field(default_factory=list, max_length=8)
    custom_focus: str | None = None
    job_description: str | None = None

    @field_validator("role")
    @classmethod
    def _clean_role(cls, value: str) -> str:
        value = clean_text(value, MAX_ROLE_CHARS + 1)
        if not 2 <= len(value) <= MAX_ROLE_CHARS:
            raise ValueError(f"Role must be 2 to {MAX_ROLE_CHARS} characters.")
        return value

    @field_validator("focus_areas")
    @classmethod
    def _clean_focus_areas(cls, value: list[str]) -> list[str]:
        cleaned = []
        seen = set()
        for item in value:
            text = clean_text(str(item), 40)
            if not text:
                continue
            key = text.casefold()
            if key in seen:
                continue
            seen.add(key)
            cleaned.append(text)
            if len(cleaned) >= 8:
                break
        return cleaned

    @field_validator("custom_focus")
    @classmethod
    def _clean_custom_focus(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = clean_text(value, 121)
        return value or None

    @field_validator("job_description")
    @classmethod
    def _clean_job_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = clean_text(value, 3501)
        if len(value) > 3500:
            raise ValueError("Job description is too long.")
        return value or None


class SessionSummary(BaseModel):
    id: str
    role: str
    level: str | None
    focus: str | None
    # Additive fields for upgraded setup (older sessions may return null/defaults).
    experience_level: str | None = None
    interview_type: str | None = None
    difficulty: str | None = None
    focus_areas: list[str] = Field(default_factory=list)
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


class SessionReport(BaseModel):
    overall_score: float | None = None
    answered_count: int = 0
    question_count: int = 0
    completion_percent: int = 0
    dimension_averages: dict[str, float] = Field(default_factory=dict)
    strongest_areas: list[str] = Field(default_factory=list)
    weakest_areas: list[str] = Field(default_factory=list)
    questions_to_improve: list[dict] = Field(default_factory=list)
    recommended_topics: list[str] = Field(default_factory=list)
    next_steps: list[str] = Field(default_factory=list)
    summary: str = ""


class SessionDetail(SessionSummary):
    questions: list[QuestionView]
    answers: list[AnswerView]
    report: SessionReport | None = None


class SessionList(BaseModel):
    items: list[SessionSummary]


class SubmitAnswerRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    question_index: int = Field(ge=0)
    answer: str = Field(min_length=1, max_length=MAX_ANSWER_CHARS)

    @field_validator("answer")
    @classmethod
    def _clean_answer(cls, value: str) -> str:
        value = clean_text(value, MAX_ANSWER_CHARS + 1)
        if not value:
            raise ValueError("Answer cannot be empty.")
        if len(value) > MAX_ANSWER_CHARS:
            raise ValueError(f"Answer must not exceed {MAX_ANSWER_CHARS} characters.")
        return value


class AnswerSubmissionResponse(BaseModel):
    index: int
    answer: str
    evaluation: AnswerEvaluation
    status: str
    answered_count: int
    question_count: int
    overall_score: float | None


class AnswerSubmissionConflict(Exception):
    def __init__(self, status: str):
        self.status = status
        super().__init__(status)


# ---------- helpers ----------

def _problem(status_code: int, code: str, message: str) -> AppError:
    return AppError(status_code, code, message)


def _database_problem(message: str) -> AppError:
    log.error("Interview database operation failed")
    return _problem(503, "database_error", message)


def _settings(row: dict) -> dict:
    t = row.get("transcript")
    if isinstance(t, dict) and isinstance(t.get("settings"), dict):
        return t["settings"]
    return {}


def _summary(row: dict) -> SessionSummary:
    settings = _settings(row)
    focus_areas = settings.get("focus_areas")
    if not isinstance(focus_areas, list):
        focus_areas = []
    focus_areas = [str(x) for x in focus_areas if isinstance(x, str) and x.strip()][:8]
    return SessionSummary(
        id=str(row["id"]),
        role=row["target_role"],
        level=row.get("level"),
        focus=row.get("focus"),
        experience_level=settings.get("experience_level") or row.get("level"),
        interview_type=settings.get("interview_type") or row.get("focus"),
        difficulty=settings.get("difficulty") or "balanced",
        focus_areas=focus_areas,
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


DIMENSION_LABELS = {
    "technical_correctness": "Technical correctness",
    "relevance": "Relevance",
    "clarity_structure": "Clarity & structure",
    "depth_understanding": "Depth of understanding",
    "communication": "Communication",
}


def _build_report(row: dict, questions: list[QuestionView], answers: list[AnswerView]) -> SessionReport | None:
    total = len(questions)
    if total == 0:
        return None
    answered = [a for a in answers if a.evaluation is not None]
    answered_count = len(answered)
    completion_percent = int(round((answered_count / total) * 100)) if total else 0

    dim_sums: dict[str, list[int]] = {k: [] for k in DIMENSION_LABELS}
    weak_questions = []
    recommended = []
    seen_topics = set()

    for ans in answered:
        ev = ans.evaluation
        q = next((qq for qq in questions if qq.index == ans.index), None)
        qtext = q.text if q else f"Question {ans.index + 1}"
        # collect dimensions; fallback to overall score when missing
        dims = ev.dimension_scores or {}
        for k in DIMENSION_LABELS:
            if k in dims:
                dim_sums[k].append(dims[k])
            else:
                # For HR questions, avoid using score as technical_correctness proxy if absent.
                if k == "technical_correctness" and q and q.category == "hr":
                    continue
                dim_sums[k].append(ev.score)

        if ev.score < 7:
            weak_questions.append({
                "index": ans.index,
                "question": qtext,
                "score": ev.score,
                "category": q.category if q else None,
            })
        # recommended topics from missing concepts / gaps
        for concept in (ev.missing_concepts or [])[:3] or (ev.gaps or [])[:2]:
            key = concept.strip().casefold()
            if not key or key in seen_topics:
                continue
            seen_topics.add(key)
            recommended.append(concept.strip())
        if ev.score < 7 and q:
            topic = f"Practice {q.category} questions: {qtext[:70]}"
            key = topic.casefold()
            if key not in seen_topics:
                seen_topics.add(key)
                recommended.append(topic)

    dimension_averages = {k: round(sum(v) / len(v), 1) for k, v in dim_sums.items() if v}
    # strongest/weakest (based only on evaluated answers; no overlap)
    sorted_dims = sorted(dimension_averages.items(), key=lambda kv: kv[1], reverse=True)
    strongest = [DIMENSION_LABELS[k] for k, v in sorted_dims[:2] if v >= 7]
    weakest = [DIMENSION_LABELS[k] for k, v in sorted(sorted_dims, key=lambda kv: kv[1]) if v < 8 and DIMENSION_LABELS[k] not in strongest][:2]

    next_steps = []
    if answered_count == 0:
        next_steps = ["Start answering questions to get a personalized report."]
    else:
        if weakest:
            next_steps.append(f"Focus on improving: {', '.join(weakest[:2])}.")
        if weak_questions:
            next_steps.append("Re-attempt the low-scoring questions using the suggested improved answers.")
        if recommended:
            next_steps.append("Revise the recommended topics and practice with a fresh session.")
        if not next_steps:
            next_steps.append("Great work. Try a harder difficulty or a different interview type.")

    # overall score: use stored if present/completed, else compute only from answered evaluations
    overall = row.get("overall_score")
    if overall is None and answered_count > 0:
        overall = round(sum(a.evaluation.score for a in answered) / answered_count, 1)

    if answered_count == 0:
        summary = "No answers submitted yet. Your report will appear after you submit an answer."
    elif answered_count < total:
        summary = "Progress report based on submitted answers only. Complete the session for a full report."
    else:
        summary = "Session complete. Review your strengths and focus areas below."

    return SessionReport(
        overall_score=overall,
        answered_count=answered_count,
        question_count=total,
        completion_percent=completion_percent,
        dimension_averages=dimension_averages,
        strongest_areas=strongest,
        weakest_areas=weakest,
        questions_to_improve=weak_questions[:10],
        recommended_topics=recommended[:8],
        next_steps=next_steps[:5],
        summary=summary,
    )


def _detail(row: dict) -> SessionDetail:
    answers = _answers(row.get("transcript"))
    questions = _questions(row.get("questions"), {a.index for a in answers})
    return SessionDetail(
        **_summary(row).model_dump(),
        questions=questions,
        answers=answers,
        report=_build_report(row, questions, answers),
    )


def _legacy_level(value: str) -> str:
    # DB column is constrained to legacy values; keep it compatible.
    if value in {"intern", "fresher", "junior"}:
        return value
    # Map newer experience options to closest legacy bucket.
    if value in {"0_1_years", "1_3_years", "3_5_years", "5_plus_years"}:
        return "junior" if value != "0_1_years" else "fresher"
    return "fresher"


def _legacy_focus(interview_type: str) -> str:
    # DB focus column is constrained to technical/hr/mixed.
    if interview_type == "technical":
        return "technical"
    if interview_type in {"hr", "behavioral"}:
        return "hr"
    return "mixed"


def _merged_focus_areas(body: CreateSessionRequest) -> list[str]:
    areas = list(body.focus_areas)
    if body.custom_focus:
        custom = clean_text(body.custom_focus, 40)
        if custom and all(custom.casefold() != a.casefold() for a in areas):
            if len(areas) < 8:
                areas.append(custom)
    return areas


def _generate_and_store(
    db, client: AiClient, user_id: str, body: CreateSessionRequest,
    resume_text, plan: str | None,
):
    """Reserve quota, call the AI, store the session. Quota is returned on any failure."""
    interview_type = body.interview_type or body.focus or "mixed"
    focus_areas = _merged_focus_areas(body)
    legacy_level = _legacy_level(body.level)
    legacy_focus = _legacy_focus(interview_type)
    settings = {
        "experience_level": body.level,
        "interview_type": interview_type,
        "difficulty": body.difficulty,
        "focus_areas": focus_areas,
        "has_job_description": bool(body.job_description),
    }
    quota_ms = 0
    ai_ms = 0
    save_ms = 0
    t_quota = now()
    with reserved(db, user_id, KIND_GENERATE, plan=plan):
        quota_ms = ms(t_quota)
        t_ai = now()
        questions = generate_questions(
            client,
            role=body.role,
            level=body.level,
            focus=legacy_focus,
            interview_type=interview_type,
            difficulty=body.difficulty,
            focus_areas=focus_areas,
            job_description=body.job_description,
            count=body.count,
            resume_text=resume_text,
        )
        ai_ms = ms(t_ai)
        t_save = now()
        row = create_session(
            db,
            user_id,
            role=body.role,
            level=legacy_level,
            focus=legacy_focus,
            resume_id=str(body.resume_id) if body.resume_id else None,
            questions=[
                {"text": q.text, "category": q.category, "difficulty": q.difficulty, "hint": q.hint}
                for q in questions
            ],
            transcript={"settings": settings, "answers": {}},
        )
        save_ms = ms(t_save)
        return row, {"quota_ms": quota_ms, "ai_ms": ai_ms, "save_ms": save_ms}


def _question_category(db, user_id: str, session_id: str, question_index: int) -> str | None:
    try:
        row = get_session(db, user_id, session_id)
    except InterviewStoreError:
        return None
    if not row:
        return None
    questions = row.get("questions")
    if not isinstance(questions, list) or question_index < 0 or question_index >= len(questions):
        return None
    q = questions[question_index]
    if isinstance(q, dict) and q.get("category") in {"technical", "hr"}:
        return q["category"]
    return None


def _evaluate_and_store(
    db,
    client: AiClient,
    user_id: str,
    session_id: str,
    question_index: int,
    claim_token: str,
    claim: dict,
    answer: str,
):
    saved = False
    quota_ms = 0
    ai_ms = 0
    save_ms = 0
    category_lookup_ms = 0
    try:
        t_cat = now()
        category = claim.get("category") or _question_category(db, user_id, session_id, question_index)
        category_lookup_ms = ms(t_cat)
        t_quota = now()
        with reserved(db, user_id, KIND_EVALUATE):
            quota_ms = ms(t_quota)
            t_ai = now()
            evaluation = evaluate_answer(
                client,
                role=claim["role"],
                question=claim["question"],
                answer=answer,
                hint=claim.get("hint"),
                category=category,
            )
            ai_ms = ms(t_ai)
            t_save = now()
            result = finalize_answer(
                db,
                user_id,
                session_id,
                question_index,
                claim_token,
                answer,
                evaluation.model_dump(),
            )
            save_ms = ms(t_save)
            if result.get("status") != "saved":
                raise AnswerSubmissionConflict(result.get("status", "conflict"))
            saved = True
            return evaluation, result, {
                "quota_ms": quota_ms,
                "ai_ms": ai_ms,
                "save_ms": save_ms,
                "preprocess_ms": category_lookup_ms,
            }
    finally:
        if not saved:
            release_answer_claim(
                db, user_id, session_id, question_index, claim_token
            )


def _answer_conflict_problem(status: str) -> AppError:
    if status == "not_found":
        return _problem(404, "not_found", "Interview session not found.")
    if status == "invalid_question":
        return _problem(422, "invalid_question", "Question index is invalid.")
    if status == "already_answered":
        return _problem(409, "already_answered", "This question has already been answered.")
    if status == "session_closed":
        return _problem(409, "session_completed", "This interview session is already completed.")
    if status == "already_submitting":
        return _problem(409, "answer_in_progress", "An answer for this question is already being evaluated.")
    if status == "claim_expired":
        return _problem(409, "answer_claim_expired", "This submission expired. Please submit your answer again.")
    return _problem(409, "answer_conflict", "This answer could not be submitted. Please try again.")


def _session_limit_problem(limit: int):
    return _problem(
        409,
        "interview_limit_reached",
        f"You've reached your limit of {limit} saved interview sessions. "
        "Delete one to make room.",
    )


def _check_capacity_and_resume(db, user_id: str, resume_id: UUID | None):
    """Cheap checks first, so a rejected request never reserves quota or calls the AI.

    Returns the fetched plan as well so quota reservation in the same request
    reuses it instead of reading the profile again.
    """
    plan = get_resume_plan(db, user_id)
    limit = session_limit(plan)
    if count_sessions(db, user_id) >= limit:
        raise _session_limit_problem(limit)
    if resume_id is None:
        return None, plan
    # Ownership is part of the query: another user's resume looks like a missing one.
    resume = get_resume_run(db, user_id, str(resume_id), include_text=True)
    if resume is None:
        raise _problem(404, "not_found", "Resume not found.")
    return resume["resume_text"], plan


# ---------- routes ----------

@router.post("/sessions", response_model=SessionSummary, status_code=201)
async def create_interview_session(
    body: CreateSessionRequest,
    user: CurrentUserDep,
    response: Response,
    db=Depends(get_db),
    client: AiClient = Depends(get_ai_client),
):
    started = now()
    precheck_ms = 0
    quota_ms = 0
    ai_ms = 0
    save_ms = 0
    outcome = "failure"
    error_code = None
    try:
        t_precheck = now()
        try:
            resume_text, plan = await run_in_threadpool(
                _check_capacity_and_resume, db, user.id, body.resume_id
            )
        except (InterviewStoreError, ResumeStoreError):
            raise _database_problem("We couldn't start your session. Please try again.") from None
        precheck_ms = ms(t_precheck)

        try:
            row, timings = await run_in_threadpool(
                _generate_and_store, db, client, user.id, body, resume_text, plan
            )
            quota_ms = timings.get("quota_ms", 0)
            ai_ms = timings.get("ai_ms", 0)
            save_ms = timings.get("save_ms", 0)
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
        outcome = "success"
        return _summary(row)
    except AppError as error:
        error_code = error.code
        raise
    except Exception:
        error_code = "unexpected"
        raise
    finally:
        log_perf(
            "ai.feature",
            feature="interview_generate",
            operation="endpoint",
            outcome=outcome,
            total_ms=ms(started),
            fetch_ms=precheck_ms,
            quota_ms=quota_ms,
            ai_ms=ai_ms,
            save_ms=save_ms,
            error_code=error_code,
        )


@router.post(
    "/sessions/{session_id:uuid}/answers",
    response_model=AnswerSubmissionResponse,
)
async def submit_interview_answer(
    session_id: UUID,
    body: SubmitAnswerRequest,
    user: CurrentUserDep,
    response: Response,
    db=Depends(get_db),
    client: AiClient = Depends(get_ai_client),
):
    started = now()
    claim_ms = 0
    quota_ms = 0
    ai_ms = 0
    save_ms = 0
    preprocess_ms = 0
    outcome = "failure"
    error_code = None
    claim_token = str(uuid4())
    session_id_text = str(session_id)

    try:
        t_claim = now()
        try:
            claim = await run_in_threadpool(
                claim_answer,
                db,
                user.id,
                session_id_text,
                body.question_index,
                claim_token,
            )
        except InterviewStoreError:
            raise _database_problem("We couldn't submit your answer. Please try again.") from None
        claim_ms = ms(t_claim)

        if claim.get("status") == "invalid_session_data":
            raise _database_problem(
                "This interview session contains invalid data. Please contact support."
            )

        if claim.get("status") != "claimed":
            raise _answer_conflict_problem(claim.get("status", "conflict"))

        try:
            evaluation, result, timings = await run_in_threadpool(
                _evaluate_and_store,
                db,
                client,
                user.id,
                session_id_text,
                body.question_index,
                claim_token,
                claim,
                body.answer,
            )
            quota_ms = timings.get("quota_ms", 0)
            ai_ms = timings.get("ai_ms", 0)
            save_ms = timings.get("save_ms", 0)
            preprocess_ms = timings.get("preprocess_ms", 0)
        except DailyLimitReached as error:
            raise limit_problem(error) from None
        except UsageStoreError:
            raise usage_problem() from None
        except AiError as error:
            raise error.to_app_error() from None
        except PromptInputError:
            raise _problem(422, "validation_error", "Invalid answer.") from None
        except InterviewStoreError:
            raise _database_problem("We couldn't save your evaluation. Please try again.") from None
        except AnswerSubmissionConflict as error:
            raise _answer_conflict_problem(error.status) from None

        response.headers["Cache-Control"] = _NO_STORE
        outcome = "success"
        return AnswerSubmissionResponse(
            index=body.question_index,
            answer=body.answer,
            evaluation=evaluation,
            status="completed" if result["completed"] else "in_progress",
            answered_count=result["answered_count"],
            question_count=result["question_count"],
            overall_score=result["overall_score"],
        )
    except AppError as error:
        error_code = error.code
        raise
    except Exception:
        error_code = "unexpected"
        raise
    finally:
        log_perf(
            "ai.feature",
            feature="interview_evaluate",
            operation="endpoint",
            outcome=outcome,
            total_ms=ms(started),
            fetch_ms=claim_ms,
            preprocess_ms=preprocess_ms,
            quota_ms=quota_ms,
            ai_ms=ai_ms,
            save_ms=save_ms,
            error_code=error_code,
        )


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


@router.delete("/sessions/{session_id:uuid}")
async def delete_interview_session(
    session_id: UUID,
    user: CurrentUserDep,
    response: Response,
    db=Depends(get_db),
):
    try:
        result = await run_in_threadpool(
            delete_session_if_in_progress, db, user.id, str(session_id)
        )
    except InterviewStoreError:
        raise _database_problem("We couldn't cancel your session. Please try again.") from None

    if result == "not_found":
        raise _problem(404, "not_found", "Interview session not found.")
    if result == "completed":
        raise _problem(409, "conflict", "Completed interview sessions can't be cancelled.")
    if result != "deleted":
        raise _database_problem("We couldn't cancel your session. Please try again.")

    response.headers["Cache-Control"] = _NO_STORE
    return {"deleted": True, "id": str(session_id)}
