"""The neutral document model shared by all parsers."""

from dataclasses import dataclass, field


@dataclass(frozen=True)
class Box:
    """A rectangle on a page, in fractions of the page size with the origin at the top left."""

    page: int
    left: float
    top: float
    right: float
    bottom: float

    def as_dict(self) -> dict[str, float | int]:
        """Return the form stored with a chunk."""
        return {
            "page": self.page,
            "l": round(self.left, 4),
            "t": round(self.top, 4),
            "r": round(self.right, 4),
            "b": round(self.bottom, 4),
        }


@dataclass(frozen=True)
class Block:
    """A paragraph, list item, table or spoken segment with its place in the source."""

    text: str
    section: str | None = None
    keep_whole: bool = False
    boxes: tuple[Box, ...] = ()
    t_start: float | None = None
    t_end: float | None = None


@dataclass
class ParsedDocument:
    """Everything a parser learned about a file."""

    blocks: list[Block] = field(default_factory=list)
    page_count: int | None = None
    duration_s: float | None = None
