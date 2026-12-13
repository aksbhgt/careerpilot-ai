"""Tests for resume validation and text extraction (app/resume_files.py)."""

import io
import os
import zipfile

import pytest
from docx import Document
from pypdf import PdfReader, PdfWriter

from app import resume_files
from app.resume_files import ResumeFileError, clean_text, detect_file_type, extract_resume_text

MAX_BYTES = 2 * 1024 * 1024
SAMPLE_LINES = [
    "Asha Rao",
    "BCA student, Example Institute of Technology",
    "Skills: Python, SQL, React, Git",
    "Project: Library management system built with Python and SQLite",
]


# ---------- helpers that build test files ----------


def make_pdf(pages: list[list[str]]) -> bytes:
    """A small, valid PDF. Each page is a list of text lines."""

    def esc(line: str) -> str:
        return line.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")

    objects: list[bytes] = []
    n_pages = len(pages)
    kids = " ".join(f"{3 + 2 * i} 0 R" for i in range(n_pages))
    objects.append(b"<< /Type /Catalog /Pages 2 0 R >>")
    objects.append(f"<< /Type /Pages /Kids [{kids}] /Count {n_pages} >>".encode())
    for i, lines in enumerate(pages):
        content_obj = 4 + 2 * i
        objects.append(
            f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents {content_obj} 0 R "
            f"/Resources << /Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >> >> >>".encode()
        )
        body = "BT /F1 10 Tf 12 TL 40 760 Td " + " ".join(f"({esc(line)}) Tj T*" for line in lines) + " ET"
        stream = body.encode("latin-1")
        objects.append(f"<< /Length {len(stream)} >>\nstream\n".encode() + stream + b"\nendstream")
    out = io.BytesIO()
    out.write(b"%PDF-1.4\n")
    offsets = []
    for number, obj in enumerate(objects, start=1):
        offsets.append(out.tell())
        out.write(f"{number} 0 obj\n".encode() + obj + b"\nendobj\n")
    xref = out.tell()
    out.write(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode())
    for offset in offsets:
        out.write(f"{offset:010d} 00000 n \n".encode())
    out.write(f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode())
    return out.getvalue()


def make_docx(lines=None, *, table=None, header=None) -> bytes:
    doc = Document()
    for line in lines or []:
        doc.add_paragraph(line)
    if table:
        t = doc.add_table(rows=len(table), cols=len(table[0]))
        for r, row in enumerate(table):
            for c, cell in enumerate(row):
                t.cell(r, c).text = cell
    if header:
        doc.sections[0].header.paragraphs[0].text = header
    out = io.BytesIO()
    doc.save(out)
    return out.getvalue()


def rewrite_zip(data: bytes, extra: dict[str, bytes] | None = None, drop: set[str] | None = None) -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(io.BytesIO(data)) as src, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as dst:
        for entry in src.infolist():
            if drop and entry.filename in drop:
                continue
            dst.writestr(entry.filename, src.read(entry.filename))
        for name, content in (extra or {}).items():
            dst.writestr(name, content)
    return out.getvalue()


GOOD_PDF = make_pdf([SAMPLE_LINES])
GOOD_DOCX = make_docx(SAMPLE_LINES)


def code_of(data: bytes, max_bytes: int = MAX_BYTES) -> str:
    with pytest.raises(ResumeFileError) as info:
        extract_resume_text(data, max_bytes)
    return info.value.code


# ---------- accepted files ----------


def test_pdf_text_is_extracted():
    result = extract_resume_text(GOOD_PDF, MAX_BYTES)
    assert result.file_type == "pdf" and result.pages == 1
    assert "Asha Rao" in result.text and "Python, SQL, React, Git" in result.text


def test_docx_text_is_extracted():
    result = extract_resume_text(GOOD_DOCX, MAX_BYTES)
    assert result.file_type == "docx" and result.pages is None
    assert "Asha Rao" in result.text and "Library management system" in result.text


def test_docx_table_cells_and_header_are_included():
    data = make_docx(
        SAMPLE_LINES, table=[["Python", "Advanced"], ["SQL", "Intermediate"]], header="asha@example.com | 9876543210"
    )
    text = extract_resume_text(data, MAX_BYTES).text
    assert "Advanced" in text and "Intermediate" in text
    assert text.startswith("asha@example.com")  # Header content comes first.


def test_docx_textbox_fallback_copy_is_not_duplicated():
    xml = (
        b'<w:p xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
        b'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006">'
        b"<w:r><mc:AlternateContent><mc:Choice><w:p><w:r><w:t>TEXTBOX-ONCE</w:t></w:r></w:p></mc:Choice>"
        b"<mc:Fallback><w:p><w:r><w:t>TEXTBOX-ONCE</w:t></w:r></w:p></mc:Fallback></mc:AlternateContent></w:r></w:p>"
    )
    from lxml import etree

    doc = Document(io.BytesIO(make_docx(SAMPLE_LINES)))
    doc.element.body.insert(0, etree.fromstring(xml))
    out = io.BytesIO()
    doc.save(out)
    assert extract_resume_text(out.getvalue(), MAX_BYTES).text.count("TEXTBOX-ONCE") == 1


def test_extension_and_content_type_are_never_used():
    # The function takes only bytes, so a DOCX named "resume.pdf" is still read as a DOCX.
    assert extract_resume_text(GOOD_DOCX, MAX_BYTES).file_type == "docx"


# ---------- type detection ----------


@pytest.mark.parametrize(
    "data",
    [
        b"<html><body>hello</body></html>",
        b"\x89PNG\r\n\x1a\n" + b"0" * 200,
        b"MZ" + b"\x00" * 200,  # Windows executable
        b"%!PS-Adobe" + b" " * 100,
        b"  %PDF-1.4 starts after spaces",
    ],
)
def test_other_file_types_are_rejected(data):
    assert code_of(data) == "unsupported_type"


def test_legacy_doc_gets_a_helpful_message():
    with pytest.raises(ResumeFileError) as info:
        extract_resume_text(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"0" * 100, MAX_BYTES)
    assert info.value.code == "unsupported_type" and "DOCX or PDF" in info.value.message


def test_zip_that_is_not_a_word_document_is_rejected():
    xlsx_like = rewrite_zip(GOOD_DOCX, extra={"xl/workbook.xml": b"<x/>"}, drop={"word/document.xml"})
    assert code_of(xlsx_like) == "unsupported_type"


def test_detect_file_type_reads_magic_bytes():
    assert detect_file_type(GOOD_PDF) == "pdf"
    assert detect_file_type(GOOD_DOCX) == "docx"


# ---------- size and emptiness ----------


def test_empty_file_is_rejected():
    assert code_of(b"") == "empty_file"


def test_oversized_file_is_rejected_before_parsing():
    assert code_of(GOOD_PDF, max_bytes=len(GOOD_PDF) - 1) == "file_too_large"
    assert extract_resume_text(GOOD_PDF, len(GOOD_PDF)).file_type == "pdf"  # Exactly at the limit is fine.


# ---------- malicious or broken files ----------


def test_truncated_and_garbage_pdfs_are_rejected_cleanly():
    assert code_of(b"%PDF-1.4\n" + b"\x00garbage" * 50) in {"unreadable_file", "no_text"}
    assert code_of(GOOD_PDF[: len(GOOD_PDF) // 3]) in {"unreadable_file", "no_text"}


def test_corrupt_docx_zip_is_rejected():
    assert code_of(b"PK\x03\x04" + b"junk" * 100) == "unreadable_file"


def test_encrypted_pdf_is_rejected():
    writer = PdfWriter(clone_from=PdfReader(io.BytesIO(GOOD_PDF)))
    writer.encrypt("secret")
    out = io.BytesIO()
    writer.write(out)
    assert code_of(out.getvalue()) == "pdf_encrypted"


def test_pdf_with_too_many_pages_is_rejected():
    assert code_of(make_pdf([SAMPLE_LINES] * (resume_files.MAX_PDF_PAGES + 1))) == "pdf_too_many_pages"


def test_scanned_pdf_with_no_text_gets_a_clear_message():
    writer = PdfWriter()
    writer.add_blank_page(612, 792)
    out = io.BytesIO()
    writer.write(out)
    with pytest.raises(ResumeFileError) as info:
        extract_resume_text(out.getvalue(), MAX_BYTES)
    assert info.value.code == "no_text" and "text-based" in info.value.message


def test_text_that_is_too_long_is_rejected():
    long_page = [f"Line {i} " + "x" * 80 for i in range(60)]
    assert code_of(make_pdf([long_page] * 9)) == "text_too_long"


def test_docx_with_macros_is_rejected():
    assert code_of(rewrite_zip(GOOD_DOCX, extra={"word/vbaProject.bin": b"\x00" * 64})) == "docx_unsafe"


def test_docx_with_embedded_objects_is_rejected():
    assert code_of(rewrite_zip(GOOD_DOCX, extra={"word/embeddings/oleObject1.bin": b"\x00" * 64})) == "docx_unsafe"


def test_docx_with_path_traversal_entry_is_rejected():
    assert code_of(rewrite_zip(GOOD_DOCX, extra={"../evil.txt": b"x"})) == "docx_unsafe"


def test_docx_with_too_many_entries_is_rejected():
    extra = {f"word/media/f{i}.txt": b"x" for i in range(resume_files.MAX_DOCX_ENTRIES + 1)}
    assert code_of(rewrite_zip(GOOD_DOCX, extra=extra)) == "docx_unsafe"


def test_zip_bomb_with_high_compression_ratio_is_rejected():
    bomb = rewrite_zip(GOOD_DOCX, extra={"word/media/bomb.bin": b"\x00" * (20 * 1024 * 1024)})
    assert len(bomb) < 200 * 1024  # Tiny on the wire, 20 MB when unpacked.
    assert code_of(bomb) == "docx_unsafe"


def test_docx_whose_real_uncompressed_size_is_too_large_is_rejected(monkeypatch):
    monkeypatch.setattr(resume_files, "MAX_DOCX_UNCOMPRESSED_BYTES", 2 * 1024 * 1024)
    big = rewrite_zip(GOOD_DOCX, extra={"word/media/a.bin": os.urandom(1_500_000), "word/media/b.bin": os.urandom(1_500_000)})
    assert code_of(big, max_bytes=10 * 1024 * 1024) == "docx_unsafe"


def test_slow_extraction_is_stopped(monkeypatch):
    monkeypatch.setattr(resume_files, "EXTRACT_TIMEOUT_SECONDS", 0.01)
    assert code_of(GOOD_PDF) == "extraction_timeout"


def test_rejection_messages_do_not_leak_file_content():
    secret = make_docx(["TOP-SECRET-MARKER " + "x" * 80], header=None)
    bad = rewrite_zip(secret, extra={"word/vbaProject.bin": b"\x00"})
    with pytest.raises(ResumeFileError) as info:
        extract_resume_text(bad, MAX_BYTES)
    assert "TOP-SECRET-MARKER" not in info.value.message


# ---------- text cleaning ----------


def test_clean_text_normalizes_whitespace_and_removes_control_characters():
    raw = "Name\r\n\r\n\r\n\r\nSkills \t\nPy\x00thon\u00a0dev\x0b"
    assert clean_text(raw) == "Name\n\nSkills\nPython dev"
