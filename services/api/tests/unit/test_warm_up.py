"""The first question must not wait for models that could have been loaded at start-up."""

import json

import httpx
import pytest
from structlog.testing import capture_logs

from orgrag.api.main import warm_up
from orgrag.core.config import Settings
from orgrag.generation.llm import create_model
from orgrag.retrieval.embedding import Embedder
from orgrag.retrieval.rerank import Reranker


async def test_every_model_are_loaded_at_start_up(monkeypatch: pytest.MonkeyPatch) -> None:
    asked = []

    def server(request: httpx.Request) -> httpx.Response:
        asked.append((request.url.path, json.loads(request.content)["model"]))
        if request.url.path == "/api/embed":
            return httpx.Response(200, json={"embeddings": [[1.0, 0.0]]})
        return httpx.Response(200, text='{"message": {"content": "Yes"}, "done": true}\n')

    settings, scored = Settings(), []
    reranker = Reranker(settings)
    monkeypatch.setattr(reranker, "score_sync", lambda question, passages: scored.append(question) or [1.0])
    async with httpx.AsyncClient(transport=httpx.MockTransport(server)) as http:
        await warm_up(Embedder(settings, http), reranker, create_model(settings, http))
    assert asked == [("/api/embed", settings.embed_model), ("/api/chat", settings.llm_model)]
    assert scored == ["Ready?"]


async def test_a_model_server_that_is_not_ready_does_not_stop_the_start() -> None:
    async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _: httpx.Response(503))) as http:
        with capture_logs() as logs:
            await warm_up(Embedder(Settings(), http), Reranker(Settings()), create_model(Settings(), http))
    assert [(entry["event"], entry["error"]) for entry in logs] == [("warm_up_failed", "HTTPStatusError")]
