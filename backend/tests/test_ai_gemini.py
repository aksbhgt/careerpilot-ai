import pytest

from app.ai.client import AiError
from app.ai.gemini import GeminiAdapter


@pytest.fixture
def adapter():
    return GeminiAdapter()


def test_build_request_uses_gemini_generate_content_and_header_key(adapter):
    key = "fake-gemini-key-for-tests"
    schema = {
        "type": "OBJECT",
        "properties": {"ok": {"type": "BOOLEAN"}},
        "required": ["ok"],
    }

    url, headers, body = adapter.build_request(
        api_key=key,
        model="gemini-3.8-flash",
        system="Return valid JSON.",
        user="Return an object with ok=true.",
        schema=schema,
        temperature=0.2,
        max_output_tokens=512,
    )

    assert url.endswith("/gemini-3.8-flash:generateContent")
    assert headers["x-goog-api-key"] == key
    assert headers["content-type"] == "application/json"
    assert key not in url
    assert key not in str(body)

    assert body["systemInstruction"]["parts"][0]["text"] == "Return valid JSON."
    assert body["contents"][0]["role"] == "user"
    assert body["contents"][0]["parts"][0]["text"] == "Return an object with ok=true."

    config = body["generationConfig"]
    assert config["temperature"] == 0.2
    assert config["maxOutputTokens"] == 512
    assert config["responseMimeType"] == "application/json"
    assert config["responseSchema"] == schema


def test_extract_text_joins_text_parts(adapter):
    result = adapter.extract_text({
        "candidates": [{
            "finishReason": "STOP",
            "content": {
                "parts": [
                    {"text": '{"ok":'},
                    {"text": "true}"},
                ]
            },
        }]
    })

    assert result == '{"ok":true}'


def test_extract_text_accepts_missing_finish_reason(adapter):
    assert adapter.extract_text({
        "candidates": [{
            "content": {"parts": [{"text": '{"ok":true}'}]}
        }]
    }) == '{"ok":true}'


@pytest.mark.parametrize(
    ("payload", "reason"),
    [
        ({}, "no_candidates"),
        ({"candidates": []}, "no_candidates"),
        ({"promptFeedback": {"blockReason": "SAFETY"}}, "blocked"),
        ({"candidates": [{"finishReason": "SAFETY"}]}, "blocked"),
        ({"candidates": [{"finishReason": "MAX_TOKENS"}]}, "stopped_early"),
        ({"candidates": ["invalid"]}, "invalid_candidate"),
        ({"candidates": [{"content": {}}]}, "missing_parts"),
        ({"candidates": [{"content": {"parts": []}}]}, "empty"),
        ({"candidates": [{"content": {"parts": [{"text": "  "}]}}]}, "empty"),
    ],
)
def test_extract_text_rejects_invalid_or_incomplete_responses(adapter, payload, reason):
    with pytest.raises(AiError) as caught:
        adapter.extract_text(payload)

    assert caught.value.code == "ai_bad_output"
    assert caught.value.reason == reason


@pytest.mark.parametrize(
    ("payload", "expected"),
    [
        ({"usageMetadata": {"totalTokenCount": 123}}, 123),
        ({"usageMetadata": {"totalTokenCount": 1}}, 1),
        ({}, None),
        ({"usageMetadata": {}}, None),
        ({"usageMetadata": {"totalTokenCount": 0}}, None),
        ({"usageMetadata": {"totalTokenCount": -1}}, None),
        ({"usageMetadata": {"totalTokenCount": "123"}}, None),
        ({"usageMetadata": {"totalTokenCount": True}}, None),
        ({"usageMetadata": None}, None),
    ],
)
def test_extract_usage_tokens(adapter, payload, expected):
    assert adapter.extract_usage_tokens(payload) == expected
