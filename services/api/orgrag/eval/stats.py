"""Estimates with confidence intervals."""

import math
import random
from collections.abc import Sequence
from typing import TypedDict

RESAMPLES = 2000
SEED = 7
Z = 1.96


class Estimate(TypedDict):
    """A mean with its 95 percent confidence interval."""

    value: float
    low: float
    high: float
    n: int


def wilson(successes: float, count: int) -> tuple[float, float]:
    """Return the Wilson score interval of a share. Unlike resampling, it stays honest at 0 and 100 percent."""
    share = successes / count
    centre = share + Z**2 / (2 * count)
    margin = Z * math.sqrt(share * (1 - share) / count + Z**2 / (4 * count**2))
    scale = 1 + Z**2 / count
    return max((centre - margin) / scale, 0.0), min((centre + margin) / scale, 1.0)


def estimate(values: Sequence[float]) -> Estimate:
    """Return the mean with a Wilson interval for yes-or-no values and a bootstrap interval for any others."""
    if not values:
        raise ValueError("an estimate needs at least one value")
    count = len(values)
    if all(value in {0, 1} for value in values):
        low, high = wilson(sum(values), count)
    else:
        generator = random.Random(SEED)  # noqa: S311 - resampling, not security
        means = sorted(sum(generator.choices(values, k=count)) / count for _ in range(RESAMPLES))
        low, high = means[int(RESAMPLES * 0.025)], means[int(RESAMPLES * 0.975) - 1]
    return Estimate(value=round(sum(values) / count, 4), low=round(low, 4), high=round(high, 4), n=count)


def percentile(values: Sequence[float], share: float) -> float:
    """Return the value below which the given share of the observations falls."""
    ordered = sorted(values)
    return ordered[min(int(len(ordered) * share), len(ordered) - 1)]
