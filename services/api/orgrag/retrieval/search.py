"""Permission-aware retrieval: PostgreSQL filters and fuses, the cross-encoder orders."""

from dataclasses import dataclass
from typing import Any, Literal
from uuid import UUID

from orgrag.core.auth import Identity
from orgrag.core.config import Settings
from orgrag.core.db import Database, vector_literal
from orgrag.retrieval.embedding import Embedder
from orgrag.retrieval.rerank import Reranker

type SearchMode = Literal["dense", "lexical", "hybrid"]
SEARCH = "select * from app.search_chunks($1, $2::text::extensions.halfvec, $3, $4, $5)"
MAX_CHUNKS_PER_DOCUMENT = 4


@dataclass(frozen=True)
class Passage:
    """A retrieved chunk with everything a citation needs."""

    chunk_id: int
    document_id: UUID
    title: str
    scope: str
    media_type: str
    owner_id: UUID
    content: str
    section: str | None
    page_start: int | None
    page_end: int | None
    t_start: float | None
    t_end: float | None
    cues: list[list[float]]
    boxes: list[dict[str, Any]]
    relevance: float

    @property
    def text_for_ranking(self) -> str:
        """The passage with the context a reader would see around it."""
        return "\n".join(part for part in (self.title, self.section, self.content) if part)


FIELDS = [name for name in Passage.__dataclass_fields__ if name != "relevance"]


class Retriever:
    """Finds the passages a caller may read that best answer a question."""

    def __init__(self, settings: Settings, database: Database, embedder: Embedder, reranker: Reranker) -> None:
        self._settings = settings
        self._database = database
        self._embedder = embedder
        self._reranker = reranker

    async def candidates(
        self, identity: Identity, question: str, limit: int, mode: SearchMode = "hybrid"
    ) -> list[Passage]:
        """Run the SQL search with the caller's rights."""
        # Keyword search needs no vector, so its measured time does not include one.
        vector = None if mode == "lexical" else vector_literal(await self._embedder.query(question))
        async with self._database.session(identity) as connection:
            rows = await connection.fetch(SEARCH, question, vector, self._embedder.model_id, limit, mode)
        return [Passage(**{name: row[name] for name in FIELDS}, relevance=float(row["score"])) for row in rows]

    async def search(self, identity: Identity, question: str) -> list[Passage]:
        """Return the best passages, most relevant first."""
        found = await self.candidates(identity, question, self._settings.rerank_candidates)
        if self._reranker.enabled:
            scores = await self._reranker.score(question, [passage.text_for_ranking for passage in found])
            pairs = sorted(zip(found, scores, strict=True), key=lambda pair: -pair[1])
            found = [Passage(**{**passage.__dict__, "relevance": score}) for passage, score in pairs]
        return limit_per_document(found, self._settings.context_chunks)


def limit_per_document(
    passages: list[Passage], limit: int, per_document: int = MAX_CHUNKS_PER_DOCUMENT
) -> list[Passage]:
    """Keep the order while preventing one long document from crowding out the others."""
    kept: list[Passage] = []
    counts: dict[UUID, int] = {}
    for passage in passages:
        if counts.get(passage.document_id, 0) < per_document:
            counts[passage.document_id] = counts.get(passage.document_id, 0) + 1
            kept.append(passage)
        if len(kept) == limit:
            break
    return kept
