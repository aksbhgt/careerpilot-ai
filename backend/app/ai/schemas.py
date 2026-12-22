"""Validated shapes for AI output, plus matching plain JSON schemas.

The schemas use only basic keywords (type, properties, required, items, enum,
minimum, maximum, minItems, maxItems) so any provider adapter can send them.
Every response is still validated by the Pydantic models here: provider-side
schema enforcement guarantees valid JSON, not correct or safe values.
"""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator, model_validator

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
    missing_concepts: list[Point] = Field(default_factory=list, max_length=5)
    improved_answer: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1500)
    ]
    honesty_note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] = ""
    # Optional per-dimension scores (0-10). New evaluations may include them; old records won't.
    dimension_scores: dict[str, int] = Field(default_factory=dict)

    @field_validator("score", mode="before")
    @classmethod
    def _round_score(cls, value):
        # Models sometimes answer 7.5. Round instead of failing the whole call.
        if isinstance(value, float):
            return round(value)
        return value

    @field_validator("dimension_scores", mode="before")
    @classmethod
    def _normalize_dimensions(cls, value):
        if not isinstance(value, dict):
            return {}
        allowed = {
            "technical_correctness", "relevance", "clarity_structure",
            "depth_understanding", "communication",
        }
        out = {}
        for k, v in value.items():
            if k not in allowed:
                continue
            if isinstance(v, float):
                v = round(v)
            if isinstance(v, int) and 0 <= v <= 10:
                out[k] = v
        return out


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
        "missing_concepts": {"type": "array", "maxItems": 5, "items": {"type": "string"}},
        "improved_answer": {"type": "string"},
        "honesty_note": {"type": "string"},
        "dimension_scores": {
            "type": "object",
            "properties": {
                "technical_correctness": {"type": "integer", "minimum": 0, "maximum": 10},
                "relevance": {"type": "integer", "minimum": 0, "maximum": 10},
                "clarity_structure": {"type": "integer", "minimum": 0, "maximum": 10},
                "depth_understanding": {"type": "integer", "minimum": 0, "maximum": 10},
                "communication": {"type": "integer", "minimum": 0, "maximum": 10},
            },
        },
    },
    "required": [
        "score", "strengths", "gaps",
        "improved_answer", "honesty_note",
    ],
}


def parse_questions(data: dict, expected: int) -> list[GeneratedQuestion]:
    """Validate generated questions. Extra questions are dropped; too few is an error."""
    questions = GeneratedQuestions.model_validate(data).questions
    if len(questions) < expected:
        raise ValueError("too few questions")
    return questions[:expected]


def parse_evaluation(data: dict) -> AnswerEvaluation:
    return AnswerEvaluation.model_validate(data)


# ---------- Resume analysis ----------

class SectionAssessment(BaseModel):
    model_config = ConfigDict(extra="ignore")

    section: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]
    status: Literal["strong", "adequate", "needs_work", "missing"]
    feedback: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]


class ResumeAnalysis(BaseModel):
    model_config = ConfigDict(extra="ignore")

    ats_score: int = Field(ge=0, le=100)
    summary: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=600)]
    section_assessments: list[SectionAssessment] = Field(min_length=3, max_length=8)
    strengths: list[Point] = Field(max_length=6)
    weaknesses: list[Point] = Field(max_length=6)
    missing_keywords: list[Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]] = Field(max_length=10)
    recommendations: list[Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]] = Field(min_length=3, max_length=8)


RESUME_ANALYSIS_SCHEMA = {
    "type": "object",
    "properties": {
        "ats_score": {"type": "integer", "minimum": 0, "maximum": 100},
        "summary": {"type": "string"},
        "section_assessments": {
            "type": "array", "minItems": 3, "maxItems": 8,
            "items": {
                "type": "object",
                "properties": {
                    "section": {"type": "string"},
                    "status": {"type": "string", "enum": ["strong", "adequate", "needs_work", "missing"]},
                    "feedback": {"type": "string"},
                },
                "required": ["section", "status", "feedback"],
            },
        },
        "strengths": {"type": "array", "maxItems": 6, "items": {"type": "string"}},
        "weaknesses": {"type": "array", "maxItems": 6, "items": {"type": "string"}},
        "missing_keywords": {"type": "array", "maxItems": 10, "items": {"type": "string"}},
        "recommendations": {"type": "array", "minItems": 3, "maxItems": 8, "items": {"type": "string"}},
    },
    "required": [
        "ats_score", "summary", "section_assessments", "strengths",
        "weaknesses", "missing_keywords", "recommendations",
    ],
}


def parse_resume_analysis(data: dict) -> ResumeAnalysis:
    return ResumeAnalysis.model_validate(data)

# ---------- Resume improvement ----------

class ImprovedResumeSection(BaseModel):
    model_config = ConfigDict(extra="ignore")

    heading: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]
    content: Annotated[str, StringConstraints(max_length=1500)] = ""
    bullets: list[Point] = Field(max_length=10)

    @model_validator(mode="after")
    def require_content(self):
        if not self.content.strip() and not self.bullets:
            raise ValueError("section must contain content or bullets")
        return self


class ImprovedResume(BaseModel):
    model_config = ConfigDict(extra="ignore")

    target_role: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]
    professional_title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    sections: list[ImprovedResumeSection] = Field(min_length=2, max_length=10)
    change_summary: list[Point] = Field(min_length=1, max_length=8)
    verification_notes: list[Point] = Field(max_length=8)


IMPROVED_RESUME_SCHEMA = {
    "type": "object",
    "properties": {
        "target_role": {"type": "string"},
        "professional_title": {"type": "string"},
        "sections": {
            "type": "array", "minItems": 2, "maxItems": 10,
            "items": {
                "type": "object",
                "properties": {
                    "heading": {"type": "string"},
                    "content": {"type": "string"},
                    "bullets": {"type": "array", "maxItems": 10, "items": {"type": "string"}},
                },
                "required": ["heading", "content", "bullets"],
            },
        },
        "change_summary": {"type": "array", "minItems": 1, "maxItems": 8, "items": {"type": "string"}},
        "verification_notes": {"type": "array", "maxItems": 8, "items": {"type": "string"}},
    },
    "required": [
        "target_role", "professional_title", "sections",
        "change_summary", "verification_notes",
    ],
}


def parse_improved_resume(data: dict) -> ImprovedResume:
    return ImprovedResume.model_validate(data)
