"""Estimates with confidence intervals."""

import math
from collections.abc import Sequence
from typing import TypedDict

Z = 1.96


class Estimate(TypedDict):
    """A mean with its 95 percent confidence interval."""

    value: float
    low: float
    high: float
    n: int


def wilson(successes: float, count: int) -> tuple[float, float]:
    """Return the Wilson score interval of a share. It stays honest at 0 and 100 percent."""
    share = successes / count
    centre = share + Z**2 / (2 * count)
    margin = Z * math.sqrt(share * (1 - share) / count + Z**2 / (4 * count**2))
    scale = 1 + Z**2 / count
    return max((centre - margin) / scale, 0.0), min((centre + margin) / scale, 1.0)


def estimate(values: Sequence[float]) -> Estimate:
    """Return the mean of values between 0 and 1 with its Wilson interval.

    Recall and rank scores can lie between 0 and 1. They vary less than yes-or-no values with the same mean, so for
    them the interval is wider than needed, never too narrow.
    """
    if not values or min(values) < 0 or max(values) > 1:
        raise ValueError("an estimate needs values between 0 and 1")
    count = len(values)
    low, high = wilson(sum(values), count)
    return Estimate(value=round(sum(values) / count, 4), low=round(low, 4), high=round(high, 4), n=count)


def percentile(values: Sequence[float], share: float) -> float:
    """Return the value below which the given share of the observations falls."""
    ordered = sorted(values)
    return ordered[min(int(len(ordered) * share), len(ordered) - 1)]
