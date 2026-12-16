from fastapi.testclient import TestClient
from pydantic import BaseModel

from app.errors import AppError
from app.main import create_app


class Item(BaseModel):
    age: int


def build_test_app():
    """A fresh app with throwaway routes, so the real app stays untouched."""
    test_app = create_app()

    @test_app.post("/_test/validate")
    def validate(item: Item):
        return item

    @test_app.get("/_test/crash")
    def crash():
        raise RuntimeError("secret internal detail")

    @test_app.get("/_test/limit")
    def limit():
        raise AppError(429, "usage_limit_reached", "Free limit reached.")

    return test_app


def test_unknown_route_uses_error_format(client):
    response = client.get("/nope")
    assert response.status_code == 404
    assert response.json() == {"error": {"code": "not_found", "message": "Not Found"}}


def test_cors_allows_frontend_origin(client):
    response = client.options(
        "/api/me",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "authorization",
        },
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"



def test_cors_exposes_retry_after_header(client):
    response = client.get(
        "/api/me",
        headers={"Origin": "http://localhost:5173"},
    )
    assert response.status_code == 401
    assert "retry-after" in response.headers.get(
        "access-control-expose-headers", ""
    ).lower()

def test_cors_blocks_other_origins(client):
    response = client.options(
        "/api/me",
        headers={
            "Origin": "http://evil.example",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert response.status_code == 400
    assert "access-control-allow-origin" not in response.headers


def test_validation_error_does_not_echo_input():
    client = TestClient(build_test_app())
    response = client.post("/_test/validate", json={"age": "my-private-resume-text"})
    assert response.status_code == 422
    body = response.json()
    assert body["error"]["code"] == "validation_error"
    assert body["error"]["details"][0]["field"] == "body.age"
    assert "my-private-resume-text" not in response.text


def test_unexpected_error_hides_details():
    client = TestClient(build_test_app(), raise_server_exceptions=False)
    response = client.get("/_test/crash")
    assert response.status_code == 500
    assert response.json()["error"]["code"] == "internal_error"
    assert "secret internal detail" not in response.text


def test_app_error_uses_custom_code():
    client = TestClient(build_test_app())
    response = client.get("/_test/limit")
    assert response.status_code == 429
    assert response.json() == {
        "error": {"code": "usage_limit_reached", "message": "Free limit reached."}
    }
