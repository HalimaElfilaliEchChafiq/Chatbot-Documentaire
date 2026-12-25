import re

from hypothesis import given
from hypothesis import strategies as st

from orgrag.ingestion.blocks import Block, Box
from orgrag.ingestion.chunking import chunk_blocks, count_tokens, split_sentences

words = st.text(alphabet="abcdefg", min_size=1, max_size=8)
sentences = st.lists(words, min_size=1, max_size=30).map(lambda parts: " ".join(parts).capitalize() + ".")
prose = st.lists(sentences, min_size=1, max_size=8).map(" ".join)
blocks = st.lists(st.builds(Block, text=prose, section=st.sampled_from([None, "A", "B"])), max_size=8)


@given(blocks, st.integers(20, 80))
def test_chunks_respect_the_limit_and_lose_no_words(source: list[Block], limit: int) -> None:
    chunks = chunk_blocks(source, max_tokens=limit, overlap_tokens=limit // 5)
    assert [chunk.ordinal for chunk in chunks] == list(range(len(chunks)))
    assert all(0 < chunk.token_count <= limit for chunk in chunks)
    seen = " ".join(chunk.content for chunk in chunks)
    for block in source:
        for sentence in split_sentences(block.text):
            if count_tokens(sentence) <= limit:
                assert sentence in seen


@given(blocks)
def test_sections_are_never_mixed(source: list[Block]) -> None:
    by_section: dict[str | None, str] = {}
    for block in source:
        by_section[block.section] = by_section.get(block.section, "") + " " + block.text
    for chunk in chunk_blocks(source, max_tokens=60, overlap_tokens=10):
        for word in re.findall(r"\w+", chunk.content):
            assert word in by_section[chunk.section]


def test_overlap_repeats_whole_trailing_sentences() -> None:
    text = "Alpha one two three. Beta one two three. Gamma one two three."
    first, second = chunk_blocks([Block(text)], max_tokens=10, overlap_tokens=5)
    assert first.content == "Alpha one two three. Beta one two three."
    assert second.content == "Beta one two three. Gamma one two three."


def test_tables_stay_whole_and_oversized_tables_repeat_the_header() -> None:
    rows = [f"| r{number} | v |" for number in range(6)]
    table = "\n".join(["| k | v |", "|---|---|", *rows])
    assert [chunk.content for chunk in chunk_blocks([Block(table, keep_whole=True)], max_tokens=200)] == [table]
    parts = chunk_blocks([Block(table, keep_whole=True)], max_tokens=30)
    assert len(parts) > 1
    assert all(part.content.startswith("| k | v |\n|---|---|\n") for part in parts)
    assert [line for part in parts for line in part.content.splitlines()[2:]] == rows
    assert all(part.token_count <= 30 for part in parts)


def test_a_sentence_longer_than_the_limit_is_cut_on_words() -> None:
    text = " ".join(f"word{number}" for number in range(25))
    chunks = chunk_blocks([Block(text)], max_tokens=10, overlap_tokens=0)
    assert [chunk.token_count for chunk in chunks] == [10, 10, 5]
    assert " ".join(chunk.content for chunk in chunks) == text


def test_positions_cover_every_source_block() -> None:
    pages = [
        Block("First.", boxes=(Box(2, 0.1, 0.1, 0.9, 0.2),)),
        Block("Second.", boxes=(Box(3, 0, 0, 1, 1),)),
    ]
    (chunk,) = chunk_blocks(pages)
    assert (chunk.page_start, chunk.page_end, len(chunk.boxes)) == (2, 3, 2)
    assert chunk.content == "First.\nSecond."
    (spoken,) = chunk_blocks([Block("One.", t_start=1.0, t_end=2.0), Block("Two.", t_start=2.0, t_end=4.5)])
    assert (spoken.t_start, spoken.t_end, spoken.content) == (1.0, 4.5, "One. Two.")
    assert (spoken.page_start, spoken.page_end) == (None, None)


def test_nothing_in_nothing_out() -> None:
    assert chunk_blocks([]) == []


def test_box_dictionary_is_rounded() -> None:
    assert Box(1, 0.123456, 0, 1, 0.99999).as_dict() == {"page": 1, "l": 0.1235, "t": 0, "r": 1, "b": 1.0}
