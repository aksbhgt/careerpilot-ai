"""Conservative local validation for documents submitted as resumes."""

import re
from dataclasses import dataclass


@dataclass(frozen=True)
class DocumentTypeResult:
    is_resume: bool
    reason: str


_NON_RESUME_PATTERNS = (
    re.compile(r"\b(?:ration card|e[- ]ration card)\b", re.I),
    re.compile(r"\b(?:aadhaar|aadhar) card\b", re.I),
    re.compile(r"\b(?:voter id|elector photo identity card)\b", re.I),
    re.compile(r"\b(?:driving licence|driver'?s license)\b", re.I),
    re.compile(r"\b(?:bank statement|account statement)\b", re.I),
    re.compile(r"\b(?:birth certificate|death certificate)\b", re.I),
    re.compile(r"\b(?:electricity bill|water bill)\b", re.I),
)

_RESUME_PATTERNS = (
    re.compile(r"\b(?:resume|curriculum vitae|professional summary|career objective)\b", re.I),
    re.compile(r"\b(?:work experience|professional experience|employment history)\b", re.I),
    re.compile(r"\b(?:technical skills|core skills|key skills|skills)\b", re.I),
    re.compile(r"\b(?:projects|academic projects|personal projects)\b", re.I),
    re.compile(r"\b(?:education|academic qualification|educational qualification)\b", re.I),
)


def validate_resume_document(text: str) -> DocumentTypeResult:
    """Reject only documents with strong non-resume indicators."""
    normalized = re.sub(r"\s+", " ", text or "").strip()

    if not normalized:
        return DocumentTypeResult(False, "empty")

    # A document with multiple resume sections remains valid even if it
    # mentions identity or financial documents in its content.
    resume_signals = sum(bool(pattern.search(normalized)) for pattern in _RESUME_PATTERNS)

    if resume_signals >= 2:
        return DocumentTypeResult(True, "resume_signals_found")

    for pattern in _NON_RESUME_PATTERNS:
        if pattern.search(normalized):
            return DocumentTypeResult(False, "non_resume_document")

    # Ambiguous documents are not rejected by this local check.
    return DocumentTypeResult(True, "ambiguous")
