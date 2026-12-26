import asyncio
from collections.abc import AsyncIterator, Sequence
from types import SimpleNamespace
from typing import Any, cast

import pytest

from orgrag.core.config import Settings
from orgrag.generation.answer import Answerer, lacks_answer, undecided
from orgrag.generation.citations import CitationStream
from orgrag.generation.prompt import Message


@pytest.mark.parametrize(
    "opening",
    [
        "The provided sources do not state the weight of the pendant. [1]",
        "No source states that she wants the role.",
        "Based on the available sources, there is no information about this.",
        "There is no information about parking.",
        "The sources only mention a delivery [1].",
        "None of the documents contain the price.",
        "I cannot answer this question with the given facts.",
        "The documents contain no price.",
    ],
)
def test_a_reply_about_missing_facts_is_a_refusal(opening: str) -> None:
    assert lacks_answer(opening)


@pytest.mark.parametrize(
    "opening",
    [
        "No, vouchers are never acceptable [1].",
        "The source of the leak was a worn seal [1].",
        "The document must be signed by the director [2].",
        "Based on the 2027 policy, you get 20 weeks [1].",
        "The limit is 120 euros. The sources do not give a limit for Oslo [1].",
        "There is no limit for trains [1].",
        "No documents are needed for a domestic trip [1].",
        "The documents do not need a signature [1].",
        "Notify the duty manager [1].",
    ],
)
def test_an_answer_stays_an_answer(opening: str) -> None:
    assert not lacks_answer(opening)


def test_only_suspicious_openings_are_held_back() -> None:
    assert undecided("NO_")
    assert undecided("The provided sources do not")
    assert undecided("The limit")
    assert not undecided("The otter winch budget")
    assert not undecided("Yes")
    assert not undecided("Keep")
    assert not undecided("The limit is 120 euros. ")


class Scripted:
    """A model that sends a fixed reply word by word and counts how much was read."""

    def __init__(self, reply: str) -> None:
        self.words = reply.split(" ")
        self.sent = 0

    async def stream(self, messages: Sequence[Message], max_tokens: int) -> AsyncIterator[str]:
        for word in self.words:
            self.sent += 1
            yield f"{word} "


def visible(model: Scripted) -> str:
    answerer = Answerer(Settings(), cast(Any, SimpleNamespace()), model)

    async def read() -> str:
        return "".join([part async for part in answerer._visible([], CitationStream(3))])

    return asyncio.run(read())


def test_a_disguised_refusal_is_never_shown_and_stops_the_model() -> None:
    model = Scripted(
        "The provided sources do not state the price. They only mention a contract [1] and more text here."
    )
    assert visible(model) == ""
    assert model.sent < len(model.words)


def test_the_opening_of_a_real_answer_is_shown_in_full() -> None:
    assert visible(Scripted("The limit is 120 euros [2].")) == "The limit is 120 euros [1]. "
    assert visible(Scripted("No")) == "No "
