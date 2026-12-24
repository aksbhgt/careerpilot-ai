"""Validate an uploaded resume (PDF or DOCX) and extract its text.

Nothing here trusts the client. The file name and Content-Type header are never used: the type
comes from the file's own first bytes. Heavy parsing runs in a separate process with a timeout
(see resume_worker.py). Every rejection is a ResumeFileError with a code and a message that is
safe to show to the student.
"""

import json
import re
# Used only for the fixed-argument isolated extraction worker, never a shell.
import subprocess  # nosec B404
import sys
import zipfile
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path

PDF_MAGIC = b"%PDF-"
ZIP_MAGIC = b"PK\x03\x04"
OLD_WORD_MAGIC = b"\xd0\xcf\x11\xe0"  # Legacy .doc

MIN_TEXT_CHARS = 50
MAX_TEXT_CHARS = 30_000
MAX_PDF_PAGES = 10
MAX_DOCX_ENTRIES = 500
MAX_DOCX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024
MAX_DOCX_RATIO = 100  # Only checked for entries over 1 MB.
EXTRACT_TIMEOUT_SECONDS = 20

_WORKER = Path(__file__).with_name("resume_worker.py")


class ResumeFileError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


@dataclass(frozen=True)
class ExtractedResume:
    file_type: str  # "pdf" or "docx"
    text: str
    pages: int | None  # Known for PDFs only.


def detect_file_type(data: bytes) -> str:
    if data.startswith(PDF_MAGIC):
        return "pdf"
    if data.startswith(ZIP_MAGIC):
        return "docx"  # Confirmed by check_docx_structure.
    if data.startswith(OLD_WORD_MAGIC):
        raise ResumeFileError(
            "unsupported_type",
            "Old .doc files aren't supported. Save the file as DOCX or PDF and upload it again.",
        )
    raise ResumeFileError("unsupported_type", "Upload a PDF or DOCX file.")


def check_docx_structure(data: bytes) -> None:
    """Reject DOCX files that are not a plain Word document, or that look like a zip bomb."""
    unsafe = ResumeFileError("docx_unsafe", "This file can't be used. Save it again as a plain DOCX or PDF.")
    try:
        archive = zipfile.ZipFile(BytesIO(data))
    except zipfile.BadZipFile:
        raise ResumeFileError("unreadable_file", "We couldn't read this file. Save it again and retry.") from None

    entries = archive.infolist()
    if len(entries) > MAX_DOCX_ENTRIES:
        raise unsafe
    names = {entry.filename for entry in entries}
    if "[Content_Types].xml" not in names or "word/document.xml" not in names:
        raise ResumeFileError("unsupported_type", "Upload a PDF or DOCX file.")

    for entry in entries:
        name = entry.filename.lower()
        if name.startswith(("/", "\\")) or ".." in name.split("/") or "\\" in name:
            raise unsafe
        if entry.flag_bits & 0x1:  # Encrypted entry.
            raise unsafe
        if name.endswith("vbaproject.bin") or name.startswith(("word/embeddings/", "word/activex/")):
            raise unsafe  # Macros and embedded objects.
        if entry.file_size > MAX_DOCX_UNCOMPRESSED_BYTES:
            raise unsafe
        if entry.file_size > 1024 * 1024 and entry.file_size > MAX_DOCX_RATIO * max(entry.compress_size, 1):
            raise unsafe

    # The sizes in a zip header can lie, so count the bytes that really come out.
    total = 0
    try:
        for entry in entries:
            with archive.open(entry) as stream:
                while chunk := stream.read(64 * 1024):
                    total += len(chunk)
                    if total > MAX_DOCX_UNCOMPRESSED_BYTES:
                        raise unsafe
    except (zipfile.BadZipFile, OSError, RuntimeError, EOFError):
        raise ResumeFileError("unreadable_file", "We couldn't read this file. Save it again and retry.") from None


def clean_text(raw: str) -> str:
    text = raw.replace("\r\n", "\n").replace("\r", "\n").replace("\u00a0", " ")
    text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ufffe\uffff]", "", text)
    text = re.sub(r"[ \t]+\n", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _run_worker(kind: str, data: bytes) -> dict:
    limit = MAX_PDF_PAGES if kind == "pdf" else 0
    try:
        # Fixed argv, no shell, isolated worker.
        result = subprocess.run(  # nosec B603
            [sys.executable, "-I", str(_WORKER), kind, str(limit), str(MAX_TEXT_CHARS)],
            input=data,
            capture_output=True,
            timeout=EXTRACT_TIMEOUT_SECONDS,
            env={"PYTHONIOENCODING": "utf-8"},
            check=False,
        )
    except subprocess.TimeoutExpired:
        raise ResumeFileError(
            "extraction_timeout", "This file took too long to read. Save it again as a simpler PDF or DOCX."
        ) from None
    try:
        return json.loads(result.stdout.decode("utf-8"))
    except (ValueError, UnicodeDecodeError):
        return {"ok": False, "code": "unreadable_file"}


_WORKER_ERRORS = {
    "pdf_encrypted": "This PDF is password protected. Remove the password and upload it again.",
    "pdf_too_many_pages": f"This PDF has more than {MAX_PDF_PAGES} pages. A resume should be shorter.",
    "unsupported_type": "Upload a PDF or DOCX file.",
}


def extract_resume_text(data: bytes, max_bytes: int) -> ExtractedResume:
    """Validate `data` and return its text. Raises ResumeFileError with a student-safe message."""
    if not data:
        raise ResumeFileError("empty_file", "The file is empty.")
    if len(data) > max_bytes:
        raise ResumeFileError("file_too_large", f"The file is larger than {max_bytes // (1024 * 1024)} MB.")

    kind = detect_file_type(data)
    if kind == "docx":
        check_docx_structure(data)

    result = _run_worker(kind, data)
    if not result.get("ok"):
        code = result.get("code", "unreadable_file")
        message = _WORKER_ERRORS.get(code, "We couldn't read this file. Save it again and retry.")
        raise ResumeFileError(code if code in _WORKER_ERRORS else "unreadable_file", message)

    text = clean_text(result["text"])
    if len(text) > MAX_TEXT_CHARS:
        raise ResumeFileError("text_too_long", "This file has too much text for a resume.")
    if len(text) < MIN_TEXT_CHARS:
        raise ResumeFileError(
            "no_text",
            "We couldn't find text in this file. It may be a scan or an image. Upload a text-based PDF or DOCX.",
        )
    return ExtractedResume(file_type=kind, text=text, pages=result.get("pages"))
