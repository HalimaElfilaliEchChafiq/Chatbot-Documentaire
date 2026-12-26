"""Which replies of the model become a question on the first screen."""

from collections.abc import AsyncIterator, Sequence

import pytest

from orgrag.generation.prompt import Message
from orgrag.generation.suggest import MAX_CHARACTERS, usable, write_question
from orgrag.ingestion.chunking import Chunk


def chunk(content: str, tokens: int) -> Chunk:
    return Chunk(0, content, None, (), None, None, (), tokens)


class Scripted:
    """Replies with fixed text, or fails, and remembers what it was asked."""

    def __init__(self, reply: str | Exception) -> None:
        self.reply = reply
        self.asked = ""

    async def stream(self, messages: Sequence[Message], max_tokens: int) -> AsyncIterator[str]:
        self.asked = messages[-1]["content"]
        if isinstance(self.reply, Exception):
            raise self.reply
        yield self.reply


@pytest.mark.parametrize(
    ("reply", "expected"),
    [
        (' "How many days of leave do I get?"\n', "How many days of leave do I get?"),
        ("The policy gives 25 days.", None),
        ("How many days? And when?", None),
        ("What is it?", None),
        ("What increase is proposed for her salary?", None),
        ("Here is a question:\nHow many days of leave do I get?", None),
        (f"How many {'very ' * MAX_CHARACTERS}long days?", None),
    ],
)
def test_only_one_short_question_is_kept(reply: str, expected: str | None) -> None:
    assert usable(reply) == expected


async def test_the_question_is_about_the_richest_passage() -> None:
    model = Scripted("When does the grease change start?")
    question = await write_question(model, "Plan", [chunk("Contents", 1), chunk("Grease from March", 9)])
    assert question == "When does the grease change start?"
    assert "Grease from March" in model.asked


async def test_a_document_is_complete_without_a_question() -> None:
    assert await write_question(Scripted(ConnectionError()), "Plan", [chunk("Text", 1)]) is None
    assert await write_question(Scripted("unused"), "Empty", []) is None
