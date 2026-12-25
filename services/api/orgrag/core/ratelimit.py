"""In-process token buckets. One API process serves one installation, so no shared store is needed."""

import time
from collections.abc import Callable

from orgrag.core.errors import AppError

SECONDS_PER_MINUTE = 60.0
MAX_TRACKED_KEYS = 10_000


class RateLimiter:
    """Allows a burst of `per_minute` calls per key, refilled evenly over a minute."""

    def __init__(self, per_minute: int, clock: Callable[[], float] = time.monotonic) -> None:
        self._capacity = float(per_minute)
        self._clock = clock
        self._buckets: dict[str, tuple[float, float]] = {}

    def check(self, key: str) -> None:
        """Consume one call or raise a 429 error."""
        now = self._clock()
        tokens, updated = self._buckets.pop(key, (self._capacity, now))
        tokens = min(self._capacity, tokens + (now - updated) * self._capacity / SECONDS_PER_MINUTE)
        allowed = tokens >= 1
        self._buckets[key] = (tokens - 1 if allowed else tokens, now)
        if len(self._buckets) > MAX_TRACKED_KEYS:
            del self._buckets[next(iter(self._buckets))]
        if not allowed:
            raise AppError(429, "rate_limited", "Too many requests. Wait a few seconds and try again.")
