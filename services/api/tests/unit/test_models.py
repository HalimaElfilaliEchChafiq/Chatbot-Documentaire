"""Language model providers and the virus scanner, against scripted servers."""

import asyncio
import json
from collections.abc import Callable
from pathlib import Path

import httpx
import pytest

from orgrag.core.config import Settings
from orgrag.generation.llm import ExtractiveModel, LanguageModel, create_model
from orgrag.generation.prompt import NO_ANSWER, condense_messages, timestamp
from orgrag.ingestion import antivirus

QUESTION = [{"role": "user", "content": "Hello"}]


async def collect(model: LanguageModel) -> list[str]:
    return [part async for part in model.stream(QUESTION, 50)]


def client(respond: Callable[[httpx.Request], httpx.Response]) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.MockTransport(respond))


async def test_ollama_replies_are_streamed_with_fixed_settings() -> None:
    sent: list[dict[str, object]] = []

    def respond(request: httpx.Request) -> httpx.Response:
        sent.append(json.loads(request.content))
        parts = [{"message": {"content": "Hi"}}, {"message": {"content": ""}}, {"message": {"content": " there"}}]
        return httpx.Response(200, text="\n".join(map(json.dumps, [*parts, {"done": True}])))

    settings = Settings(llm_provider="ollama", llm_model="small", ollama_url="http://models.test")
    assert await collect(create_model(settings, client(respond))) == ["Hi", " there"]
    options = sent[0]["options"]
    assert isinstance(options, dict)
    assert (sent[0]["model"], options["temperature"], options["num_predict"]) == ("small", 0, 50)


async def test_openai_compatible_replies_are_streamed_with_the_key() -> None:
    def respond(request: httpx.Request) -> httpx.Response:
        assert request.headers["Authorization"] == "Bearer secret"
        chunks = [{"choices": [{"delta": {"content": text}}]} for text in ("One", " two")]
        lines = [f"data: {json.dumps(chunk)}\n\n" for chunk in [*chunks, {"choices": []}]]
        return httpx.Response(200, text=": ping\n\n" + "".join(lines) + "data: [DONE]\n\n")

    settings = Settings(llm_provider="openai", openai_api_key="secret", openai_base_url="http://cloud.test/v1")
    assert await collect(create_model(settings, client(respond))) == ["One", " two"]


@pytest.mark.parametrize("provider", ["ollama", "openai"])
async def test_a_failing_provider_raises(provider: str) -> None:
    settings = Settings(llm_provider=provider)  # type: ignore[arg-type]
    with pytest.raises(httpx.HTTPStatusError):
        await collect(create_model(settings, client(lambda _: httpx.Response(500))))


async def test_the_model_free_provider_quotes_or_declines() -> None:
    model = create_model(Settings(llm_provider="extractive"), client(lambda _: httpx.Response(500)))
    assert isinstance(model, ExtractiveModel)
    sources = "Sources:\n\n[1] Leave (page 1)\nFull-time employees get 28 days. The office closes in winter."

    async def answer(question: str) -> str:
        prompt = [{"role": "user", "content": f"{sources}\n\nQuestion: {question}"}]
        return "".join([part async for part in model.stream(prompt, 50)])

    assert await answer("How many days do employees get?") == "Full-time employees get 28 days. [1]"
    assert await answer("Which supplier delivers bearings?") == NO_ANSWER


def test_follow_up_prompts_keep_only_recent_turns() -> None:
    history = [{"role": "user", "content": f"turn {number}"} for number in range(6)]
    text = condense_messages("And there?", history)[-1]["content"]
    assert "turn 5" in text
    assert "turn 1" not in text
    assert text.endswith("Last question: And there?")


def test_times_read_like_a_player() -> None:
    assert [timestamp(value) for value in (0, 65.9, 3725)] == ["00:00", "01:05", "1:02:05"]


@pytest.mark.parametrize(
    ("verdict", "infected"),
    [(b"stream: OK\0", False), (b"stream: Eicar FOUND\0", True), (b"INSTREAM size limit exceeded. ERROR\0", True)],
)
async def test_only_a_clean_verdict_passes_the_virus_scan(
    verdict: bytes, infected: bool, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    content = b"x" * (antivirus.BLOCK + 10)
    received = bytearray()

    async def daemon(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        assert await reader.readexactly(10) == b"zINSTREAM\0"
        while size := int.from_bytes(await reader.readexactly(4), "big"):
            received.extend(await reader.readexactly(size))
        writer.write(verdict)
        await writer.drain()
        writer.close()

    file = tmp_path / "upload"
    file.write_bytes(content)
    async with await asyncio.start_server(daemon, "127.0.0.1", 0) as server:
        monkeypatch.setattr(antivirus, "CLAMAV_PORT", server.sockets[0].getsockname()[1])
        assert await antivirus.is_infected(file, "127.0.0.1") is infected
    assert bytes(received) == content
