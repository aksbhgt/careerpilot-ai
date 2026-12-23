"""Structured, fact-preserving resume improvement."""

from app.ai.client import AiClient
from app.ai.prompts import build_resume_improvement_prompt
from app.ai.schemas import (
    IMPROVED_RESUME_SCHEMA,
    ImprovedResume,
    parse_improved_resume,
)


def improve_resume(
    client: AiClient,
    *,
    role: str,
    resume_text: str,
) -> ImprovedResume:
    system, user = build_resume_improvement_prompt(
        role=role,
        resume_text=resume_text,
    )
    return client.generate_json(
        system=system,
        user=user,
        schema=IMPROVED_RESUME_SCHEMA,
        parse=parse_improved_resume,
        temperature=0.2,
        max_output_tokens=4096,
        feature="resume_improve",
        operation="generate_resume_improvement",
    )
