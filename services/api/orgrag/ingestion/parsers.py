"""Turns files into blocks: Docling for documents and images, faster-whisper for speech."""

import csv
import sys
from collections.abc import Callable
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

from orgrag.ingestion.blocks import Block, Box, ParsedDocument

type Progress = Callable[[float], None]
GPU_WHISPER = ("dropbox-dash/faster-whisper-large-v3-turbo", "0a363e9161cbc7ed1431c9597a8ceaf0c4f78fcf")
CPU_WHISPER = ("Systran/faster-whisper-small", "536b0662742c02347bc0e980a01041f333bce120")
# Whole numbers for the weights halve the graphics memory of the model and leave the text the same.
GPU_COMPUTE = "int8_float16"
WHISPER_BATCH = 2
SEGMENT_SECONDS = 25.0
CSV_SAMPLE = 4096


class UnreadableFileError(Exception):
    """The file was accepted but no content could be extracted from it."""


def resolve_device(requested: str) -> Literal["cpu", "cuda"]:
    """Use the GPU when it is asked for or available."""
    if requested == "cpu":
        return "cpu"
    import torch

    return "cuda" if torch.cuda.is_available() else "cpu"


@lru_cache(maxsize=2)
def converter(device: str) -> Any:
    """Return the document converter for a device, created once."""
    from docling.datamodel.accelerator_options import AcceleratorOptions
    from docling.datamodel.base_models import InputFormat
    from docling.datamodel.pipeline_options import PdfPipelineOptions
    from docling.document_converter import DocumentConverter, ImageFormatOption, PdfFormatOption

    options = PdfPipelineOptions(accelerator_options=AcceleratorOptions(device=device, num_threads=8))
    return DocumentConverter(
        allowed_formats=[
            InputFormat.PDF,
            InputFormat.IMAGE,
            InputFormat.DOCX,
            InputFormat.PPTX,
            InputFormat.MD,
        ],
        format_options={
            InputFormat.PDF: PdfFormatOption(pipeline_options=options),
            InputFormat.IMAGE: ImageFormatOption(pipeline_options=options),
        },
    )


def prepare_converter(device: str) -> None:
    """Load the layout models, downloading them when they are missing."""
    from docling.datamodel.base_models import InputFormat

    for kind in (InputFormat.PDF, InputFormat.IMAGE):
        converter(device).initialize_pipeline(kind)


def _boxes(item: Any, pages: Any) -> tuple[Box, ...]:
    boxes = []
    for provenance in item.prov:
        page = pages.get(provenance.page_no)
        if page is None or not page.size.width or not page.size.height:
            continue
        box = provenance.bbox.to_top_left_origin(page_height=page.size.height)
        width, height = page.size.width, page.size.height
        boxes.append(Box(provenance.page_no, box.l / width, box.t / height, box.r / width, box.b / height))
    return tuple(boxes)


def parse_document(path: Path, device: str) -> ParsedDocument:
    """Parse a PDF, Office, Markdown or image file with its layout."""
    from docling_core.types.doc.document import SectionHeaderItem, TableItem, TextItem, TitleItem

    document = converter(device).convert(path).document
    parsed = ParsedDocument(page_count=len(document.pages) or None)
    trail: list[tuple[int, str]] = []
    bare: Block | None = None  # the last heading, while nothing has followed it

    def keep_bare(level: int) -> None:
        # A heading without text below it is content of its own, such as a slide that only has a title.
        if bare is not None and level <= trail[-1][0]:
            parsed.blocks.append(bare)

    for item, _ in document.iterate_items():
        if isinstance(item, TitleItem | SectionHeaderItem):
            level = 0 if isinstance(item, TitleItem) else item.level
            keep_bare(level)
            trail = [entry for entry in trail if entry[0] < level]
            above = " / ".join(text for _, text in trail) or None
            trail.append((level, item.text.strip()))
            bare = Block(item.text.strip(), above, boxes=_boxes(item, document.pages)) if item.text.strip() else None
            continue
        section = " / ".join(text for _, text in trail) or None
        if isinstance(item, TableItem):
            text = item.export_to_markdown(doc=document).strip()
        elif isinstance(item, TextItem):
            text = item.text.strip()
        else:
            continue
        if text:
            bare = None
            parsed.blocks.append(
                Block(text, section, keep_whole=isinstance(item, TableItem), boxes=_boxes(item, document.pages))
            )
    keep_bare(0)
    return parsed


def parse_text(path: Path) -> ParsedDocument:
    """Read a plain text file, one block per paragraph."""
    paragraphs = path.read_text(encoding="utf-8", errors="replace").split("\n\n")
    return ParsedDocument([Block(text.strip()) for text in paragraphs if text.strip()])


def parse_table(path: Path) -> ParsedDocument:
    """Read a CSV file as one table, so that every passage repeats the column names."""
    with path.open(encoding="utf-8-sig", errors="replace", newline="") as file:
        sample = file.read(CSV_SAMPLE)
        file.seek(0)
        try:
            dialect: Any = csv.Sniffer().sniff(sample, ",;\t|")
        except csv.Error:
            dialect = csv.excel
        cleaned = ([" ".join(cell.split()).replace("|", "/") for cell in row] for row in csv.reader(file, dialect))
        rows = [row for row in cleaned if any(row)]
    if not rows:
        return ParsedDocument([])
    header, *body = [f"| {' | '.join(row)} |" for row in rows]
    return ParsedDocument([Block("\n".join([header, f"|{' --- |' * len(rows[0])}", *body]), keep_whole=True)])


def load_cuda_12() -> None:
    """Load the CUDA 12 library of the speech engine. It is found by name once it is in the process."""
    import ctypes
    from importlib.metadata import files

    for file in files("nvidia-cublas-cu12") or ():
        if file.name in {"libcublas.so.12", "cublas64_12.dll"}:
            ctypes.CDLL(str(file.locate()))


@lru_cache(maxsize=1)
def _whisper(device: str, model: str) -> Any:
    from faster_whisper import BatchedInferencePipeline, WhisperModel

    name, revision = GPU_WHISPER if device == "cuda" else CPU_WHISPER
    if model:
        name, revision = model, None  # type: ignore[assignment]
    if device == "cuda":
        load_cuda_12()
    compute = GPU_COMPUTE if device == "cuda" else "int8"
    return BatchedInferencePipeline(WhisperModel(name, device=device, compute_type=compute, revision=revision))


def release_models(*, speech: bool = True, layout: bool = True) -> None:
    """Free the speech and layout models, so that their video memory is available to others again."""
    import gc

    loaded = (speech and _whisper.cache_info().currsize) or (layout and converter.cache_info().currsize)
    if speech:
        _whisper.cache_clear()
    if layout:
        converter.cache_clear()
    if not loaded:
        return
    gc.collect()
    release_video_memory()


def release_video_memory() -> None:
    """Return memory that PyTorch keeps for later to the graphics card."""
    torch = sys.modules.get("torch")
    if torch is not None and torch.cuda.is_available():
        torch.cuda.empty_cache()


def group_words(words: list[tuple[float, float, str]], limit: float = SEGMENT_SECONDS) -> list[Block]:
    """Group timed words into sentences, cutting sentences that run longer than `limit` seconds."""
    blocks: list[Block] = []
    current: list[tuple[float, float, str]] = []
    for word in words:
        current.append(word)
        if word[2].rstrip().endswith((".", "!", "?")) or word[1] - current[0][0] >= limit:
            blocks.append(_spoken(current))
            current = []
    if current:
        blocks.append(_spoken(current))
    return [block for block in blocks if block.text]


def _spoken(words: list[tuple[float, float, str]]) -> Block:
    text = "".join(word for _, _, word in words).strip()
    return Block(text, t_start=round(words[0][0], 2), t_end=round(words[-1][1], 2))


def parse_speech(path: Path, device: str, model: str, progress: Progress) -> ParsedDocument:
    """Transcribe an audio or video file with word timestamps."""
    segments, info = _whisper(device, model).transcribe(
        str(path), batch_size=WHISPER_BATCH, word_timestamps=True, vad_filter=True
    )
    words: list[tuple[float, float, str]] = []
    for segment in segments:
        words.extend((word.start, word.end, word.word) for word in segment.words or [])
        progress(min(segment.end / max(info.duration, 1.0), 1.0))
    return ParsedDocument(group_words(words), duration_s=round(info.duration, 2))


def parse(path: Path, media_type: str, device: str, whisper_model: str, progress: Progress) -> ParsedDocument:
    """Parse any supported file, or raise `UnreadableFileError`."""
    # A graphics card also holds the models that answer questions, so only one kind of reading model stays loaded there.
    crowded = device == "cuda"
    if media_type.startswith(("audio/", "video/")):
        if crowded:
            release_models(speech=False)
        parsed = parse_speech(path, device, whisper_model, progress)
        problem = "No speech was found in this recording."
    else:
        readers = {"text/plain": parse_text, "text/csv": parse_table}
        if crowded and media_type not in readers:
            release_models(layout=False)
        parsed = readers[media_type](path) if media_type in readers else parse_document(path, device)
        problem = "No text was found in this file."
    if not parsed.blocks:
        raise UnreadableFileError(problem)
    return parsed
