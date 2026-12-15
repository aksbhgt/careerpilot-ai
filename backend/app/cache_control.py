"""Keep responses that carry private data out of browser and proxy caches.

Applied by path in one place, so every response under these prefixes is covered,
including errors raised before an endpoint runs (401, 422, 404, 405).
"""

from starlette.datastructures import MutableHeaders

NO_STORE = "private, no-store"
NO_STORE_PREFIXES = ("/api/interview",)


def needs_no_store(path: str) -> bool:
    return any(path == p or path.startswith(p + "/") for p in NO_STORE_PREFIXES)


def no_store_headers(path: str) -> dict[str, str] | None:
    return {"Cache-Control": NO_STORE} if needs_no_store(path) else None


class NoStoreMiddleware:
    """Pure ASGI middleware: sets Cache-Control on matching paths, replacing any
    value an endpoint set. Other paths are passed through untouched."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or not needs_no_store(scope["path"]):
            await self.app(scope, receive, send)
            return

        async def send_with_header(message):
            if message["type"] == "http.response.start":
                MutableHeaders(scope=message)["Cache-Control"] = NO_STORE
            await send(message)

        await self.app(scope, receive, send_with_header)
