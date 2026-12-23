import logging
import threading
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, UploadFile
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, ConfigDict, field_validator

from app.ai.client import AiClient, AiError
from app.ai.deps import get_ai_client
from app.ai.document_type import validate_resume_document
from app.ai.metrics import log_perf, ms, now
from app.ai.prompts import MAX_ROLE_CHARS, PromptInputError, clean_text
from app.ai.resume import analyze_resume
from app.ai.improve import improve_resume
from app.ai.schemas import ImprovedResume, ResumeAnalysis
from app.resume_export import build_resume_pdf
from app.resume_docx_export import build_resume_docx

from app.auth import CurrentUserDep
from app.config import Settings, get_settings
from app.db import get_db
from app.errors import AppError
from app.resume_files import ExtractedResume, ResumeFileError, extract_resume_text
from app.usage import (
    KIND_ANALYZE, KIND_IMPROVE, DailyLimitReached, UsageStoreError,
    limit_problem, reserved, usage_problem,
)

from app.resume_store import (
    ResumeLimitReached,
    ResumeStoreError,
    count_resume_runs,
    create_resume_run,
    delete_resume_run,
    get_resume_plan,
    get_resume_run,
    get_resume_improvement,
    list_resume_runs,
    save_resume_analysis,
    save_resume_improvement,
)

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api/resume", tags=["resume"])

CHUNK_BYTES = 64 * 1024
_extraction_slots = threading.BoundedSemaphore(2)

_STATUS_BY_CODE = {"file_too_large": 413, "unsupported_type": 415}
DEFAULT_LIST_LIMIT = 50
MAX_LIST_LIMIT = 100
_NO_STORE = "private, no-store"
PLAN_LIMITS = {"free": 5, "premium": 50}


class UploadResponse(BaseModel):
    id: str
    file_type: Literal["pdf", "docx"]
    page_count: int | None
    status: Literal["extracted"]


class ResumeSummary(BaseModel):
    id: str
    original_filename: str | None = None
    file_type: Literal["pdf", "docx"]
    page_count: int | None
    status: str
    created_at: datetime


class ResumeList(BaseModel):
    items: list[ResumeSummary]


class ResumeDetail(ResumeSummary):
    text: str | None = None
    target_role: str | None = None
    ats_score: int | None = None
    analysis: ResumeAnalysis | None = None
    improved: ImprovedResume | None = None


class AnalyzeResumeRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")

    role: str

    @field_validator("role")
    @classmethod
    def validate_role(cls, value: str) -> str:
        role = clean_text(value, MAX_ROLE_CHARS)
        if len(role) < 2:
            raise ValueError("Target role must contain at least 2 characters.")
        return role


class ResumeAnalysisResponse(BaseModel):
    id: str
    status: Literal["analyzed"]
    target_role: str
    ats_score: int
    analysis: ResumeAnalysis


class ResumeImprovementResponse(BaseModel):
    id: str
    improved: ImprovedResume


def _problem(status_code: int, code: str, message: str) -> AppError:
    return AppError(status_code, code, message)


def _database_problem(message: str) -> AppError:
    log.error("Resume database operation failed")
    return _problem(503, "database_error", message)

def _limit_problem(limit: int) -> AppError:
    return _problem(
        409,
        "resume_limit_reached",
        f"Your resume storage limit of {limit} has been reached. Delete a resume or upgrade your plan.",
    )


async def _read_capped(file: UploadFile, max_bytes: int) -> bytes:
    data = bytearray()
    while chunk := await file.read(CHUNK_BYTES):
        data += chunk
        if len(data) > max_bytes:
            raise ResumeFileError(
                "file_too_large",
                f"The file is larger than {max_bytes // (1024 * 1024)} MB.",
            )
    return bytes(data)


def _extract(data: bytes, max_bytes: int) -> ExtractedResume:
    with _extraction_slots:
        return extract_resume_text(data, max_bytes)


@router.post("/upload", response_model=UploadResponse, status_code=201)
async def upload_resume(
    user: CurrentUserDep,
    file: UploadFile,
    settings: Annotated[Settings, Depends(get_settings)],
    db=Depends(get_db),
):
    original_filename = file.filename

    # Check the current plan and capacity before reading or extracting the file.
    try:
        plan, count = await run_in_threadpool(
            lambda: (
                get_resume_plan(db, user.id),
                count_resume_runs(db, user.id),
            )
        )
    except ResumeStoreError:
        await file.close()
        raise _database_problem("We couldn't save your resume. Please try again.") from None

    limit = PLAN_LIMITS.get(plan, PLAN_LIMITS["free"])
    if count >= limit:
        await file.close()
        raise _limit_problem(limit)

    try:
        data = await _read_capped(file, settings.max_upload_bytes)
        extracted = await run_in_threadpool(
            _extract, data, settings.max_upload_bytes
        )
    except ResumeFileError as error:
        log.info("Resume upload rejected: %s", error.code)
        raise _problem(
            _STATUS_BY_CODE.get(error.code, 422),
            error.code,
            error.message,
        ) from None
    finally:
        await file.close()

    try:
        run_id = await run_in_threadpool(
            create_resume_run, db, user.id, extracted, original_filename
        )
    except ResumeLimitReached as error:
        raise _limit_problem(error.limit) from None
    except ResumeStoreError:
        raise _database_problem("We couldn't save your resume. Please try again.") from None

    log.info("Resume upload stored: run=%s type=%s", run_id, extracted.file_type)
    return UploadResponse(
        id=run_id,
        file_type=extracted.file_type,
        page_count=extracted.pages,
        status="extracted",
    )


@router.get("", response_model=ResumeList)
async def list_resumes(
    user: CurrentUserDep,
    response: Response,
    limit: Annotated[int, Query(ge=1, le=MAX_LIST_LIMIT)] = DEFAULT_LIST_LIMIT,
    db=Depends(get_db),
):
    try:
        rows = await run_in_threadpool(list_resume_runs, db, user.id, limit)
    except ResumeStoreError:
        raise _database_problem("We couldn't load your resumes. Please try again.") from None

    response.headers["Cache-Control"] = _NO_STORE
    return ResumeList(items=[ResumeSummary(**row) for row in rows])


def _analyze_and_store(
    db, client: AiClient, user_id: str, resume_id: str,
    role: str, resume_text: str,
) -> tuple[ResumeAnalysis, dict]:
    quota_ms = 0
    ai_ms = 0
    save_ms = 0
    t_quota = now()
    with reserved(db, user_id, KIND_ANALYZE):
        quota_ms = ms(t_quota)
        t_ai = now()
        analysis = analyze_resume(
            client, role=role, resume_text=resume_text
        )
        ai_ms = ms(t_ai)
        t_save = now()
        saved = save_resume_analysis(
            db, user_id, resume_id, role, analysis
        )
        save_ms = ms(t_save)
        if not saved:
            raise ResumeStoreError
        return analysis, {"quota_ms": quota_ms, "ai_ms": ai_ms, "save_ms": save_ms}


@router.post(
    "/{resume_id:uuid}/analyze",
    response_model=ResumeAnalysisResponse,
)
async def analyze_saved_resume(
    resume_id: UUID,
    body: AnalyzeResumeRequest,
    user: CurrentUserDep,
    response: Response,
    db=Depends(get_db),
    client: AiClient = Depends(get_ai_client),
):
    started = now()
    fetch_ms = 0
    validate_ms = 0
    quota_ms = 0
    ai_ms = 0
    save_ms = 0
    outcome = "failure"
    error_code = None
    try:
        # Verify ownership before reserving quota or calling the AI provider.
        t_fetch = now()
        try:
            resume = await run_in_threadpool(
                get_resume_run, db, user.id, str(resume_id), True
            )
        except ResumeStoreError:
            raise _database_problem(
                "We couldn't load your resume. Please try again."
            ) from None
        fetch_ms = ms(t_fetch)

        if resume is None:
            raise _problem(404, "not_found", "Resume not found.")

        t_validate = now()
        document_check = validate_resume_document(resume["resume_text"])
        validate_ms = ms(t_validate)
        if not document_check.is_resume:
            raise _problem(
                422,
                "invalid_document",
                "This file doesn't appear to be a resume or CV. Upload a resume that includes your education, skills, projects, or work experience.",
            )

        try:
            analysis, timings = await run_in_threadpool(
                _analyze_and_store,
                db, client, user.id, str(resume_id),
                body.role, resume["resume_text"],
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
            raise _problem(
                422, "invalid_input", "The resume or target role could not be analysed."
            ) from None
        except ResumeStoreError:
            raise _database_problem(
                "We couldn't save your analysis. Please try again."
            ) from None

        response.headers["Cache-Control"] = _NO_STORE
        outcome = "success"
        return ResumeAnalysisResponse(
            id=str(resume_id),
            status="analyzed",
            target_role=body.role,
            ats_score=analysis.ats_score,
            analysis=analysis,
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
            feature="resume_analyze",
            operation="endpoint",
            outcome=outcome,
            total_ms=ms(started),
            fetch_ms=fetch_ms,
            preprocess_ms=validate_ms,
            quota_ms=quota_ms,
            ai_ms=ai_ms,
            save_ms=save_ms,
            error_code=error_code,
        )


def _improve_and_store(
    db, client: AiClient, user_id: str, resume_id: str,
    role: str, resume_text: str,
) -> tuple[ImprovedResume, dict]:
    quota_ms = 0
    ai_ms = 0
    save_ms = 0
    t_quota = now()
    with reserved(db, user_id, KIND_IMPROVE):
        quota_ms = ms(t_quota)
        t_ai = now()
        improvement = improve_resume(
            client, role=role, resume_text=resume_text
        )
        ai_ms = ms(t_ai)
        t_save = now()
        if improvement.target_role.casefold() != role.casefold():
            raise PromptInputError("The generated target role did not match.")
        saved = save_resume_improvement(
            db, user_id, resume_id, improvement
        )
        save_ms = ms(t_save)
        if not saved:
            raise ResumeStoreError
        return improvement, {"quota_ms": quota_ms, "ai_ms": ai_ms, "save_ms": save_ms}


@router.post(
    "/{resume_id:uuid}/improve",
    response_model=ResumeImprovementResponse,
)
async def improve_saved_resume(
    resume_id: UUID,
    body: AnalyzeResumeRequest,
    user: CurrentUserDep,
    response: Response,
    db=Depends(get_db),
    client: AiClient = Depends(get_ai_client),
):
    started = now()
    fetch_ms = 0
    validate_ms = 0
    quota_ms = 0
    ai_ms = 0
    save_ms = 0
    outcome = "failure"
    error_code = None
    try:
        # Verify ownership before reserving quota or calling the AI provider.
        t_fetch = now()
        try:
            resume = await run_in_threadpool(
                get_resume_run, db, user.id, str(resume_id), True
            )
        except ResumeStoreError:
            raise _database_problem(
                "We couldn't load your resume. Please try again."
            ) from None
        fetch_ms = ms(t_fetch)

        if resume is None:
            raise _problem(404, "not_found", "Resume not found.")

        t_validate = now()
        document_check = validate_resume_document(resume["resume_text"])
        validate_ms = ms(t_validate)
        if not document_check.is_resume:
            raise _problem(
                422,
                "invalid_document",
                "This file doesn't appear to be a resume or CV. Upload a resume that includes your education, skills, projects, or work experience.",
            )

        try:
            improvement, timings = await run_in_threadpool(
                _improve_and_store,
                db, client, user.id, str(resume_id),
                body.role, resume["resume_text"],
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
            raise _problem(
                422, "invalid_input",
                "The resume or target role could not be improved."
            ) from None
        except ResumeStoreError:
            raise _database_problem(
                "We couldn't save your improved resume. Please try again."
            ) from None

        response.headers["Cache-Control"] = _NO_STORE
        outcome = "success"
        return ResumeImprovementResponse(
            id=str(resume_id),
            improved=improvement,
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
            feature="resume_improve",
            operation="endpoint",
            outcome=outcome,
            total_ms=ms(started),
            fetch_ms=fetch_ms,
            preprocess_ms=validate_ms,
            quota_ms=quota_ms,
            ai_ms=ai_ms,
            save_ms=save_ms,
            error_code=error_code,
        )



@router.get("/{resume_id:uuid}/export.pdf")
async def export_improved_resume(
    resume_id: UUID,
    user: CurrentUserDep,
    db=Depends(get_db),
):
    """Export only the saved improvement belonging to the current user."""
    try:
        row = await run_in_threadpool(
            get_resume_improvement, db, user.id, str(resume_id)
        )
    except ResumeStoreError:
        raise _database_problem(
            "We couldn't load your improved resume. Please try again."
        ) from None

    if row is None:
        raise _problem(404, "not_found", "Resume not found.")

    if row.get("improved") is None:
        raise _problem(
            409,
            "improvement_not_found",
            "Improve this resume before exporting it.",
        )

    try:
        improvement = ImprovedResume.model_validate(row["improved"])
    except Exception:
        log.exception("Saved resume improvement is invalid: run=%s", resume_id)
        raise _problem(
            500, "export_failed",
            "The saved improvement could not be exported.",
        ) from None

    try:
        pdf_bytes = await run_in_threadpool(build_resume_pdf, improvement)
    except Exception:
        log.exception("Resume PDF generation failed: run=%s", resume_id)
        raise _problem(
            500, "export_failed",
            "The PDF could not be generated. Please try again.",
        ) from None

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Cache-Control": _NO_STORE,
            "Content-Disposition": (
                f'attachment; filename="careerpilot-resume-{resume_id}.pdf"'
            ),
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/{resume_id:uuid}/export.docx")
async def export_improved_resume_docx(
    resume_id: UUID,
    user: CurrentUserDep,
    db=Depends(get_db),
):
    """Export the saved improvement as an editable DOCX for its owner."""
    try:
        row = await run_in_threadpool(
            get_resume_improvement, db, user.id, str(resume_id)
        )
    except ResumeStoreError:
        raise _database_problem(
            "We couldn't load your improved resume. Please try again."
        ) from None

    if row is None:
        raise _problem(404, "not_found", "Resume not found.")

    if row.get("improved") is None:
        raise _problem(
            409,
            "improvement_not_found",
            "Improve this resume before exporting it.",
        )

    try:
        improvement = ImprovedResume.model_validate(row["improved"])
    except Exception:
        log.exception("Saved resume improvement is invalid: run=%s", resume_id)
        raise _problem(
            500, "export_failed",
            "The saved improvement could not be exported.",
        ) from None

    try:
        docx_bytes = await run_in_threadpool(build_resume_docx, improvement)
    except Exception:
        log.exception("Resume DOCX generation failed: run=%s", resume_id)
        raise _problem(
            500, "export_failed",
            "The Word document could not be generated. Please try again.",
        ) from None

    return Response(
        content=docx_bytes,
        media_type=(
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        ),
        headers={
            "Cache-Control": _NO_STORE,
            "Content-Disposition": (
                f'attachment; filename="careerpilot-resume-{resume_id}.docx"'
            ),
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get(
    "/{resume_id:uuid}",
    response_model=ResumeDetail,
    response_model_exclude_unset=True,
)
async def read_resume(
    resume_id: UUID,
    user: CurrentUserDep,
    response: Response,
    include_text: bool = False,
    db=Depends(get_db),
):
    try:
        row = await run_in_threadpool(
            get_resume_run, db, user.id, str(resume_id),
            include_text, not include_text
        )
    except ResumeStoreError:
        raise _database_problem("We couldn't load your resumes. Please try again.") from None

    if row is None:
        raise _problem(404, "not_found", "Resume not found.")

    response.headers["Cache-Control"] = _NO_STORE
    fields = {key: row[key] for key in ResumeSummary.model_fields}

    if include_text:
        return ResumeDetail(**fields, text=row["resume_text"])

    if row.get("analysis") is not None or row.get("improved") is not None:
        return ResumeDetail(
            **fields,
            target_role=row.get("target_role"),
            ats_score=row.get("ats_score"),
            analysis=row.get("analysis"),
            improved=row.get("improved"),
        )

    return ResumeSummary(**fields)


@router.delete("/{resume_id:uuid}", status_code=204)
async def remove_resume(
    resume_id: UUID,
    user: CurrentUserDep,
    response: Response,
    db=Depends(get_db),
):
    try:
        deleted = await run_in_threadpool(
            delete_resume_run, db, user.id, str(resume_id)
        )
    except ResumeStoreError:
        raise _database_problem("We couldn't delete your resume. Please try again.") from None

    if not deleted:
        raise _problem(404, "not_found", "Resume not found.")

    response.headers["Cache-Control"] = _NO_STORE
    return Response(status_code=204, headers={"Cache-Control": _NO_STORE})
