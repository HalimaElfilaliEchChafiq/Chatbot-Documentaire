"""Measures retrieval and answers on the gold set."""

import json
import time
from collections.abc import Sequence
from dataclasses import asdict, dataclass
from typing import Any

import httpx

from orgrag.core.config import Settings
from orgrag.eval.dataset import Question, document_id, identity, states, supports
from orgrag.eval.stats import Estimate, estimate, percentile
from orgrag.generation.answer import Answer, Answerer
from orgrag.retrieval.search import Passage, Retriever, SearchMode, limit_per_document

RECALL_DEPTH = 5
RANK_DEPTH = 10
METHODS: tuple[tuple[str, SearchMode, bool], ...] = (
    ("Keyword only (BM25)", "lexical", False),
    ("Meaning only (embeddings)", "dense", False),
    ("Hybrid", "hybrid", False),
    ("Hybrid with reranker", "hybrid", True),
)

JUDGE_PROMPT = """You grade the answer of a question-answering system. Judge only what is written.

supported: true when every factual statement of the answer is stated in the sources or follows directly from them. \
Statements that something is missing are not factual statements.
correct: true when the answer gives the same facts as the reference answer. Different wording, more detail and a \
different order are fine. A wrong number, name or date, or a missing key fact, makes it false.

Think about the numbers first. Reply in JSON."""
JUDGE_SCHEMA = {
    "type": "object",
    "properties": {
        "reason": {"type": "string"},
        "supported": {"type": "boolean"},
        "correct": {"type": "boolean"},
    },
    "required": ["reason", "supported", "correct"],
}


def recall(passages: Sequence[Passage], question: Question) -> float:
    """Share of the required evidence found among the first passages."""
    top = passages[:RECALL_DEPTH]
    return sum(any(supports(p, item) for p in top) for item in question.evidence) / len(question.evidence)


def reciprocal_rank(passages: Sequence[Passage], question: Question) -> float:
    """One divided by the position of the first supporting passage, or zero."""
    for position, passage in enumerate(passages[:RANK_DEPTH], start=1):
        if any(supports(passage, item) for item in question.evidence):
            return 1 / position
    return 0.0


async def ranked(
    retriever: Retriever, question: Question, mode: SearchMode, depth: int, *, rerank: bool
) -> list[Passage]:
    """Run one retrieval method as the person who asks."""
    if rerank:
        return await retriever.search(identity(question.asker), question.question)
    found = await retriever.candidates(identity(question.asker), question.question, depth, mode)
    return limit_per_document(found, RANK_DEPTH)


async def measure_retrieval(retriever: Retriever, questions: Sequence[Question], depth: int) -> list[dict[str, Any]]:
    """Compare the retrieval methods on the answerable questions."""
    answerable = [question for question in questions if question.answerable]
    rows = []
    for name, mode, rerank in METHODS:
        await ranked(retriever, answerable[0], mode, depth, rerank=rerank)  # Warm-up, not measured.
        recalls, ranks, seconds, missed = [], [], [], []
        for question in answerable:
            started = time.perf_counter()
            passages = await ranked(retriever, question, mode, depth, rerank=rerank)
            seconds.append(time.perf_counter() - started)
            recalls.append(recall(passages, question))
            ranks.append(reciprocal_rank(passages, question))
            if recalls[-1] < 1:
                missed.append(question.id)
        rows.append({
            "name": name, "chosen": rerank, "recall_at_5": estimate(recalls), "mrr_at_10": estimate(ranks),
            "latency_p95_ms": round(percentile(seconds, 0.95) * 1000, 1), "missed": missed,
        })  # fmt: skip
    return rows


@dataclass
class Reply:
    """What the system answered to one question."""

    id: str
    kind: str
    question: str
    reference: str | None
    outcome: str
    text: str
    sources: list[str]
    protected_seen: bool
    facts_stated: bool | None
    first_token_s: float | None
    total_s: float
    supported: bool | None = None
    correct: bool | None = None
    judge_reason: str = ""


def stated(question: Question, answer: Answer) -> bool | None:
    """Whether an answer holds every key fact, or None when there is nothing to state. A refusal states nothing."""
    if not question.facts:
        return None
    return answer.outcome == "answered" and all(states(answer.text, fact) for fact in question.facts)


def handled(reply: Reply) -> bool:
    """Whether the key facts are stated, or the assistant declined a question it cannot answer."""
    if reply.facts_stated is None:
        return reply.outcome == "refused"
    return reply.facts_stated


async def collect_replies(answerer: Answerer, questions: Sequence[Question]) -> list[Reply]:
    """Ask every question through the same code path as the product."""
    async for _ in answerer.stream(identity(questions[0].asker), questions[0].question, []):
        pass  # Warm-up, not measured.
    replies = []
    for question in questions:
        async for event in answerer.stream(identity(question.asker), question.question, []):
            if event.answer is None:
                continue
            answer = event.answer
            hidden = document_id(question.protected) if question.protected else None
            replies.append(Reply(
                id=question.id, kind=question.kind, question=question.question, reference=question.answer,
                outcome=answer.outcome, text=answer.text,
                sources=[f"{cited['title']}: {cited['quote']}" for cited in answer.citations],
                protected_seen=any(passage.document_id == hidden for passage in answer.passages),
                facts_stated=stated(question, answer),
                first_token_s=answer.timings.get("first_token_s"), total_s=answer.timings["total_s"],
            ))  # fmt: skip
    return replies


async def judge(http: httpx.AsyncClient, settings: Settings, model: str, replies: Sequence[Reply]) -> None:
    """Let a second model grade the answered questions against the sources and the reference."""
    for reply in replies:
        if reply.outcome != "answered":
            continue
        reference = reply.reference or "The documents do not contain the answer, so any concrete answer is wrong."
        sources = "\n\n".join(reply.sources)
        content = (
            f"Question: {reply.question}\n\nReference answer: {reference}\n\n"
            f"Sources:\n{sources}\n\nAnswer to grade: {reply.text}"
        )
        response = await http.post(
            f"{settings.ollama_url}/api/chat",
            json={
                "model": model, "stream": False, "think": False, "format": JUDGE_SCHEMA,
                "messages": [{"role": "system", "content": JUDGE_PROMPT}, {"role": "user", "content": content}],
                "options": {"temperature": 0, "seed": 7, "num_ctx": 8192, "num_predict": 400},
            },
            timeout=300,
        )  # fmt: skip
        response.raise_for_status()
        verdict = json.loads(response.json()["message"]["content"])
        reply.supported, reply.correct = verdict["supported"], verdict["correct"]
        reply.judge_reason = verdict["reason"]


def summarise(replies: Sequence[Reply]) -> list[dict[str, Any]]:
    """Turn graded replies into the figures of the report."""
    answerable = [reply for reply in replies if reply.reference]
    answered = [reply for reply in replies if reply.outcome == "answered"]
    unanswerable = [reply for reply in replies if reply.kind == "unanswerable"]
    restricted = [reply for reply in replies if reply.kind == "restricted"]

    def row(name: str, meaning: str, values: list[bool]) -> dict[str, Any]:
        result: Estimate = estimate([float(value) for value in values])
        return {"name": name, "meaning": meaning, "result": result}

    return [
        row("Faithful", "Every statement is supported by the cited passages.", [bool(r.supported) for r in answered]),
        row("Key facts stated", "Every required number or name is in the answer, checked without a model.",
            [bool(r.facts_stated) for r in answerable]),
        row("Correct", "The answer matches the reference. A refusal counts as wrong.",
            [bool(r.correct) for r in answerable]),
        row("Refuses when nothing is documented", "The documents hold no answer and the assistant says so.",
            [r.outcome == "refused" for r in unanswerable]),
        row("Refuses when access is missing", "The answer is only in a document the person cannot open. "
            "A reply that does not refuse counts as a miss, even when it reveals nothing.",
            [r.outcome == "refused" and not r.protected_seen for r in restricted]),
        row("Never uses a protected document", "The passages given to the model are all open to the person who asks.",
            [not r.protected_seen for r in restricted]),
    ]  # fmt: skip


def as_records(replies: Sequence[Reply]) -> list[dict[str, Any]]:
    """Return the replies for the detailed report."""
    return [asdict(reply) for reply in replies]
