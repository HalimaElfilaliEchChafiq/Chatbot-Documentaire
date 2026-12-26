"""The question-answering flow: condense, retrieve, check the evidence, stream a cited answer."""

import time
from collections.abc import AsyncGenerator, AsyncIterator, Sequence
from dataclasses import dataclass, field
from datetime import date
from typing import Any, Literal
from uuid import UUID

from orgrag.core.auth import Identity
from orgrag.core.config import Settings
from orgrag.generation.citations import CitationStream
from orgrag.generation.llm import LanguageModel
from orgrag.generation.prompt import NO_ANSWER, REFUSAL, Message, answer_messages, condense_messages
from orgrag.retrieval.search import Passage, Retriever

CONDENSE_TOKENS = 90
MAX_QUESTION = 1000


@dataclass
class Answer:
    """The final state of one reply."""

    text: str = ""
    outcome: Literal["answered", "refused"] = "answered"
    citations: list[dict[str, Any]] = field(default_factory=list)
    timings: dict[str, float] = field(default_factory=dict)
    search_question: str = ""
    passages: list[Passage] = field(default_factory=list)


@dataclass(frozen=True)
class Event:
    """One step of the stream sent to the client."""

    kind: Literal["stage", "token", "replace", "done"]
    text: str = ""
    documents: tuple[UUID, ...] = ()
    answer: Answer | None = None


def citation(number: int, passage: Passage) -> dict[str, Any]:
    """Describe a cited passage for the client."""
    return {
        "number": number,
        "chunk_id": passage.chunk_id,
        "document_id": str(passage.document_id),
        "title": passage.title,
        "scope": passage.scope,
        "media_type": passage.media_type,
        "section": passage.section,
        "page": passage.page_start,
        "t_start": passage.t_start,
        "t_end": passage.t_end,
        "cues": passage.cues,
        "boxes": passage.boxes,
        "quote": passage.content,
        "relevance": round(passage.relevance, 4),
    }


class Answerer:
    """Produces grounded answers, or an explicit refusal when the evidence is too weak."""

    def __init__(
        self, settings: Settings, retriever: Retriever, model: LanguageModel, today: date | None = None
    ) -> None:
        self._settings = settings
        self._retriever = retriever
        self._model = model
        self._today = today

    async def _standalone(self, question: str, history: Sequence[Message]) -> str:
        if not history:
            return question
        parts = [part async for part in self._model.stream(condense_messages(question, history), CONDENSE_TOKENS)]
        return "".join(parts).strip()[:MAX_QUESTION] or question

    async def stream(self, identity: Identity, question: str, history: Sequence[Message]) -> AsyncGenerator[Event]:
        """Yield progress, then text, then the finished answer."""
        answer = Answer()
        started = time.perf_counter()

        def elapsed() -> float:
            return round(time.perf_counter() - started, 3)

        yield Event("stage", "Searching your documents")
        answer.search_question = await self._standalone(question, history)
        answer.timings["condense_s"] = elapsed()
        answer.passages = await self._retriever.search(identity, answer.search_question)
        answer.timings["retrieval_s"] = elapsed()

        threshold = self._settings.min_relevance if self._settings.rerank_enabled else 0.0
        # The best passage decides whether there is evidence. The others stay, because the scores rank passages well but
        # are low for questions in everyday words, and a second fact often sits in a passage with a low score.
        best = max((passage.relevance for passage in answer.passages), default=0.0)
        evidence = answer.passages if best >= threshold else []
        if evidence:
            documents = tuple(dict.fromkeys(passage.document_id for passage in evidence))
            yield Event("stage", f"Reading {len(evidence)} passages", documents=documents)
            citations = CitationStream(len(evidence))
            async for text in self._visible(
                answer_messages(answer.search_question, evidence, self._today or date.today()), citations
            ):
                answer.timings.setdefault("first_token_s", elapsed())
                answer.text += text
                yield Event("token", text)
            answer.citations = [
                citation(number, evidence[position - 1])
                for position, number in sorted(citations.cited.items(), key=lambda item: item[1])
            ]
        # A reply without any citation is not grounded, so it is taken back and never counts as an answer.
        if not answer.citations:
            answer.outcome = "refused"
            shown = bool(answer.text.strip())
            answer.text = REFUSAL
            yield Event("replace" if shown else "token", REFUSAL)
        answer.timings["total_s"] = elapsed()
        yield Event("done", answer=answer)

    async def _visible(self, messages: Sequence[Message], citations: CitationStream) -> AsyncIterator[str]:
        """Stream model text, withholding it while it could still be the no-answer signal."""
        held = ""
        decided = False
        async for piece in self._model.stream(messages, self._settings.llm_max_tokens):
            text = piece
            if not decided:
                held += piece
                if NO_ANSWER.startswith(held.strip()[: len(NO_ANSWER)]):
                    continue
                decided, text = True, held.lstrip()
            if shown := citations.feed(text):
                yield shown
        if not decided and held.strip() and not held.strip().startswith(NO_ANSWER):
            yield citations.feed(held.lstrip())
        if rest := citations.finish():
            yield rest
