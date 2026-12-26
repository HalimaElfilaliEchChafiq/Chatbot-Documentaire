"""How answers are collected, graded and summarised, and where published numbers come from."""

import json
import subprocess
from pathlib import Path

import httpx
import pytest

from orgrag.core.config import Settings
from orgrag.eval import dataset, provenance, quality


def test_the_gold_set_is_complete_and_consistent() -> None:
    questions = dataset.load_questions(Path(__file__).parents[4] / "evaluation" / "gold.json")
    assert {question.kind for question in questions} == {
        "direct", "paraphrased", "combined", "unanswerable", "restricted",
    }  # fmt: skip
    for question in questions:
        assert question.answerable == bool(question.evidence) == bool(question.facts)
        assert not question.answerable or question.answer
        if question.answer:
            assert all(dataset.states(question.answer, fact) for fact in question.facts), question.question


def test_changes_outside_the_reports_mark_a_number_as_unclean(tmp_path: Path) -> None:
    def git(*arguments: str) -> None:
        identity = ["-c", "user.name=Test", "-c", "user.email=test@example.test"]
        subprocess.run(["git", *identity, *arguments], cwd=tmp_path, check=True, capture_output=True)

    git("init", "-q")
    (tmp_path / "code.py").write_text("x = 1")
    git("add", ".")
    git("commit", "-qm", "start")
    (tmp_path / "reports").mkdir()
    (tmp_path / "reports" / "result.json").write_text("{}")
    assert provenance.provenance(tmp_path)["uncommitted_changes"] is False
    (tmp_path / "code.py").write_text("x = 2")
    assert provenance.provenance(tmp_path)["uncommitted_changes"] is True


def test_a_broken_repository_never_counts_as_clean(tmp_path: Path) -> None:
    with pytest.raises(subprocess.CalledProcessError):
        provenance.provenance(tmp_path / "..")


def reply(kind: str, outcome: str, **values: object) -> quality.Reply:
    fields: dict[str, object] = {
        "id": kind, "kind": kind, "question": "?", "reference": "28 days", "outcome": outcome, "text": "28 days [1]",
        "sources": ["Leave: 28 days"], "protected_seen": False, "facts_stated": True, "first_token_s": 0.1,
        "total_s": 1.0,
    }  # fmt: skip
    return quality.Reply(**(fields | values))  # type: ignore[arg-type]


async def test_only_answers_are_graded_and_refusals_never_count_as_correct() -> None:
    graded: list[str] = []

    def respond(request: httpx.Request) -> httpx.Response:
        graded.append(json.loads(request.content)["messages"][1]["content"])
        verdict = json.dumps({"reason": "same number", "supported": True, "correct": True})
        return httpx.Response(200, json={"message": {"content": verdict}})

    unknown = {"reference": None, "facts_stated": None}
    replies = [
        reply("direct", "answered"),
        reply("paraphrased", "refused", facts_stated=False),
        reply("unanswerable", "refused", **unknown),
        reply("unanswerable", "answered", **unknown),
        reply("restricted", "refused", **unknown),
        reply("restricted", "refused", protected_seen=True, **unknown),
    ]
    async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as http:
        await quality.judge(http, Settings(), "judge", replies)
    assert len(graded) == 2
    assert "do not contain the answer" in graded[1]
    results = {row["name"]: row["result"]["value"] for row in quality.summarise(replies)}
    assert results == {
        "Faithful": 1.0,
        "Key facts stated": 0.5,
        "Correct": 0.5,
        "Refuses when nothing is documented": 0.5,
        "Refuses when access is missing": 0.5,
        "Never uses a protected document": 0.5,
    }
    assert quality.as_records(replies)[0]["judge_reason"] == "same number"
