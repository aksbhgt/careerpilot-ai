"""Parses one uploaded resume. Runs as a separate, short-lived Python process.

Do not import this module from the app. app/resume_files.py starts it with
`python -I resume_worker.py <pdf|docx> <max_pages> <max_chars>` and sends the file on stdin.
Running the parsers in their own process lets the parent kill them on a timeout and keeps a
hostile file from taking the API down. It prints one JSON line: {"ok": true, "text": ..., "pages": n}
or {"ok": false, "code": ...}. It never prints file content on a failure.
"""

import io
import json
import sys

MEMORY_LIMIT_BYTES = 768 * 1024 * 1024
CPU_LIMIT_SECONDS = 15


def finish(payload):
    sys.stdout.write(json.dumps(payload))
    sys.stdout.flush()
    sys.exit(0)


def fail(code):
    finish({"ok": False, "code": code})


def limit_resources():
    try:
        import resource

        resource.setrlimit(resource.RLIMIT_AS, (MEMORY_LIMIT_BYTES, MEMORY_LIMIT_BYTES))
        resource.setrlimit(resource.RLIMIT_CPU, (CPU_LIMIT_SECONDS, CPU_LIMIT_SECONDS))
    except (ImportError, ValueError, OSError):
        pass  # Not available on this platform. The parent's timeout still applies.


def read_pdf(data, max_pages, max_chars):
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(data), strict=False)
    if reader.is_encrypted:
        fail("pdf_encrypted")
    pages = len(reader.pages)
    if pages > max_pages:
        fail("pdf_too_many_pages")
    parts, total = [], 0
    for page in reader.pages:
        text = page.extract_text() or ""
        parts.append(text)
        total += len(text)
        if total > max_chars:
            break  # Already too long. The parent rejects it, so stop early.
    return "\n\n".join(parts), pages


def read_docx(data, max_chars):
    from docx import Document
    from docx.oxml.ns import qn

    fallback = "{http://schemas.openxmlformats.org/markup-compatibility/2006}Fallback"
    w_p, w_t, w_tab, w_br, w_cr = qn("w:p"), qn("w:t"), qn("w:tab"), qn("w:br"), qn("w:cr")

    def own_text(node, pieces):
        # Text of one paragraph only. A nested paragraph (inside a text box) is reported on its
        # own, and the fallback copy of a text box is skipped, so nothing appears twice.
        for child in node:
            tag = child.tag
            if tag == w_p or tag == fallback:
                continue
            if tag == w_t:
                pieces.append(child.text or "")
            elif tag == w_tab:
                pieces.append("\t")
            elif tag in (w_br, w_cr):
                pieces.append("\n")
            own_text(child, pieces)

    def paragraphs_in(root):
        # Walks every paragraph, including table cells and text boxes.
        for p in root.iter(w_p):
            if any(ancestor.tag == fallback for ancestor in p.iterancestors()):
                continue
            pieces = []
            own_text(p, pieces)
            yield "".join(pieces)

    doc = Document(io.BytesIO(data))
    lines, seen = [], set()
    # Contact details often sit in the page header, so read headers and footers first.
    for section in doc.sections:
        for part in (section.header, section.footer):
            if part.is_linked_to_previous:
                continue
            for line in paragraphs_in(part._element):
                if line.strip() and line not in seen:
                    seen.add(line)
                    lines.append(line)
    total = 0
    for line in paragraphs_in(doc.element.body):
        lines.append(line)
        total += len(line)
        if total > max_chars:
            break
    return "\n".join(lines), None


def main():
    if len(sys.argv) != 4:
        fail("unreadable_file")
    kind, max_a, max_chars = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
    data = sys.stdin.buffer.read()
    try:
        # Import first, then cap memory: the libraries need room to load.
        if kind == "pdf":
            import pypdf  # noqa: F401
        else:
            import docx  # noqa: F401
        limit_resources()
        if kind == "pdf":
            text, pages = read_pdf(data, max_a, max_chars)
        elif kind == "docx":
            text, pages = read_docx(data, max_chars)
        else:
            fail("unsupported_type")
    except SystemExit:
        raise
    except BaseException:  # Includes MemoryError and RecursionError from hostile files.
        fail("unreadable_file")
    finish({"ok": True, "text": text[: max_chars + 1], "pages": pages})


if __name__ == "__main__":
    main()
