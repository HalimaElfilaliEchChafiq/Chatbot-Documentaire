"""Citation markers in a token stream.

The model cites sources by their position in the prompt. Readers see numbers in order of first appearance, and
a number never changes once it has been shown.
"""

import re

from orgrag.generation.prompt import NO_ANSWER

MARKER = re.compile(r"\[\s*(\d{1,2}(?:\s*[,;]\s*\d{1,2})*)\s*\]")
POSSIBLE_MARKER = re.compile(r"\[[\d\s,;]{0,24}$")
# Models sometimes add the signal to a sentence that already says that something is missing.
SIGNAL = re.compile(rf"\[?{NO_ANSWER}\]?")
POSSIBLE_SIGNAL = re.compile(rf"\[?(?:{'|'.join(NO_ANSWER[:length] for length in range(len(NO_ANSWER), 0, -1))})$|\[$")


class CitationStream:
    """Renumbers markers and removes the no-answer signal, holding back only what is unfinished."""

    def __init__(self, source_count: int) -> None:
        self._source_count = source_count
        self._pending = ""
        self._numbers: dict[int, int] = {}

    @property
    def cited(self) -> dict[int, int]:
        """Map each cited source position to its displayed number."""
        return dict(self._numbers)

    def _renumber(self, match: re.Match[str]) -> str:
        shown: list[int] = []
        for position in map(int, re.findall(r"\d+", match[1])):
            if 1 <= position <= self._source_count:
                number = self._numbers.setdefault(position, len(self._numbers) + 1)
                if number not in shown:
                    shown.append(number)
        return "".join(f"[{number}]" for number in shown)

    def feed(self, text: str) -> str:
        """Add model output and return the text that is safe to show."""
        self._pending += text
        unfinished = [pattern.search(self._pending) for pattern in (POSSIBLE_MARKER, POSSIBLE_SIGNAL)]
        cut = min((match.start() for match in unfinished if match), default=len(self._pending))
        ready, self._pending = self._pending[:cut], self._pending[cut:]
        return self._shown(ready)

    def _shown(self, text: str) -> str:
        return MARKER.sub(self._renumber, SIGNAL.sub("", text))

    def finish(self) -> str:
        """Return whatever was still held back."""
        rest, self._pending = self._pending, ""
        return self._shown(rest)
