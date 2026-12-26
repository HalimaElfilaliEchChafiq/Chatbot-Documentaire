"""Text embeddings. Vectors are stored with the id of the model that produced them."""

import hashlib
import math
import re
from collections.abc import Sequence
from dataclasses import dataclass

import httpx

from orgrag.core.config import Settings

DIMENSIONS = 1024
BATCH = 32
# A passage has at most 420 words, which fit in this context in any language. More only reserves graphics memory.
CONTEXT_TOKENS = 2048
QUERY_INSTRUCTION = "Instruct: Given a question about company documents, retrieve passages that answer it\nQuery: "


@dataclass(frozen=True)
class EmbeddingModel:
    """How one model expects its input."""

    name: str
    query_prefix: str = ""
    document_prefix: str = ""


MODELS = {
    "qwen3-embedding:0.6b": EmbeddingModel("qwen3-embedding:0.6b", query_prefix=QUERY_INSTRUCTION),
    "bge-m3": EmbeddingModel("bge-m3"),
    "embeddinggemma:300m": EmbeddingModel(
        "embeddinggemma:300m", "task: search result | query: ", "title: none | text: "
    ),
}


def normalise(vector: Sequence[float]) -> list[float]:
    """Scale a vector to unit length."""
    length = math.sqrt(sum(value * value for value in vector)) or 1.0
    return [value / length for value in vector]


def hashing_vector(text: str) -> list[float]:
    """Embed text without a model by hashing its words. Used where no model can be downloaded."""
    vector = [0.0] * DIMENSIONS
    for word in re.findall(r"\w+", text.lower()):
        digest = hashlib.blake2b(word.encode(), digest_size=8).digest()
        vector[int.from_bytes(digest[:4], "big") % DIMENSIONS] += 1.0 if digest[4] & 1 else -1.0
    return normalise(vector)


class Embedder:
    """Embeds queries and passages through Ollama, or by hashing when so configured."""

    def __init__(self, settings: Settings, http: httpx.AsyncClient) -> None:
        self._settings = settings
        self._http = http
        self._model = MODELS.get(settings.embed_model, EmbeddingModel(settings.embed_model))
        self.model_id = "hashing" if settings.embed_provider == "hashing" else settings.embed_model

    async def _embed(self, texts: list[str]) -> list[list[float]]:
        if self._settings.embed_provider == "hashing":
            return [hashing_vector(text) for text in texts]
        response = await self._http.post(
            f"{self._settings.ollama_url}/api/embed",
            json={
                "model": self._model.name,
                "input": texts,
                "keep_alive": "30m",
                "truncate": True,
                "options": {"num_ctx": CONTEXT_TOKENS},
            },
            timeout=120,
        )
        response.raise_for_status()
        return [normalise(vector) for vector in response.json()["embeddings"]]

    async def query(self, text: str) -> list[float]:
        """Embed a search query."""
        prefix = "" if self.model_id == "hashing" else self._model.query_prefix
        return (await self._embed([prefix + text]))[0]

    async def passages(self, texts: Sequence[str]) -> list[list[float]]:
        """Embed passages in batches."""
        prefix = "" if self.model_id == "hashing" else self._model.document_prefix
        vectors: list[list[float]] = []
        for start in range(0, len(texts), BATCH):
            vectors.extend(await self._embed([prefix + text for text in texts[start : start + BATCH]]))
        return vectors
