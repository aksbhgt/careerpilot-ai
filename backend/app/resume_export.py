"""Generate ATS-friendly PDF exports from saved resume improvements."""

from io import BytesIO
from pathlib import Path
# Used only to escape text, never to parse XML.
from xml.sax.saxutils import escape  # nosec B406

from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    HRFlowable,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
)

_FONT_DIR = Path(__file__).parent / "assets" / "fonts"
_REGULAR = "CareerPilotNoto"
_BOLD = "CareerPilotNotoBold"


def _register_fonts() -> None:
    if _REGULAR not in pdfmetrics.getRegisteredFontNames():
        pdfmetrics.registerFont(
            TTFont(_REGULAR, str(_FONT_DIR / "NotoSans-Regular.ttf"))
        )
    if _BOLD not in pdfmetrics.getRegisteredFontNames():
        pdfmetrics.registerFont(
            TTFont(_BOLD, str(_FONT_DIR / "NotoSans-Bold.ttf"))
        )


def _paragraph_text(value: str) -> str:
    """Escape user/AI text before passing it to ReportLab's Paragraph parser."""
    return escape(value).replace("\n", "<br/>")


def build_resume_pdf(improvement) -> bytes:
    """Build a PDF using only the supplied, already-saved improvement."""
    _register_fonts()

    buffer = BytesIO()
    document = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        rightMargin=19 * mm,
        leftMargin=19 * mm,
        topMargin=18 * mm,
        bottomMargin=18 * mm,
        title=f"Resume - {improvement.professional_title}",
        author="CareerPilot AI",
        subject=f"Resume tailored for {improvement.target_role}",
    )

    styles = getSampleStyleSheet()
    styles.add(ParagraphStyle(
        name="ResumeName",
        parent=styles["Title"],
        fontName=_BOLD,
        fontSize=19,
        leading=24,
        alignment=TA_LEFT,
        textColor=colors.HexColor("#172554"),
        spaceAfter=4,
    ))
    styles.add(ParagraphStyle(
        name="ResumeRole",
        parent=styles["Normal"],
        fontName=_REGULAR,
        fontSize=9,
        leading=13,
        textColor=colors.HexColor("#475569"),
        spaceAfter=12,
    ))
    styles.add(ParagraphStyle(
        name="ResumeSection",
        parent=styles["Heading2"],
        fontName=_BOLD,
        fontSize=11,
        leading=15,
        textColor=colors.HexColor("#1e3a8a"),
        spaceBefore=11,
        spaceAfter=5,
        keepWithNext=True,
    ))
    styles.add(ParagraphStyle(
        name="ResumeBody",
        parent=styles["BodyText"],
        fontName=_REGULAR,
        fontSize=9,
        leading=13,
        textColor=colors.HexColor("#1f2937"),
        spaceAfter=4,
    ))
    styles.add(ParagraphStyle(
        name="ResumeBullet",
        parent=styles["BodyText"],
        fontName=_REGULAR,
        fontSize=9,
        leading=13,
        leftIndent=12,
        firstLineIndent=-8,
        bulletIndent=0,
        textColor=colors.HexColor("#1f2937"),
        spaceAfter=3,
    ))
    styles.add(ParagraphStyle(
        name="ResumeReview",
        parent=styles["BodyText"],
        fontName=_REGULAR,
        fontSize=8.5,
        leading=12,
        textColor=colors.HexColor("#7c2d12"),
        leftIndent=8,
        spaceAfter=4,
    ))

    story = [
        Paragraph(_paragraph_text(improvement.professional_title), styles["ResumeName"]),
        Paragraph(
            f"Target role: {_paragraph_text(improvement.target_role)}",
            styles["ResumeRole"],
        ),
        HRFlowable(
            width="100%",
            thickness=0.8,
            color=colors.HexColor("#cbd5e1"),
            spaceAfter=7,
        ),
    ]

    for section in improvement.sections:
        story.append(Paragraph(
            _paragraph_text(section.heading), styles["ResumeSection"]
        ))
        if section.content.strip():
            story.append(Paragraph(
                _paragraph_text(section.content), styles["ResumeBody"]
            ))
        for bullet in section.bullets:
            story.append(Paragraph(
                _paragraph_text(bullet),
                styles["ResumeBullet"],
                bulletText="•",
            ))

    if improvement.verification_notes:
        story.extend([
            Spacer(1, 10),
            HRFlowable(
                width="100%",
                thickness=0.8,
                color=colors.HexColor("#fdba74"),
                spaceBefore=4,
                spaceAfter=5,
            ),
            Paragraph("Review before submitting", styles["ResumeSection"]),
            Paragraph(
                "Check these details for accuracy before using this resume.",
                styles["ResumeReview"],
            ),
        ])
        for note in improvement.verification_notes:
            story.append(Paragraph(
                _paragraph_text(note),
                styles["ResumeReview"],
                bulletText="•",
            ))

    document.build(story)
    return buffer.getvalue()
