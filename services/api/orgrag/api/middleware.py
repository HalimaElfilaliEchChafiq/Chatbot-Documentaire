"""Middleware that works on the raw connection, so that it runs before a request body is read."""

import time
from collections.abc import Awaitable, Callable
from uuid import uuid4

import structlog
from fastapi.responses import JSONResponse
from prometheus_client import Histogram
from starlette.datastructures import Headers, MutableHeaders
from starlette.exceptions import HTTPException
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from orgrag.api.schemas import ErrorBody
from orgrag.core.errors import AppError
from orgrag.ingestion.files import MEGABYTE

log = structlog.get_logger()
LATENCY = Histogram("orgrag_request_seconds", "Time to first byte by route", ["method", "route", "status"])
SERVER_ERROR = 500
TOO_LARGE = 413
JSON_LIMIT_BYTES = 64 * 1024
UPLOAD_PATH = "/v1/documents"

type Authenticate = Callable[[str | None], Awaitable[object]]


def error_response(status: int, code: str, message: str) -> JSONResponse:
    """Build an error in the shape that every client expects."""
    return JSONResponse(ErrorBody(code=code, message=message).model_dump(), status)


class Observe:
    """Numbers requests, measures the time to the first byte and hides unexpected errors."""

    def __init__(self, app: ASGIApp) -> None:
        self._app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        """Handle one connection."""
        if scope["type"] != "http":
            await self._app(scope, receive, send)
            return
        request_id = str(uuid4())
        structlog.contextvars.bind_contextvars(request_id=request_id)
        started = time.perf_counter()
        answered = False

        async def respond(message: Message) -> None:
            nonlocal answered
            if message["type"] == "http.response.start":
                answered = True
                MutableHeaders(scope=message)["X-Request-Id"] = request_id
                route = getattr(scope.get("route"), "path", "unmatched")
                LATENCY.labels(scope["method"], route, message["status"]).observe(time.perf_counter() - started)
            await send(message)

        try:
            await self._app(scope, receive, respond)
        except Exception:
            log.exception("unhandled_error")
            if answered:
                raise
            response = error_response(SERVER_ERROR, "internal", "Something went wrong on our side. Try again.")
            await response(scope, receive, respond)
        finally:
            structlog.contextvars.clear_contextvars()


class GuardBody:
    """Checks the token before a body is read, and stops reading a body that is larger than its route allows."""

    def __init__(self, app: ASGIApp, authenticate: Authenticate, upload_mb: int) -> None:
        self._app = app
        self._authenticate = authenticate
        # The form around the file needs a little room as well.
        self._upload_limit = (upload_mb + 1) * MEGABYTE

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        """Handle one connection."""
        if scope["type"] != "http" or scope["method"] in {"GET", "HEAD", "OPTIONS"}:
            await self._app(scope, receive, send)
            return
        headers = Headers(scope=scope)
        limit = self._upload_limit if scope["path"].rstrip("/") == UPLOAD_PATH else JSON_LIMIT_BYTES
        declared = headers.get("content-length", "0")
        try:
            await self._authenticate(headers.get("authorization"))
            if not declared.isdigit() or int(declared) > limit:
                raise AppError(TOO_LARGE, "too_large", "This request is too large.")
        except AppError as error:
            await error_response(error.status, error.code, error.message)(scope, receive, send)
            return
        size = 0

        async def count() -> Message:
            nonlocal size
            message = await receive()
            size += len(message.get("body", b""))
            if size > limit:
                raise HTTPException(TOO_LARGE, "This request is too large.")
            return message

        await self._app(scope, count, send)
