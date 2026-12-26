"""The first question must not wait for models that could have been loaded at start-up."""

import json

import httpx
from structlog.testing import capture_logs

from orgrag.api.main import warm_up
from orgrag.core.config import Settings
from orgrag.generation.llm import create_model
from orgrag.retrieval.embedding import Embedder


async def test_both_models_are_loaded_at_start_up() -> None:
    asked = []

    def server(request: httpx.Request) -> httpx.Response:
        asked.append((request.url.path, json.loads(request.content)["model"]))
        if request.url.path == "/api/embed":
            return httpx.Response(200, json={"embeddings": [[1.0, 0.0]]})
        return httpx.Response(200, text='{"message": {"content": "Yes"}, "done": true}\n')

    settings = Settings()
    async with httpx.AsyncClient(transport=httpx.MockTransport(server)) as http:
        await warm_up(Embedder(settings, http), create_model(settings, http))
    assert asked == [("/api/embed", settings.embed_model), ("/api/chat", settings.llm_model)]


async def test_a_model_server_that_is_not_ready_does_not_stop_the_start() -> None:
    async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _: httpx.Response(503))) as http:
        with capture_logs() as logs:
            await warm_up(Embedder(Settings(), http), create_model(Settings(), http))
    assert [(entry["event"], entry["error"]) for entry in logs] == [("warm_up_failed", "HTTPStatusError")]
