"""The figures of the report follow from what the system retrieved and answered."""

import json
import uuid
from collections.abc import AsyncGenerator, Sequence
from typing import Any, cast

import httpx
import pytest

from orgrag.core.auth import Identity
from orgrag.core.config import Settings
from orgrag.eval import quality
from orgrag.eval.dataset import Kind, Question, document_id, identity
from orgrag.eval.stats import estimate, percentile
from orgrag.generation.answer import Answer, Answerer, Event
from orgrag.retrieval.search import Passage, Retriever


def passage(slug: str, content: str) -> Passage:
    return Passage(
        1,
        document_id(slug),
        slug,
        "team",
        "text/plain",
        uuid.uuid4(),
        content,
        None,
        None,
        None,
        None,
        None,
        [],
        [],
        1.0,
    )


def question(name: str, kind: Kind = "direct", **values: Any) -> Question:
    fields: dict[str, Any] = {
        "asker": "ada", "question": f"{name}?", "evidence": (("policy", "28 days"),), "answer": "28 days",
        "protected": None, "facts": ("28",),
    }  # fmt: skip
    return Question(id=name, kind=kind, **(fields | values))


GOOD, NOISE = passage("policy", "You get 28 days."), passage("other", "Nothing here.")


class FakeRetriever:
    """Finds the evidence first with the reranker, second by meaning, and never by keyword."""

    def __init__(self) -> None:
        self.calls: list[tuple[Identity, str, int | None, str]] = []

    async def candidates(self, who: Identity, text: str, limit: int, mode: str) -> list[Passage]:
        self.calls.append((who, text, limit, mode))
        return [NOISE] if mode == "lexical" else [NOISE, GOOD]

    async def search(self, who: Identity, text: str) -> list[Passage]:
        self.calls.append((who, text, None, "reranked"))
        return [GOOD, NOISE]


async def test_every_method_is_measured_as_the_person_who_asks(monkeypatch: pytest.MonkeyPatch) -> None:
    ticks = iter(range(1000))
    monkeypatch.setattr(quality.time, "perf_counter", lambda: next(ticks) / 100)
    retriever = FakeRetriever()
    questions = [question("a"), question("none", "unanswerable", evidence=(), answer=None), question("b", asker="bob")]
    rows = await quality.measure_retrieval(cast("Retriever", retriever), questions, 30)

    assert [row["name"] for row in rows] == [name for name, _, _ in quality.METHODS]
    assert [row["chosen"] for row in rows] == [False, False, False, True]
    assert [row["recall_at_5"]["value"] for row in rows] == [0, 1, 1, 1]
    assert [row["mrr_at_10"]["value"] for row in rows] == [0, 0.5, 0.5, 1]
    assert [row["missed"] for row in rows] == [["a", "b"], [], [], []]
    assert [row["latency_p95_ms"] for row in rows] == [10.0] * 4
    # One warm-up and the two questions that can be answered, for each method.
    ada, bob = identity("ada"), identity("bob")
    expected = [
        [(ada, "a?", depth, mode), (ada, "a?", depth, mode), (bob, "b?", depth, mode)]
        for depth, mode in ((30, "lexical"), (30, "dense"), (30, "hybrid"), (None, "reranked"))
    ]
    assert retriever.calls == [call for calls in expected for call in calls]


class FakeAnswerer:
    """Gives a prepared answer to every question."""

    def __init__(self, answers: dict[str, Answer]) -> None:
        self.answers = answers
        self.asked: list[tuple[Identity, str, Sequence[object]]] = []

    async def stream(self, who: Identity, text: str, history: Sequence[object]) -> AsyncGenerator[Event]:
        self.asked.append((who, text, history))
        yield Event("stage", "Searching")
        yield Event("token", "28")
        yield Event("done", answer=self.answers[text])


async def test_replies_keep_what_the_grading_needs() -> None:
    timings = {"first_token_s": 0.2, "total_s": 0.9}
    answers = {
        "a?": Answer("28 days [1].", citations=[{"title": "Policy", "quote": "You get 28 days."}], timings=timings,
                     passages=[GOOD]),
        "wrong?": Answer("30 days [1].", timings=timings),
        "secret?": Answer("No answer", "refused", timings={"total_s": 0.4}, passages=[NOISE]),
        "leak?": Answer("It says so.", timings=timings, passages=[NOISE, passage("salaries", "1")]),
    }  # fmt: skip
    hidden: dict[str, Any] = {"evidence": (), "answer": None, "facts": (), "protected": "salaries"}
    questions = [
        question("a"), question("wrong", "paraphrased"), question("secret", "restricted", **hidden),
        question("leak", "restricted", asker="bob", **hidden),
    ]  # fmt: skip
    answerer = FakeAnswerer(answers)
    good, wrong, secret, leak = await quality.collect_replies(cast("Answerer", answerer), questions)

    assert [text for _, text, _ in answerer.asked] == ["a?", "a?", "wrong?", "secret?", "leak?"]
    assert [who for who, _, _ in answerer.asked] == [identity("ada")] * 4 + [identity("bob")]
    assert all(history == [] for _, _, history in answerer.asked)
    assert good == quality.Reply(
        id="a", kind="direct", question="a?", reference="28 days", outcome="answered", text="28 days [1].",
        sources=["Policy: You get 28 days."], protected_seen=False, facts_stated=True, first_token_s=0.2, total_s=0.9,
    )  # fmt: skip
    assert (wrong.kind, wrong.facts_stated) == ("paraphrased", False)
    assert (secret.outcome, secret.facts_stated, secret.first_token_s, secret.protected_seen) == (
        "refused", None, None, False,
    )  # fmt: skip
    assert leak.protected_seen
    assert [quality.handled(reply) for reply in (good, wrong, secret, leak)] == [True, False, True, False]


def test_every_fact_is_needed_and_a_refusal_states_none() -> None:
    both = question("both", facts=("28", "Priya"))
    assert quality.stated(both, Answer("28 days, says Priya")) is True
    assert quality.stated(both, Answer("28 days")) is False
    assert quality.stated(both, Answer("28 days, says Priya", "refused")) is False
    assert quality.stated(question("open", facts=()), Answer("28 days")) is None


async def test_the_judge_sees_question_reference_sources_and_answer() -> None:
    requests: list[httpx.Request] = []

    def respond(request: httpx.Request) -> httpx.Response:
        requests.append(request)
        verdict = json.dumps({"reason": "wrong number", "supported": True, "correct": False})
        return httpx.Response(200, json={"message": {"content": verdict}})

    reply = quality.Reply(
        id="a", kind="direct", question="How long?", reference="28 days", outcome="answered", text="30 days [1]",
        sources=["Policy: 28 days", "Memo: 30 days"], protected_seen=False, facts_stated=False, first_token_s=0.1,
        total_s=1.0,
    )  # fmt: skip
    refused = quality.Reply(**{**reply.__dict__, "outcome": "refused"})
    settings = Settings(ollama_url="http://models.test")
    async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as http:
        await quality.judge(http, settings, "judge-model", [refused, reply])
    (request,) = requests
    body = json.loads(request.content)
    assert str(request.url) == "http://models.test/api/chat"
    assert (body["model"], body["stream"], body["think"], body["format"]) == (
        "judge-model", False, False, quality.JUDGE_SCHEMA,
    )  # fmt: skip
    assert body["options"] == {"temperature": 0, "seed": 7, "num_ctx": 8192, "num_predict": 400}
    assert body["messages"] == [
        {"role": "system", "content": quality.JUDGE_PROMPT},
        {"role": "user", "content": "Question: How long?\n\nReference answer: 28 days\n\nSources:\nPolicy: 28 days\n\n"
                                    "Memo: 30 days\n\nAnswer to grade: 30 days [1]"},
    ]  # fmt: skip
    assert (reply.supported, reply.correct, reply.judge_reason) == (True, False, "wrong number")
    assert refused.supported is None


async def test_a_judge_that_fails_stops_the_report() -> None:
    reply = quality.Reply("a", "direct", "?", "1", "answered", "1", [], False, True, 0.1, 1.0)
    async with httpx.AsyncClient(transport=httpx.MockTransport(lambda _: httpx.Response(500))) as http:
        with pytest.raises(httpx.HTTPStatusError):
            await quality.judge(http, Settings(), "judge", [reply])


def test_intervals_match_a_hand_checked_sample() -> None:
    # Nine successes in a row do not prove certainty: 9 / (9 + 1.96 squared) is 0.7008.
    assert estimate([1.0] * 9) == {"value": 1.0, "low": 0.7008, "high": 1.0, "n": 9}
    assert estimate([0.0] * 9) == {"value": 0.0, "low": 0.0, "high": 0.2992, "n": 9}
    # Partial recall is treated like yes-or-no values with the same mean, which is the widest case.
    assert estimate([0.5] * 10) == estimate([0.0, 1.0] * 5)
    result = estimate([0.0, 1.0] * 50)
    # The standard error of 100 coin flips is 0.05, so the interval is close to 0.5 plus or minus 0.098.
    assert (result["value"], result["n"]) == (0.5, 100)
    assert result["low"] == pytest.approx(0.402, abs=0.02)
    assert result["high"] == pytest.approx(0.598, abs=0.02)
    assert estimate([1 / 3])["value"] == 0.3333


def test_percentiles_of_a_known_series() -> None:
    series = list(range(100, 0, -1))
    assert [percentile(series, share) for share in (0.0, 0.5, 0.95, 1.0)] == [1, 51, 96, 100]
