from app.security_headers import SecurityHeadersMiddleware


def test_security_headers_are_added_to_response():
    async def app(scope, receive, send):
        await send({
            "type": "http.response.start",
            "status": 200,
            "headers": [],
        })
        await send({"type": "http.response.body", "body": b"ok"})

    async def run(production):
        captured = []

        async def receive():
            return {"type": "http.request", "body": b"", "more_body": False}

        async def send(message):
            captured.append(message)

        middleware = SecurityHeadersMiddleware(app, production=production)
        await middleware(
            {"type": "http", "method": "GET", "path": "/"},
            receive,
            send,
        )
        return dict(captured[0]["headers"])

    import asyncio

    development = asyncio.run(run(False))
    production = asyncio.run(run(True))

    assert development[b"x-content-type-options"] == b"nosniff"
    assert development[b"x-frame-options"] == b"DENY"
    assert development[b"referrer-policy"] == b"strict-origin-when-cross-origin"
    assert b"strict-transport-security" not in development
    assert production[b"strict-transport-security"] == b"max-age=31536000"


def test_existing_headers_are_preserved():
    async def app(scope, receive, send):
        await send({
            "type": "http.response.start",
            "status": 200,
            "headers": [(b"cache-control", b"private, no-store")],
        })
        await send({"type": "http.response.body", "body": b"ok"})

    import asyncio

    captured = []

    async def receive():
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(message):
        captured.append(message)

    middleware = SecurityHeadersMiddleware(app)
    asyncio.run(middleware(
        {"type": "http", "method": "GET", "path": "/"},
        receive,
        send,
    ))

    headers = dict(captured[0]["headers"])
    assert headers[b"cache-control"] == b"private, no-store"
    assert headers[b"x-frame-options"] == b"DENY"


def test_unauthorized_api_response_has_security_headers(client):
    response = client.get("/api/me")

    assert response.status_code == 401
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["referrer-policy"] == "strict-origin-when-cross-origin"
    assert "camera=()" in response.headers["permissions-policy"]


def test_cors_preflight_response_has_security_headers(client):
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
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
