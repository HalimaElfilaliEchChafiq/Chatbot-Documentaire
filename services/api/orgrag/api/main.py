"""Application factory."""

import asyncio
import time
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import AbstractAsyncContextManager, asynccontextmanager
from uuid import uuid4

import asyncpg
import httpx
import structlog
from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from prometheus_client import CONTENT_TYPE_LATEST, Histogram, generate_latest

from orgrag import __doc__ as description
from orgrag.api.deps import Services
from orgrag.api.routes import admin, chat, documents, people
from orgrag.api.schemas import ErrorBody
from orgrag.core.auth import TokenVerifier
from orgrag.core.config import Settings, get_settings
from orgrag.core.db import Database
from orgrag.core.errors import AppError
from orgrag.core.logging import configure_logging
from orgrag.generation.answer import Answerer
from orgrag.generation.llm import create_model
from orgrag.retrieval.embedding import Embedder
from orgrag.retrieval.rerank import Reranker
from orgrag.retrieval.search import Retriever

log = structlog.get_logger()
LATENCY = Histogram("orgrag_request_seconds", "Time to first byte by route", ["method", "route", "status"])
SERVER_ERROR = 500


def _error(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(ErrorBody(code=code, message=message).model_dump(), status)


def _lifespan(settings: Settings) -> Callable[[FastAPI], AbstractAsyncContextManager[None]]:
    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        database = await Database.connect(settings, "api")
        async with httpx.AsyncClient() as http:
            reranker = Reranker(settings)
            if reranker.enabled:
                await asyncio.to_thread(reranker.load)
            retriever = Retriever(settings, database, Embedder(settings, http), reranker)
            answerer = Answerer(settings, retriever, create_model(settings, http))
            app.state.services = Services(settings, database, TokenVerifier(settings, http), answerer)
            yield
        await database.close()

    return lifespan


def _register_errors(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def expected(_: Request, error: AppError) -> JSONResponse:
        return _error(error.status, error.code, error.message)

    @app.exception_handler(RequestValidationError)
    async def invalid(_: Request, error: RequestValidationError) -> JSONResponse:
        fields = ", ".join(str(entry["loc"][-1]) for entry in error.errors())
        return _error(422, "invalid", f"Check these fields: {fields}.")

    @app.exception_handler(asyncpg.InsufficientPrivilegeError)
    async def forbidden(_: Request, __: asyncpg.InsufficientPrivilegeError) -> JSONResponse:
        return _error(403, "forbidden", "You do not have permission to do this.")

    @app.exception_handler(asyncpg.IntegrityConstraintViolationError)
    async def conflict(_: Request, __: asyncpg.IntegrityConstraintViolationError) -> JSONResponse:
        return _error(409, "conflict", "This change conflicts with existing data.")


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build the application."""
    settings = settings or get_settings()
    configure_logging(settings.log_level)
    app = FastAPI(
        title="OrgRAG API", version="1.0.0", description=description or "", lifespan=_lifespan(settings),
        responses={"4XX": {"model": ErrorBody}},
    )  # fmt: skip
    _register_errors(app)

    @app.middleware("http")
    async def observe(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
        request_id = str(uuid4())
        structlog.contextvars.bind_contextvars(request_id=request_id)
        started = time.perf_counter()
        status = SERVER_ERROR
        try:
            response = await call_next(request)
            status = response.status_code
        except Exception:
            log.exception("unhandled_error")
            response = _error(SERVER_ERROR, "internal", "Something went wrong on our side. Try again.")
        finally:
            route = getattr(request.scope.get("route"), "path", "unmatched")
            LATENCY.labels(request.method, route, status).observe(time.perf_counter() - started)
            structlog.contextvars.clear_contextvars()
        response.headers["X-Request-Id"] = request_id
        return response

    @app.get("/healthz", include_in_schema=False)
    async def health(request: Request) -> dict[str, str]:
        services: Services = request.app.state.services
        async with services.database.system() as connection:
            await connection.fetchval("select 1")
        return {"status": "ok"}

    @app.get("/metrics", include_in_schema=False)
    async def metrics() -> Response:
        return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)

    for module in (people, documents, chat, admin):
        app.include_router(module.router)
    return app
