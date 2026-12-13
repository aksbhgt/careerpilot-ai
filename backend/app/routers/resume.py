import logging
import threading
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, UploadFile
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel

from app.auth import CurrentUserDep
from app.config import Settings, get_settings
from app.db import get_db
from app.errors import AppError
from app.resume_files import ExtractedResume, ResumeFileError, extract_resume_text
from app.resume_store import (
    ResumeLimitReached,
    ResumeStoreError,
    count_resume_runs,
    create_resume_run,
    delete_resume_run,
    get_resume_plan,
    get_resume_run,
    list_resume_runs,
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
    file_type: Literal["pdf", "docx"]
    page_count: int | None
    status: str
    created_at: datetime


class ResumeList(BaseModel):
    items: list[ResumeSummary]


class ResumeDetail(ResumeSummary):
    text: str | None = None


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
            create_resume_run, db, user.id, extracted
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
            get_resume_run, db, user.id, str(resume_id), include_text
        )
    except ResumeStoreError:
        raise _database_problem("We couldn't load your resumes. Please try again.") from None

    if row is None:
        raise _problem(404, "not_found", "Resume not found.")

    response.headers["Cache-Control"] = _NO_STORE
    fields = {key: row[key] for key in ResumeSummary.model_fields}

    if include_text:
        return ResumeDetail(**fields, text=row["resume_text"])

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
        raise _database_problem("We couldn't load your resumes. Please try again.") from None

    if not deleted:
        raise _problem(404, "not_found", "Resume not found.")

    response.headers["Cache-Control"] = _NO_STORE
    return Response(status_code=204, headers={"Cache-Control": _NO_STORE})
