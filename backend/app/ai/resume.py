"""Structured, role-aware resume analysis."""

from app.ai.client import AiClient
from app.ai.prompts import build_resume_analysis_prompt
from app.ai.schemas import (
    RESUME_ANALYSIS_SCHEMA,
    ResumeAnalysis,
    parse_resume_analysis,
)


def analyze_resume(
    client: AiClient,
    *,
    role: str,
    resume_text: str,
) -> ResumeAnalysis:
    system, user = build_resume_analysis_prompt(
        role=role,
        resume_text=resume_text,
    )
    return client.generate_json(
        system=system,
        user=user,
        schema=RESUME_ANALYSIS_SCHEMA,
        parse=parse_resume_analysis,
        temperature=0.2,
        max_output_tokens=3072,
        feature="resume_analyze",
        operation="generate_resume_analysis",
    )
