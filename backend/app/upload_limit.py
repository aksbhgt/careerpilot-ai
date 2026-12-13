"""Stops oversized or anonymous resume uploads before the body is read.

FastAPI reads a whole multipart upload (into memory, then a temporary file on disk) before the
endpoint runs, so a size check inside the endpoint comes too late. This middleware sits in
front and, for the upload route only:

1. rejects requests with no Bearer token (401) before reading any of the body,
2. rejects a Content-Length above the limit (413) before reading any of the body,
3. counts the bytes as they arrive and cuts the request off (413) once the limit is passed.
   This covers chunked uploads and clients that lie about Content-Length.

The token is only checked for presence here. The endpoint still verifies it fully.
"""

import json

from starlette.types import ASGIApp, Message, Receive, Scope, Send

UPLOAD_PATH = "/api/resume/upload"
# Room for multipart boundaries and headers around the file itself.
BODY_OVERHEAD_BYTES = 64 * 1024


def _error(status: int, code: str, message: str) -> tuple[int, bytes]:
    return status, json.dumps({"error": {"code": code, "message": message}}).encode()


class UploadSizeLimitMiddleware:
    def __init__(self, app: ASGIApp, max_file_bytes: int, path: str = UPLOAD_PATH):
        self.app = app
        self.path = path
        self.max_file_bytes = max_file_bytes
        self.max_body_bytes = max_file_bytes + BODY_OVERHEAD_BYTES

    def _too_large(self) -> tuple[int, bytes]:
        return _error(413, "file_too_large", f"The file is larger than {self.max_file_bytes // (1024 * 1024)} MB.")

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["method"] != "POST" or scope["path"] != self.path:
            await self.app(scope, receive, send)
            return

        headers = dict(scope["headers"])
        if not headers.get(b"authorization", b"").lower().startswith(b"bearer "):
            await self._respond(send, *_error(401, "unauthorized", "Not authenticated"))
            return

        declared = headers.get(b"content-length")
        if declared is not None:
            try:
                declared_size = int(declared)
            except ValueError:
                await self._respond(send, *_error(400, "invalid_request", "Invalid request."))
                return
            if declared_size > self.max_body_bytes:
                await self._respond(send, *self._too_large())
                return

        state = {"received": 0, "exceeded": False, "responded": False}

        async def limited_receive() -> Message:
            if state["exceeded"]:
                return {"type": "http.disconnect"}
            message = await receive()
            if message["type"] == "http.request":
                state["received"] += len(message.get("body", b""))
                if state["received"] > self.max_body_bytes:
                    state["exceeded"] = True
                    return {"type": "http.disconnect"}  # Stops the parser from reading more.
            return message

        async def limited_send(message: Message) -> None:
            if state["exceeded"]:
                # The app reacts to the cut-off with its own error. Replace it with a clean 413.
                if not state["responded"]:
                    state["responded"] = True
                    await self._respond(send, *self._too_large())
                return
            await send(message)

        try:
            await self.app(scope, limited_receive, limited_send)
        except Exception:
            if not state["exceeded"]:
                raise
        if state["exceeded"] and not state["responded"]:
            state["responded"] = True
            await self._respond(send, *self._too_large())

    @staticmethod
    async def _respond(send: Send, status: int, body: bytes) -> None:
        headers = [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())]
        if status == 413:
            headers.append((b"connection", b"close"))  # Don't wait for the rest of the upload.
        await send({"type": "http.response.start", "status": status, "headers": headers})
        await send({"type": "http.response.body", "body": body})
