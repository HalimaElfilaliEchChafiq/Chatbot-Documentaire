"""Downloads survive refusals, and give up in the end."""

import pytest

from orgrag import models


def test_a_refused_download_is_repeated_with_growing_pauses() -> None:
    pauses: list[float] = []
    outcomes = iter([OSError("429"), TimeoutError(), None])

    def fetch() -> None:
        if (problem := next(outcomes)) is not None:
            raise problem

    models.patiently("Speech", fetch, pauses.append)
    assert pauses == [5, 10]


def test_a_permanent_failure_is_reported() -> None:
    pauses: list[float] = []

    def fetch() -> None:
        raise OSError("no network")

    with pytest.raises(OSError, match="no network"):
        models.patiently("Speech", fetch, pauses.append)
    assert len(pauses) == models.ATTEMPTS - 1
    assert max(pauses) == models.LONGEST_PAUSE_SECONDS
