"""Estimates with confidence intervals."""

import random
from collections.abc import Sequence
from typing import TypedDict

RESAMPLES = 2000
SEED = 7


class Estimate(TypedDict):
    """A mean with its 95 percent bootstrap interval."""

    value: float
    low: float
    high: float
    n: int


def estimate(values: Sequence[float]) -> Estimate:
    """Return the mean and a percentile bootstrap interval, reproducible for the same input."""
    if not values:
        raise ValueError("an estimate needs at least one value")
    generator = random.Random(SEED)  # noqa: S311 - resampling, not security
    count = len(values)
    means = sorted(sum(generator.choices(values, k=count)) / count for _ in range(RESAMPLES))
    return Estimate(
        value=round(sum(values) / count, 4),
        low=round(means[int(RESAMPLES * 0.025)], 4),
        high=round(means[int(RESAMPLES * 0.975) - 1], 4),
        n=count,
    )


def percentile(values: Sequence[float], share: float) -> float:
    """Return the value below which the given share of the observations falls."""
    ordered = sorted(values)
    return ordered[min(int(len(ordered) * share), len(ordered) - 1)]
