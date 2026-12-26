"""Cross-encoder reranking."""

import asyncio
from typing import Any

from orgrag.core.config import Settings

MAX_PAIR_TOKENS = 640
GPU_BATCH = 16
CPU_BATCH = 8


class Reranker:
    """Scores how well each passage answers the question, between 0 and 1."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._model: Any = None
        self._lock = asyncio.Lock()
        self._batch = CPU_BATCH

    @property
    def enabled(self) -> bool:
        """Whether reranking is switched on."""
        return self._settings.rerank_enabled

    def load(self) -> None:
        """Load the model. Called once at start-up so that no question pays for it."""
        import torch
        from sentence_transformers import CrossEncoder

        from orgrag.ingestion.parsers import resolve_device

        device = resolve_device(self._settings.device)
        self._batch = GPU_BATCH if device == "cuda" else CPU_BATCH
        self._model = CrossEncoder(
            self._settings.rerank_model,
            revision=self._settings.rerank_revision or None,
            device=device,
            max_length=MAX_PAIR_TOKENS,
            model_kwargs={"dtype": torch.float16 if device == "cuda" else torch.float32},
        )

    def score_sync(self, question: str, passages: list[str]) -> list[float]:
        """Score passages in the calling thread."""
        import torch

        if self._model is None:
            self.load()
        scores = self._model.predict(
            [(question, passage) for passage in passages],
            batch_size=self._batch,
            activation_fn=torch.nn.Sigmoid(),
            show_progress_bar=False,
        )
        return [float(score) for score in scores]

    async def score(self, question: str, passages: list[str]) -> list[float]:
        """Score passages without blocking the event loop."""
        if not passages:
            return []
        async with self._lock:
            return await asyncio.to_thread(self.score_sync, question, passages)
