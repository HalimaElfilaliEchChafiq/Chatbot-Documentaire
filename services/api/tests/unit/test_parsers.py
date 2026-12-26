"""Turning converted documents and transcripts into blocks. The heavy converters are replaced, their output is not."""

import sys
from functools import lru_cache
from pathlib import Path
from types import ModuleType, SimpleNamespace

import pytest
from docling_core.types.doc.base import BoundingBox, CoordOrigin, Size
from docling_core.types.doc.document import DoclingDocument, ProvenanceItem, TableCell, TableData
from docling_core.types.doc.labels import DocItemLabel

from orgrag.core.config import Settings
from orgrag.ingestion import parsers
from orgrag.ingestion.blocks import Block
from orgrag.retrieval.rerank import Reranker


def place(top: float) -> ProvenanceItem:
    box = BoundingBox(l=100, t=top, r=500, b=top + 50, coord_origin=CoordOrigin.TOPLEFT)
    return ProvenanceItem(page_no=1, bbox=box, charspan=(0, 1))


def cell(text: str, row: int, column: int) -> TableCell:
    return TableCell(
        text=text, start_row_offset_idx=row, end_row_offset_idx=row + 1, start_col_offset_idx=column,
        end_col_offset_idx=column + 1, column_header=row == 0,
    )  # fmt: skip


def test_documents_keep_sections_tables_and_positions(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    document = DoclingDocument(name="policy")
    document.add_page(page_no=1, size=Size(width=1000, height=1000))
    document.add_title("Leave Policy")
    document.add_text(DocItemLabel.PARAGRAPH, "Everyone gets 28 days.", prov=place(100))
    document.add_heading("Carry over", level=1)
    cells = [cell(text, row, column) for row, line in enumerate([["Year", "Days"], ["2027", "5"]])
             for column, text in enumerate(line)]  # fmt: skip
    document.add_table(TableData(table_cells=cells, num_rows=2, num_cols=2), prov=place(300))
    document.add_heading("Sick leave", level=1)
    document.add_text(DocItemLabel.PARAGRAPH, "Call your manager.")
    converter = SimpleNamespace(convert=lambda _: SimpleNamespace(document=document))
    monkeypatch.setattr(parsers, "converter", lambda _: converter)

    parsed = parsers.parse(tmp_path / "policy.pdf", "application/pdf", "cpu", "", lambda _: None)

    assert parsed.page_count == 1
    assert [block.section for block in parsed.blocks] == [
        "Leave Policy", "Leave Policy / Carry over", "Leave Policy / Sick leave",
    ]  # fmt: skip
    first, table, last = parsed.blocks
    assert [box.as_dict() for box in first.boxes] == [{"page": 1, "l": 0.1, "t": 0.1, "r": 0.5, "b": 0.15}]
    assert table.keep_whole
    assert "2027" in table.text
    assert last.boxes == ()


def test_speech_is_grouped_into_timed_sentences(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    def word(start: float, text: str) -> SimpleNamespace:
        return SimpleNamespace(start=start, end=start + 0.5, word=text)

    segments = [
        SimpleNamespace(end=2.0, words=[word(0.0, " Good"), word(0.5, " morning.")]),
        SimpleNamespace(end=4.0, words=[word(2.0, " Twelve"), word(2.5, " arms.")]),
        SimpleNamespace(end=4.0, words=None),
    ]

    class Pipeline:
        def __init__(self, model: object) -> None:
            del model

        def transcribe(self, *_: object, **options: object) -> tuple[list[SimpleNamespace], SimpleNamespace]:
            assert options["word_timestamps"]
            return segments, SimpleNamespace(duration=4.0)

    module = ModuleType("faster_whisper")
    module.BatchedInferencePipeline = Pipeline  # type: ignore[attr-defined]
    module.WhisperModel = lambda *_, **__: None  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "faster_whisper", module)
    parsers.release_models()
    progress: list[float] = []

    parsed = parsers.parse(tmp_path / "meeting.mp3", "audio/mpeg", "cpu", "", progress.append)
    parsers.release_models()

    assert [(block.text, block.t_start, block.t_end) for block in parsed.blocks] == [
        ("Good morning.", 0.0, 1.0),
        ("Twelve arms.", 2.0, 3.0),
    ]
    assert parsed.duration_s == 4.0
    assert progress == [0.5, 1.0, 1.0]


def test_long_sentences_are_cut_so_that_times_stay_useful() -> None:
    words = [(float(second), second + 1.0, " word") for second in range(60)]
    blocks = parsers.group_words(words, limit=25)
    assert len(blocks) == 3
    assert all((block.t_end or 0) - (block.t_start or 0) <= 25 for block in blocks)


def test_silence_and_blank_files_are_explained(tmp_path: Path) -> None:
    file = tmp_path / "empty.txt"
    file.write_text("\n\n  \n", encoding="utf-8")
    with pytest.raises(parsers.UnreadableFileError, match="No text was found"):
        parsers.parse(file, "text/plain", "cpu", "", lambda _: None)


async def test_the_reranker_scores_pairs_and_skips_empty_lists(monkeypatch: pytest.MonkeyPatch) -> None:
    class Model:
        def predict(self, pairs: list[tuple[str, str]], **_: object) -> list[float]:
            return [float(question in passage) for question, passage in pairs]

    torch = ModuleType("torch")
    torch.nn = SimpleNamespace(Sigmoid=object)  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "torch", torch)
    reranker = Reranker(Settings())
    monkeypatch.setattr(reranker, "_model", Model())
    assert await reranker.score("grease", ["new grease", "salary"]) == [1.0, 0.0]
    assert await reranker.score("grease", []) == []


def test_a_csv_file_becomes_one_table(tmp_path: Path) -> None:
    file = tmp_path / "spares.csv"
    file.write_text("\ufeffPart;Stock\nGripper | left;4\n;\nBelt;12\n", encoding="utf-8")
    (table,) = parsers.parse_table(file).blocks
    assert table.keep_whole
    assert table.text == "| Part | Stock |\n| --- | --- |\n| Gripper / left | 4 |\n| Belt | 12 |"
    file.write_text(" \n", encoding="utf-8")
    assert parsers.parse_table(file).blocks == []


def test_a_heading_without_text_is_kept(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    document = DoclingDocument(name="slides")
    document.add_page(page_no=1, size=Size(width=1000, height=1000))
    document.add_title("Safety week", prov=place(0))
    document.add_heading("Wear gloves", level=1, prov=place(100))
    document.add_heading("Report near misses", level=1, prov=place(200))
    document.add_text(DocItemLabel.TEXT, "Use the yellow form.", prov=place(300))
    document.add_heading("Thank you", level=1, prov=place(400))
    converted = SimpleNamespace(convert=lambda _: SimpleNamespace(document=document))
    monkeypatch.setattr(parsers, "converter", lambda _: converted)
    blocks = parsers.parse_document(tmp_path / "slides.pptx", "cpu").blocks
    assert [(block.section, block.text) for block in blocks] == [
        ("Safety week", "Wear gloves"),
        ("Safety week / Report near misses", "Use the yellow form."),
        ("Safety week", "Thank you"),
    ]


def test_only_one_kind_of_reading_model_stays_loaded(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    released: list[dict[str, bool]] = []
    parsed = parsers.ParsedDocument([Block("Text")])
    monkeypatch.setattr(parsers, "release_models", lambda **kinds: released.append(kinds))
    monkeypatch.setattr(parsers, "parse_speech", lambda *_: parsed)
    monkeypatch.setattr(parsers, "parse_document", lambda *_: parsed)

    parsers.parse(tmp_path / "meeting.mp3", "audio/mpeg", "cuda", "", lambda _: None)
    parsers.parse(tmp_path / "report.pdf", "application/pdf", "cuda", "", lambda _: None)

    assert released == [{"speech": False}, {"layout": False}]


def test_the_processor_keeps_both_kinds_of_reading_models(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    released: list[dict[str, bool]] = []
    parsed = parsers.ParsedDocument([Block("Text")])
    monkeypatch.setattr(parsers, "release_models", lambda **kinds: released.append(kinds))
    monkeypatch.setattr(parsers, "parse_speech", lambda *_: parsed)
    monkeypatch.setattr(parsers, "parse_document", lambda *_: parsed)

    parsers.parse(tmp_path / "meeting.mp3", "audio/mpeg", "cpu", "", lambda _: None)
    parsers.parse(tmp_path / "report.pdf", "application/pdf", "cpu", "", lambda _: None)

    assert released == []


def test_releasing_one_kind_of_model_keeps_the_other(monkeypatch: pytest.MonkeyPatch) -> None:
    speech, layout = lru_cache(object), lru_cache(object)
    emptied: list[bool] = []
    monkeypatch.setattr(parsers, "_whisper", speech)
    monkeypatch.setattr(parsers, "converter", layout)
    monkeypatch.setattr(parsers, "release_video_memory", lambda: emptied.append(True))
    speech()
    layout()

    parsers.release_models(speech=False)
    assert (speech.cache_info().currsize, layout.cache_info().currsize) == (1, 0)
    parsers.release_models(speech=False)
    assert emptied == [True], "nothing was loaded, so there was nothing to free"
    layout()
    parsers.release_models(layout=False)
    assert (speech.cache_info().currsize, layout.cache_info().currsize) == (0, 1)
