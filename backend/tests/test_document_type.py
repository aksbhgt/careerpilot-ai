import pytest

from app.ai.document_type import validate_resume_document


@pytest.mark.parametrize(
    "text",
    [
        "Government of West Bengal E-Ration Card Name: Asha Rao Family ID: 12345",
        "Aadhaar Card Government of India Name: Asha Rao",
        "Bank Statement Account Statement Opening Balance Closing Balance",
        "Birth Certificate Date of Birth Place of Birth",
        "Electricity Bill Consumer Number Billing Period Amount Due",
    ],
)
def test_rejects_strong_non_resume_documents(text):
    result = validate_resume_document(text)
    assert result.is_resume is False
    assert result.reason == "non_resume_document"


def test_accepts_student_resume_without_work_experience():
    text = """
    Asha Rao
    Career Objective: Seeking an entry-level developer role.
    Education: Bachelor of Computer Applications.
    Skills: Python, JavaScript, HTML, CSS.
    Academic Projects: Student management application.
    """
    result = validate_resume_document(text)
    assert result.is_resume is True


def test_accepts_resume_with_work_experience():
    text = """
    Resume
    Professional Experience: Software Developer Intern.
    Technical Skills: Python and FastAPI.
    """
    assert validate_resume_document(text).is_resume is True


def test_ambiguous_document_is_not_rejected():
    result = validate_resume_document(
        "Asha Rao. Bachelor of Computer Applications. "
        "Interested in learning software development."
    )
    assert result.is_resume is True
    assert result.reason == "ambiguous"


def test_empty_text_is_rejected():
    result = validate_resume_document("   ")
    assert result.is_resume is False
    assert result.reason == "empty"



def test_resume_with_identity_document_reference_is_not_rejected():
    text = """
    Asha Rao
    Education: Bachelor of Computer Applications.
    Skills: Python, JavaScript, and SQL.
    Documents: Aadhaar card available on request.
    """
    result = validate_resume_document(text)
    assert result.is_resume is True
    assert result.reason == "resume_signals_found"
