"""Language model providers behind one streaming interface."""

import json
import re
from collections.abc import AsyncIterator, Sequence
from typing import Any, Protocol

import httpx

from orgrag.core.config import Settings
from orgrag.generation.prompt import NO_ANSWER, Message

TIMEOUT = httpx.Timeout(300, connect=5)
SEED = 7
STOP_WORDS = frozenset(
    [
        "a",
        "an",
        "and",
        "are",
        "as",
        "at",
        "be",
        "by",
        "can",
        "do",
        "does",
        "for",
        "from",
        "how",
        "i",
        "in",
        "is",
        "it",
        "many",
        "much",
        "my",
        "of",
        "on",
        "or",
        "our",
        "should",
        "that",
        "the",
        "their",
        "there",
        "to",
        "was",
        "we",
        "what",
        "when",
        "where",
        "which",
        "who",
        "why",
        "will",
        "with",
        "you",
        "your",
    ]
)


class ModelError(Exception):
    """The model server reported a problem or stopped before the reply was complete."""


class LanguageModel(Protocol):
    """Anything that can stream a reply to a list of messages."""

    def stream(self, messages: Sequence[Message], max_tokens: int) -> AsyncIterator[str]:
        """Yield the reply as it is produced."""
        ...


class OllamaModel:
    """A local model served by Ollama."""

    def __init__(self, settings: Settings, http: httpx.AsyncClient) -> None:
        self._settings = settings
        self._http = http

    async def stream(self, messages: Sequence[Message], max_tokens: int) -> AsyncIterator[str]:
        """Yield the reply as it is produced."""
        payload: dict[str, Any] = {
            "model": self._settings.llm_model,
            "messages": list(messages),
            "think": False,
            "keep_alive": "30m",
            "options": {
                "temperature": 0,
                "seed": SEED,
                "num_ctx": self._settings.llm_context,
                "num_predict": max_tokens,
            },
        }
        url = f"{self._settings.ollama_url}/api/chat"
        async with self._http.stream("POST", url, json=payload, timeout=TIMEOUT) as response:
            response.raise_for_status()
            async for line in response.aiter_lines():
                if not line:
                    continue
                part = json.loads(line)
                if "error" in part:
                    raise ModelError(str(part["error"]))
                if text := part.get("message", {}).get("content"):
                    yield text
                if part.get("done"):
                    return
        raise ModelError("the reply ended early")


class OpenAICompatibleModel:
    """Any endpoint that speaks the OpenAI chat completions protocol."""

    def __init__(self, settings: Settings, http: httpx.AsyncClient) -> None:
        self._settings = settings
        self._http = http

    async def stream(self, messages: Sequence[Message], max_tokens: int) -> AsyncIterator[str]:
        """Yield the reply as it is produced."""
        payload = {
            "model": self._settings.llm_model,
            "messages": list(messages),
            "temperature": 0,
            "max_tokens": max_tokens,
            "stream": True,
        }
        headers = {"Authorization": f"Bearer {self._settings.openai_api_key}"}
        url = f"{self._settings.openai_base_url}/chat/completions"
        finished = False
        async with self._http.stream("POST", url, json=payload, headers=headers, timeout=TIMEOUT) as response:
            response.raise_for_status()
            async for line in response.aiter_lines():
                data = line.removeprefix("data:").strip()
                if not line.startswith("data:"):
                    continue
                if data == "[DONE]":
                    return
                part = json.loads(data)
                if part.get("error"):
                    raise ModelError(str(part["error"]))
                choice = (part.get("choices") or [{}])[0]
                if text := choice.get("delta", {}).get("content"):
                    yield text
                finished = finished or bool(choice.get("finish_reason"))
        if not finished:
            raise ModelError("the reply ended early")


class ExtractiveModel:
    """Quotes the source sentence that shares most words with the question. Needs no model at all."""

    async def stream(self, messages: Sequence[Message], max_tokens: int) -> AsyncIterator[str]:
        """Yield the best matching sentence with its citation."""
        del max_tokens
        sources, _, question = messages[-1]["content"].rpartition("\n\nQuestion: ")
        if not sources:
            yield messages[-1]["content"].rpartition("Last question: ")[2]
            return
        wanted = set(re.findall(r"\w+", question.lower())) - STOP_WORDS
        best = (0, "", 0)
        for part in re.split(r"\n\n(?=\[\d+\] )", sources)[1:]:
            number = int(part[1 : part.index("]")])
            for sentence in re.split(r"(?<=[.!?])\s+|\n", part.partition("\n")[2]):
                overlap = len(wanted & set(re.findall(r"\w+", sentence.lower())))
                if overlap > best[0]:
                    best = (overlap, sentence.strip(), number)
        yield f"{best[1]} [{best[2]}]" if best[0] * 2 >= len(wanted) and best[0] else NO_ANSWER


def create_model(settings: Settings, http: httpx.AsyncClient) -> LanguageModel:
    """Return the configured provider."""
    if settings.llm_provider == "extractive":
        return ExtractiveModel()
    if settings.llm_provider == "openai":
        return OpenAICompatibleModel(settings, http)
    return OllamaModel(settings, http)
