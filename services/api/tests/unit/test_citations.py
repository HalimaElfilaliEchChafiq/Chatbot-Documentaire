import re
from itertools import pairwise

from hypothesis import given
from hypothesis import strategies as st

from orgrag.generation.citations import CitationStream


def run(pieces: list[str], sources: int = 9) -> tuple[list[str], CitationStream]:
    stream = CitationStream(sources)
    shown = [stream.feed(piece) for piece in pieces]
    return [*shown, stream.finish()], stream


def test_numbers_follow_first_appearance() -> None:
    shown, stream = run(["Forty days [5]. Paid [2][5]."])
    assert "".join(shown) == "Forty days [1]. Paid [2][1]."
    assert stream.cited == {5: 1, 2: 2}


def test_grouped_markers_are_separated_and_deduplicated() -> None:
    assert "".join(run(["A [3, 1; 3]."])[0]) == "A [1][2]."


def test_unknown_sources_are_dropped() -> None:
    shown, stream = run(["A [12]. B [0]. C [2]."], sources=3)
    assert "".join(shown) == "A . B . C [1]."
    assert stream.cited == {2: 1}


def test_ordinary_brackets_pass_through() -> None:
    assert "".join(run(["Use [draft] and a[i], then [", "end]"])[0]) == "Use [draft] and a[i], then [end]"


def test_an_unfinished_marker_is_held_back_then_released() -> None:
    stream = CitationStream(3)
    assert stream.feed("Yes [") == "Yes "
    assert stream.feed("2") == ""
    assert stream.feed("] ok") == "[1] ok"
    assert stream.feed(" [3") == " "
    assert stream.finish() == "[3"


def test_the_no_answer_signal_never_reaches_the_reader() -> None:
    assert "".join(run(["The sources do not say. [NO_", "ANSWER]"])[0]) == "The sources do not say. "
    assert "".join(run(["Not stated. NO_ANSWER"])[0]) == "Not stated. "
    assert "".join(run(["N", "O doubt [1]"])[0]) == "NO doubt [1]"


text = st.lists(
    st.sampled_from(["word ", "[1]", "[2]", "[3, 4]", "[7]", ". ", "[x]", "[", "NO", "NO_ANSWER"]), max_size=20
).map("".join)


@given(text, st.data())
def test_streaming_in_any_pieces_equals_one_piece(source: str, data: st.DataObject) -> None:
    cuts = sorted(data.draw(st.sets(st.integers(0, len(source)), max_size=8)) | {0, len(source)})
    pieces = [source[a:b] for a, b in pairwise(cuts)]
    shown, stream = run(pieces, sources=5)
    whole, reference = run([source], sources=5)
    assert "".join(shown) == "".join(whole)
    assert stream.cited == reference.cited


@given(text, st.data())
def test_shown_numbers_are_consecutive_from_one(source: str, data: st.DataObject) -> None:
    del data
    shown = "".join(run([source], sources=5)[0])
    order = list(dict.fromkeys(int(number) for number in re.findall(r"\[(\d+)\]", shown)))
    assert order == list(range(1, len(order) + 1))
