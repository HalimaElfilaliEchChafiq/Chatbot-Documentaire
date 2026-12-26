"""Application factory."""

import asyncio
from collections.abc import AsyncIterator, Callable
from contextlib import AbstractAsyncContextManager, asynccontextmanager

import asyncpg
import httpx
import structlog
from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest
from starlette.exceptions import HTTPException

from orgrag import __doc__ as description
from orgrag.api.deps import Services, bearer_token
from orgrag.api.middleware import GuardBody, Observe, error_response
from orgrag.api.routes import admin, chat, documents, people
from orgrag.api.schemas import ErrorBody
from orgrag.core.auth import TokenVerifier
from orgrag.core.config import Settings, get_settings
from orgrag.core.db import Database
from orgrag.core.errors import AppError
from orgrag.core.logging import configure_logging
from orgrag.generation.answer import Answerer
from orgrag.generation.llm import LanguageModel, ModelError, create_model
from orgrag.retrieval.embedding import Embedder
from orgrag.retrieval.rerank import Reranker
from orgrag.retrieval.search import Retriever


async def warm_up(embedder: Embedder, reranker: Reranker, model: LanguageModel) -> None:
    """Load the models, so that the first question does not wait for them."""
    try:
        await embedder.query("Ready?")
        if reranker.enabled:
            await reranker.score("Ready?", ["Ready."])
        async for _ in model.stream([{"role": "user", "content": "Ready?"}], 1):
            pass
    except (httpx.HTTPError, ModelError) as error:
        # The model server may still be starting. The first question then loads the models.
        structlog.get_logger().warning("warm_up_failed", error=type(error).__name__)


def _lifespan(settings: Settings) -> Callable[[FastAPI], AbstractAsyncContextManager[None]]:
    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        database = await Database.connect(settings, "api")
        async with httpx.AsyncClient() as http:
            reranker = Reranker(settings)
            if reranker.enabled:
                await asyncio.to_thread(reranker.load)
            embedder, model = Embedder(settings, http), create_model(settings, http)
            answerer = Answerer(settings, Retriever(settings, database, embedder, reranker), model)
            app.state.services = Services(settings, database, TokenVerifier(settings, http), answerer)
            warming = asyncio.create_task(warm_up(embedder, reranker, model))
            yield
            warming.cancel()
        await database.close()

    return lifespan


def _register_errors(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def expected(_: Request, error: AppError) -> JSONResponse:
        return error_response(error.status, error.code, error.message)

    @app.exception_handler(RequestValidationError)
    async def invalid(_: Request, error: RequestValidationError) -> JSONResponse:
        fields = ", ".join(str(entry["loc"][-1]) for entry in error.errors())
        return error_response(422, "invalid", f"Check these fields: {fields}.")

    @app.exception_handler(HTTPException)
    async def refused(_: Request, error: HTTPException) -> JSONResponse:
        code = {404: "not_found", 405: "not_allowed", 413: "too_large"}.get(error.status_code, "invalid")
        return error_response(error.status_code, code, str(error.detail))

    @app.exception_handler(asyncpg.RaiseError)
    async def explained(_: Request, error: asyncpg.RaiseError) -> JSONResponse:
        # Functions in the database raise these with a sentence written for the reader.
        return error_response(409, "conflict", error.message or "This change is not possible.")

    @app.exception_handler(asyncpg.InsufficientPrivilegeError)
    async def forbidden(_: Request, __: asyncpg.InsufficientPrivilegeError) -> JSONResponse:
        return error_response(403, "forbidden", "You do not have permission to do this.")

    @app.exception_handler(asyncpg.IntegrityConstraintViolationError)
    async def conflict(_: Request, __: asyncpg.IntegrityConstraintViolationError) -> JSONResponse:
        return error_response(409, "conflict", "This change conflicts with existing data.")


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build the application."""
    settings = settings or get_settings()
    configure_logging(settings.log_level)
    app = FastAPI(
        title="OrgRAG API", version="1.0.0", description=description or "", lifespan=_lifespan(settings),
        responses={"4XX": {"model": ErrorBody}},
    )  # fmt: skip
    _register_errors(app)

    async def authenticate(authorization: str | None) -> None:
        services: Services = app.state.services
        await services.verifier.verify(bearer_token(authorization))

    # The last one added runs first.
    app.add_middleware(
        GuardBody, authenticate=authenticate, upload_mb=max(settings.max_document_mb, settings.max_media_mb)
    )
    app.add_middleware(Observe)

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
