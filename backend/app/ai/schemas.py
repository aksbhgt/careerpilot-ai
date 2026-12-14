"""Validated shapes for AI output, plus matching plain JSON schemas.

The schemas use only basic keywords (type, properties, required, items, enum,
minimum, maximum, minItems, maxItems) so any provider adapter can send them.
Every response is still validated by the Pydantic models here: provider-side
schema enforcement guarantees valid JSON, not correct or safe values.
"""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

MAX_QUESTIONS = 15
Short = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=400)]
Point = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]


class GeneratedQuestion(BaseModel):
    model_config = ConfigDict(extra="ignore")

    text: Short
    category: Literal["technical", "hr"]
    difficulty: Literal["easy", "medium", "hard"]
    hint: Short  # what a strong answer covers; never shown before the user answers


class GeneratedQuestions(BaseModel):
    model_config = ConfigDict(extra="ignore")

    questions: list[GeneratedQuestion] = Field(min_length=1, max_length=MAX_QUESTIONS)


class AnswerEvaluation(BaseModel):
    model_config = ConfigDict(extra="ignore")

    score: int = Field(ge=0, le=10)
    strengths: list[Point] = Field(max_length=4)
    gaps: list[Point] = Field(max_length=4)
    improved_answer: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1500)
    ]
    honesty_note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] = ""

    @field_validator("score", mode="before")
    @classmethod
    def _round_score(cls, value):
        # Models sometimes answer 7.5. Round instead of failing the whole call.
        if isinstance(value, float):
            return round(value)
        return value


QUESTIONS_SCHEMA = {
    "type": "object",
    "properties": {
        "questions": {
            "type": "array",
            "minItems": 1,
            "maxItems": MAX_QUESTIONS,
            "items": {
                "type": "object",
                "properties": {
                    "text": {"type": "string"},
                    "category": {"type": "string", "enum": ["technical", "hr"]},
                    "difficulty": {"type": "string", "enum": ["easy", "medium", "hard"]},
                    "hint": {"type": "string"},
                },
                "required": ["text", "category", "difficulty", "hint"],
            },
        }
    },
    "required": ["questions"],
}

EVALUATION_SCHEMA = {
    "type": "object",
    "properties": {
        "score": {"type": "integer", "minimum": 0, "maximum": 10},
        "strengths": {"type": "array", "maxItems": 4, "items": {"type": "string"}},
        "gaps": {"type": "array", "maxItems": 4, "items": {"type": "string"}},
        "improved_answer": {"type": "string"},
        "honesty_note": {"type": "string"},
    },
    "required": ["score", "strengths", "gaps", "improved_answer", "honesty_note"],
}


def parse_questions(data: dict, expected: int) -> list[GeneratedQuestion]:
    """Validate generated questions. Extra questions are dropped; too few is an error."""
    questions = GeneratedQuestions.model_validate(data).questions
    if len(questions) < expected:
        raise ValueError("too few questions")
    return questions[:expected]


def parse_evaluation(data: dict) -> AnswerEvaluation:
    return AnswerEvaluation.model_validate(data)
