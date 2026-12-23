"""Interview question generation and answer evaluation.

These functions are blocking (they call the network). Routes run them with
run_in_threadpool, inside `app.usage.reserved(...)` so quota is reserved first.
They raise AiError / PromptInputError; routes convert them with
AiError.to_app_error() or a 422.
"""

from functools import partial

from app.ai.client import AiClient
from app.ai.prompts import build_evaluate_prompt, build_generate_prompt
from app.ai.schemas import (
    EVALUATION_SCHEMA,
    QUESTIONS_SCHEMA,
    AnswerEvaluation,
    GeneratedQuestion,
    parse_evaluation,
    parse_questions,
)


def generate_questions(
    client: AiClient,
    *,
    role: str,
    level: str,
    focus: str,
    count: int,
    resume_text: str | None = None,
    interview_type: str | None = None,
    difficulty: str = "balanced",
    focus_areas: list[str] | None = None,
    job_description: str | None = None,
) -> list[GeneratedQuestion]:
    system, user = build_generate_prompt(
        role=role,
        level=level,
        focus=focus,
        count=count,
        resume_text=resume_text,
        interview_type=interview_type,
        difficulty=difficulty,
        focus_areas=focus_areas,
        job_description=job_description,
    )
    return client.generate_json(
        system=system,
        user=user,
        schema=QUESTIONS_SCHEMA,
        parse=partial(parse_questions, expected=count),
        temperature=0.8,
        max_output_tokens=4096,
        feature="interview_generate",
        operation="generate_interview_questions",
    )


def evaluate_answer(
    client: AiClient,
    *,
    role: str,
    question: str,
    answer: str,
    hint: str | None = None,
    category: str | None = None,
) -> AnswerEvaluation:
    system, user = build_evaluate_prompt(
        role=role, question=question, answer=answer, hint=hint, category=category
    )
    return client.generate_json(
        system=system,
        user=user,
        schema=EVALUATION_SCHEMA,
        parse=parse_evaluation,
        temperature=0.2,
        max_output_tokens=2048,
        feature="interview_evaluate",
        operation="evaluate_interview_answer",
    )
