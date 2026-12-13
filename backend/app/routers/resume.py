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
    ResumeStoreError,
    create_resume_run,
    get_resume_run,
    list_resume_runs,
)

log = logging.getLogger(__name__)
router = APIRouter(prefix="/api/resume", tags=["resume"])

CHUNK_BYTES = 64 * 1024
# Each extraction starts a Python process. Two at a time keeps a small server from running out of memory.
_extraction_slots = threading.BoundedSemaphore(2)

# Which HTTP status each rejection gets. Anything not listed is 422 (the file itself is the problem).
_STATUS_BY_CODE = {"file_too_large": 413, "unsupported_type": 415}


class UploadResponse(BaseModel):
    id: str
    file_type: Literal["pdf", "docx"]
    page_count: int | None
    status: Literal["extracted"]


def _problem(status_code: int, code: str, message: str) -> AppError:
    # The one place that builds the project's error response for this router.
    return AppError(status_code, code, message)


async def _read_capped(file: UploadFile, max_bytes: int) -> bytes:
    """Read the upload in chunks and stop as soon as it passes the limit."""
    data = bytearray()
    while chunk := await file.read(CHUNK_BYTES):
        data += chunk
        if len(data) > max_bytes:
            raise ResumeFileError("file_too_large", f"The file is larger than {max_bytes // (1024 * 1024)} MB.")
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
    # The owner is always the user from the verified token. Form fields, query strings and
    # headers are never read for an id.
    try:
        data = await _read_capped(file, settings.max_upload_bytes)
        extracted = await run_in_threadpool(_extract, data, settings.max_upload_bytes)
    except ResumeFileError as error:
        log.info("Resume upload rejected: %s", error.code)  # Code only, never content.
        raise _problem(_STATUS_BY_CODE.get(error.code, 422), error.code, error.message) from None
    finally:
        await file.close()

    try:
        run_id = await run_in_threadpool(create_resume_run, db, user.id, extracted)
    except ResumeStoreError:
        log.error("Resume upload could not be saved")
        raise _problem(503, "database_error", "We couldn't save your resume. Please try again.") from None

    log.info("Resume upload stored: run=%s type=%s", run_id, extracted.file_type)
    return UploadResponse(id=run_id, file_type=extracted.file_type, page_count=extracted.pages, status="extracted")
# ---------- reading ----------

DEFAULT_LIST_LIMIT = 50
MAX_LIST_LIMIT = 100
_NO_STORE = "private, no-store"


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


def _database_problem() -> AppError:
    log.error("Resume read could not be completed")
    return _problem(
        503,
        "database_error",
        "We couldn't load your resumes. Please try again.",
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
        raise _database_problem() from None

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
        raise _database_problem() from None

    if row is None:
        raise _problem(404, "not_found", "Resume not found.")

    response.headers["Cache-Control"] = _NO_STORE
    fields = {key: row[key] for key in ResumeSummary.model_fields}

    if include_text:
        return ResumeDetail(**fields, text=row["resume_text"])

    return ResumeSummary(**fields)
