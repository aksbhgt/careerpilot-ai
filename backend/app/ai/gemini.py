"""Gemini Developer API adapter for the provider-neutral AI client."""

from app.ai.client import bad_output


class GeminiAdapter:
    BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models"

    def build_request(
        self,
        *,
        api_key: str,
        model: str,
        system: str,
        user: str,
        schema: dict,
        temperature: float,
        max_output_tokens: int,
    ) -> tuple[str, dict, dict]:
        url = f"{self.BASE_URL}/{model}:generateContent"
        headers = {
            "x-goog-api-key": api_key,
            "content-type": "application/json",
        }
        body = {
            "systemInstruction": {
                "parts": [{"text": system}],
            },
            "contents": [
                {
                    "role": "user",
                    "parts": [{"text": user}],
                }
            ],
            "generationConfig": {
                "temperature": temperature,
                "maxOutputTokens": max_output_tokens,
                "responseMimeType": "application/json",
                "responseSchema": schema,
            },
        }
        return url, headers, body

    def extract_usage_tokens(self, data: dict) -> int | None:
        usage = data.get("usageMetadata")
        if not isinstance(usage, dict):
            return None
        total = usage.get("totalTokenCount")
        if isinstance(total, bool) or not isinstance(total, int) or total <= 0:
            return None
        return total

    def extract_text(self, data: dict) -> str:
        candidates = data.get("candidates")
        if not isinstance(candidates, list) or not candidates:
            feedback = data.get("promptFeedback")
            if isinstance(feedback, dict) and feedback.get("blockReason"):
                raise bad_output("blocked")
            raise bad_output("no_candidates")

        candidate = candidates[0]
        if not isinstance(candidate, dict):
            raise bad_output("invalid_candidate")

        finish_reason = candidate.get("finishReason")
        if finish_reason not in (None, "STOP"):
            if finish_reason == "SAFETY":
                raise bad_output("blocked")
            raise bad_output("stopped_early")

        content = candidate.get("content")
        parts = content.get("parts") if isinstance(content, dict) else None
        if not isinstance(parts, list):
            raise bad_output("missing_parts")

        chunks = [
            part["text"]
            for part in parts
            if isinstance(part, dict) and isinstance(part.get("text"), str)
        ]
        text = "".join(chunks).strip()
        if not text:
            raise bad_output("empty")
        return text
