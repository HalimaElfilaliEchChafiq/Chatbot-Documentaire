"""The evaluation itself must be right, or its numbers mean nothing."""

import uuid

import pytest
from hypothesis import given
from hypothesis import strategies as st

from orgrag.eval import leakage
from orgrag.eval.dataset import Question, document_id, plain, states, supports
from orgrag.eval.quality import recall, reciprocal_rank
from orgrag.eval.stats import estimate, percentile
from orgrag.retrieval.search import Passage


def passage(slug: str, content: str) -> Passage:
    return Passage(
        1,
        document_id(slug),
        "T",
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


def question(*evidence: tuple[str, str]) -> Question:
    return Question("q", "direct", "ada", "?", evidence, "answer", None)


def test_evidence_must_come_from_the_right_document_and_section() -> None:
    assert supports(passage("policy", "| Hotel | 180 euros\nper night |"), ("policy", "180 euros per night"))
    assert not supports(passage("other", "180 euros per night"), ("policy", "180 euros per night"))
    assert not supports(passage("policy", "55 euros per day"), ("policy", "180 euros per night"))


def test_plain_text_never_matches_part_of_a_number() -> None:
    assert plain("**0.35** pixels.") == "0.35 pixels"
    assert not supports(passage("log", "1.13 hours"), ("log", "13 hours"))
    assert not supports(passage("log", "It took 113 hours"), ("log", "13 hours"))


def test_facts_are_found_in_any_usual_spelling() -> None:
    assert states("It closes on the 23rd of December.", "23")
    assert states("That is 1,500 euros.", "1500")
    assert states("Within one hour.", "1 hour")
    assert not states("It takes 230 days.", "23")


def test_recall_counts_every_required_passage() -> None:
    found = [passage("a", "alpha"), *[passage("x", "noise")] * 4, passage("b", "beta")]
    assert recall(found, question(("a", "alpha"), ("b", "beta"))) == 0.5
    assert recall(found, question(("a", "alpha"))) == 1.0
    assert reciprocal_rank(found, question(("b", "beta"))) == pytest.approx(1 / 6)
    assert reciprocal_rank(found, question(("c", "gamma"))) == 0.0


@given(st.lists(st.floats(0, 1), min_size=1, max_size=40))
def test_an_interval_contains_its_mean(values: list[float]) -> None:
    result = estimate(values)
    assert 0 <= result["low"] <= result["value"] <= result["high"] <= 1
    assert result == estimate(values)


def test_an_empty_sample_and_values_outside_the_range_are_errors() -> None:
    for values in ([], [1.2], [-0.1, 0.5]):
        with pytest.raises(ValueError, match="between 0 and 1"):
            estimate(values)


def test_percentile_takes_an_observed_value() -> None:
    assert percentile([3, 1, 2], 0.5) == 2
    assert percentile([3, 1, 2], 0.95) == 3


def test_rules_of_the_leakage_company() -> None:
    people = leakage.chart()

    def readers(owner: str, scope: str) -> set[str]:
        document = leakage.Document(uuid.uuid4(), owner, scope, "canary")
        return {person for person in people if leakage.may_read(person, document, people)}

    assert len(people) == 17
    assert readers("member01", "personal") == {"member01"}
    assert readers("member01", "team") == {"member01", "lead0", "head"}
    assert readers("lead0", "corporate") == {"lead0", "member00", "member01", "member02"}
    assert readers("head", "corporate") == set(people)


def test_facts_accept_other_wording_but_not_other_numbers() -> None:
    assert states("Within one hour, by phone.", "1 hour")
    assert states("They pay 1,500 euros", "1500")
    assert states("The seal is leaking.", "leak")
    assert states("Closed on June 30", "30 june|june 30")
    assert not states("It takes 180 minutes", "18")
    assert not states("It takes 18 minutes", "180")
