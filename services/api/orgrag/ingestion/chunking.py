"""Structure-aware chunking: sections are never mixed, tables stay whole, overlap follows sentences."""

import re
from collections.abc import Iterable, Iterator
from dataclasses import dataclass, replace
from itertools import pairwise

from orgrag.ingestion.blocks import Block, Box

MAX_TOKENS = 420
OVERLAP_TOKENS = 60
# About 25 seconds of speech, so that a citation opens a recording close to the words it relies on.
SPEECH_MAX_TOKENS = 80
SPEECH_OVERLAP_TOKENS = 15
TOKEN = re.compile(r"\w+|[^\w\s]")
SENTENCE_END = re.compile(r"(?<=[.!?])\s+(?=[\"'(\[]?[A-Z0-9])|\n+")


@dataclass(frozen=True)
class Chunk:
    """A passage that is embedded, searched and cited as one unit."""

    ordinal: int
    content: str
    section: str | None
    boxes: tuple[Box, ...]
    t_start: float | None
    t_end: float | None
    cues: tuple[tuple[int, float], ...]
    """Where each spoken sentence starts: its position in the content and its time in seconds."""
    token_count: int

    @property
    def page_start(self) -> int | None:
        """First page the passage touches."""
        return min((box.page for box in self.boxes), default=None)

    @property
    def page_end(self) -> int | None:
        """Last page the passage touches."""
        return max((box.page for box in self.boxes), default=None)


def count_tokens(text: str) -> int:
    """Count words and punctuation marks, a stable stand-in for model tokens."""
    return len(TOKEN.findall(text))


def split_sentences(text: str) -> list[str]:
    """Split prose into sentences without losing characters other than the separating whitespace."""
    return [part.strip() for part in SENTENCE_END.split(text) if part.strip()]


def _hard_split(text: str, limit: int) -> Iterator[str]:
    """Cut a sentence that alone exceeds the limit, on token boundaries."""
    start = 0
    tokens = list(TOKEN.finditer(text))
    for index in range(limit, len(tokens), limit):
        end = tokens[index].start()
        yield text[start:end].strip()
        start = end
    yield text[start:].strip()


def _split_table(text: str, limit: int) -> Iterator[str]:
    """Split an oversized table between rows, repeating its header in every part."""
    lines = text.splitlines()
    header, rows = lines[:2], lines[2:]
    header_tokens = count_tokens("\n".join(header))
    part: list[str] = []
    size = header_tokens
    for row in rows:
        row_tokens = count_tokens(row)
        if part and size + row_tokens > limit:
            yield "\n".join(header + part)
            part, size = [], header_tokens
        part.append(row)
        size += row_tokens
    yield "\n".join(header + part)


def _units(block: Block, limit: int) -> Iterator[Block]:
    if count_tokens(block.text) <= limit and (block.keep_whole or block.t_start is not None):
        yield block
    elif block.keep_whole:
        for part in _split_table(block.text, limit):
            yield replace(block, text=part)
    else:
        for sentence in split_sentences(block.text):
            pieces = [sentence] if count_tokens(sentence) <= limit else _hard_split(sentence, limit)
            for piece in pieces:
                yield replace(block, text=piece)


def _join(units: list[Block]) -> tuple[str, list[int]]:
    """Join sentences of one block with spaces, separate blocks with line breaks, and note where each one starts."""
    text = units[0].text
    positions = [0]
    for before, after in pairwise(units):
        same_flow = before.t_start is not None or (before.boxes == after.boxes and not after.keep_whole)
        text += " " if same_flow and not before.keep_whole else "\n"
        positions.append(len(text))
        text += after.text
    return text, positions


def _build(ordinal: int, units: list[Block]) -> Chunk:
    content, positions = _join(units)
    starts = [unit.t_start for unit in units if unit.t_start is not None]
    ends = [unit.t_end for unit in units if unit.t_end is not None]
    return Chunk(
        ordinal=ordinal,
        content=content,
        section=units[0].section,
        boxes=tuple(dict.fromkeys(box for unit in units for box in unit.boxes)),
        t_start=min(starts, default=None),
        t_end=max(ends, default=None),
        cues=tuple((at, unit.t_start) for at, unit in zip(positions, units, strict=True) if unit.t_start is not None),
        token_count=count_tokens(content),
    )


def _overlap(units: list[Block], budget: int) -> list[Block]:
    """Return the trailing sentences that fit in the overlap budget."""
    kept: list[Block] = []
    for unit in reversed(units):
        budget -= count_tokens(unit.text)
        if budget < 0 or unit.keep_whole:
            break
        kept.insert(0, unit)
    return kept


def chunk_blocks(
    blocks: Iterable[Block], max_tokens: int = MAX_TOKENS, overlap_tokens: int = OVERLAP_TOKENS
) -> list[Chunk]:
    """Group blocks into chunks of at most `max_tokens`."""
    chunks: list[Chunk] = []
    current: list[Block] = []
    fresh = 0  # units added since the last chunk was closed, excluding the overlap
    size = 0

    def close() -> None:
        if fresh:
            chunks.append(_build(len(chunks), current))

    for block in blocks:
        for unit in _units(block, max_tokens):
            tokens = count_tokens(unit.text)
            if current and unit.section != current[0].section:
                close()
                current, fresh, size = [], 0, 0
            elif current and size + tokens > max_tokens:
                close()
                current = _overlap(current, min(overlap_tokens, max_tokens - tokens))
                fresh, size = 0, sum(count_tokens(kept.text) for kept in current)
            current.append(unit)
            fresh += 1
            size += tokens
    close()
    return chunks
