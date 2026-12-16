"""Generate editable ATS-friendly DOCX exports from saved improvements."""

from io import BytesIO

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Inches, Pt, RGBColor


def _point_text(value) -> str:
    return value if isinstance(value, str) else value.text


def _style_run(run, size=10, bold=False, color="1F2937"):
    run.font.name = "Noto Sans"
    run.font.size = Pt(size)
    run.bold = bold
    run.font.color.rgb = RGBColor.from_string(color)


def build_resume_docx(improvement) -> bytes:
    """Build an editable Word document from saved improvement data."""
    document = Document()
    page = document.sections[0]
    page.top_margin = Inches(0.65)
    page.bottom_margin = Inches(0.65)
    page.left_margin = Inches(0.75)
    page.right_margin = Inches(0.75)

    normal = document.styles["Normal"]
    normal.font.name = "Noto Sans"
    normal.font.size = Pt(9.5)
    normal.font.color.rgb = RGBColor(31, 41, 55)
    normal.paragraph_format.space_after = Pt(4)

    title = document.add_paragraph()
    title.alignment = WD_ALIGN_PARAGRAPH.LEFT
    title.paragraph_format.space_after = Pt(2)
    _style_run(
        title.add_run(improvement.professional_title),
        size=19, bold=True, color="172554",
    )

    role = document.add_paragraph()
    role.paragraph_format.space_after = Pt(8)
    _style_run(
        role.add_run(f"Target role: {improvement.target_role}"),
        size=9, color="475569",
    )

    for section in improvement.sections:
        heading = document.add_paragraph(style="Heading 2")
        heading.paragraph_format.keep_with_next = True
        heading.paragraph_format.space_before = Pt(10)
        heading.paragraph_format.space_after = Pt(4)
        _style_run(
            heading.add_run(section.heading),
            size=11, bold=True, color="1E3A8A",
        )

        if section.content.strip():
            paragraph = document.add_paragraph()
            _style_run(paragraph.add_run(section.content))

        for bullet in section.bullets:
            paragraph = document.add_paragraph(style="List Bullet")
            _style_run(paragraph.add_run(_point_text(bullet)))

    if improvement.verification_notes:
        heading = document.add_paragraph(style="Heading 2")
        heading.paragraph_format.keep_with_next = True
        heading.paragraph_format.space_before = Pt(12)
        _style_run(
            heading.add_run("Review before submitting"),
            size=11, bold=True, color="9A3412",
        )

        intro = document.add_paragraph()
        _style_run(
            intro.add_run(
                "Check these details for accuracy before using this resume."
            ),
            size=9, color="7C2D12",
        )

        for note in improvement.verification_notes:
            paragraph = document.add_paragraph(style="List Bullet")
            _style_run(
                paragraph.add_run(_point_text(note)),
                size=9, color="7C2D12",
            )

    properties = document.core_properties
    properties.title = f"Resume - {improvement.professional_title}"
    properties.subject = f"Resume tailored for {improvement.target_role}"
    properties.author = "CareerPilot AI"

    buffer = BytesIO()
    document.save(buffer)
    return buffer.getvalue()
