"""Compares ways to read PDFs and scans against the text the demo files were made from."""

import json
import re
import time
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import Any

from orgrag.eval.dataset import SUFFIX, plain

FURNITURE = re.compile(r"\bnorthwind robotics page \d+\b|\bpage \d+ northwind robotics\b")
DOCUMENT_VLM = ("PaddlePaddle/PaddleOCR-VL-1.8", "7ce6ff8e4aac449e61f6086641912161b09216ae")
PAGE_DPI = 144
POINTS_PER_INCH = 72
MAX_PIXELS = 1280 * 28 * 28
MAX_TOKENS = 1500

type Reader = Callable[[Path], str]


def reference_text(title: str, source: str) -> str:
    """Return the words a perfect reader finds."""
    lines = [line for line in source.splitlines() if not re.fullmatch(r"[|\s:-]+", line)]
    return plain("\n".join([title, *lines]))


def table_rows(source: str) -> list[str]:
    """Return each table row of a source as the words of its cells, in order."""
    rows = [line for line in source.splitlines() if line.startswith("|") and not re.fullmatch(r"[|\s:-]+", line)]
    return [plain(row) for row in rows]


def rows_kept(source: str, output: str) -> tuple[int, int]:
    """Count the table rows whose cells are still together on one line of the output."""
    lines = [f" {plain(line)} " for line in re.split(r"\n|<nl>", re.sub(r"<(?:[flux]cel|ecel)>", " | ", output))]
    rows = table_rows(source)
    return sum(any(f" {row} " in line for line in lines) for row in rows), len(rows)


def docling_reader(device: str) -> Reader:
    """Read with the layout and table models that the product uses."""
    from orgrag.ingestion.parsers import converter, prepare_converter

    prepare_converter(device)
    return lambda path: str(converter(device).convert(path).document.export_to_markdown())


def embedded_text_reader() -> Reader:
    """Read only the text stored in a PDF. A scan has none."""
    import pypdfium2

    def read(path: Path) -> str:
        if path.suffix != ".pdf":
            return ""
        document = pypdfium2.PdfDocument(path)
        return "\n".join(page.get_textpage().get_text_bounded() for page in document)

    return read


def vision_model_reader() -> Reader:
    """Read a picture of each page with a small vision and language model."""
    import pypdfium2
    import torch
    from PIL import Image
    from transformers import AutoModelForImageTextToText, AutoProcessor

    name, revision = DOCUMENT_VLM
    model = AutoModelForImageTextToText.from_pretrained(name, revision=revision, dtype=torch.bfloat16).to("cuda").eval()
    processor = AutoProcessor.from_pretrained(name, revision=revision)

    def read_page(image: Any) -> str:
        content = [{"type": "image", "image": image.convert("RGB")}, {"type": "text", "text": "OCR:"}]
        size = {"shortest_edge": processor.image_processor.size["shortest_edge"], "longest_edge": MAX_PIXELS}
        inputs = processor.apply_chat_template(
            [{"role": "user", "content": content}], add_generation_prompt=True, tokenize=True, return_dict=True,
            return_tensors="pt", processor_kwargs={"images_kwargs": {"size": size}},
        ).to("cuda")  # fmt: skip
        with torch.inference_mode():
            produced = model.generate(**inputs, max_new_tokens=MAX_TOKENS, do_sample=False)
        return str(processor.decode(produced[0][inputs["input_ids"].shape[-1] :], skip_special_tokens=True))

    def read(path: Path) -> str:
        if path.suffix != ".pdf":
            return read_page(Image.open(path))
        pages = pypdfium2.PdfDocument(path)
        return "\n".join(read_page(page.render(scale=PAGE_DPI / POINTS_PER_INCH).to_pil()) for page in pages)

    return read


def page_count(path: Path) -> int:
    """Count the pages of a PDF. A scan is one page."""
    import pypdfium2

    return len(pypdfium2.PdfDocument(path)) if path.suffix == ".pdf" else 1


def reading(corpus: Path, say: Callable[[str], None], memory: Callable[[], int]) -> list[dict[str, Any]]:
    """Read every PDF and scan with each reader and compare the result with the source."""
    import jiwer

    from orgrag.ingestion.parsers import release_models

    entries = [
        entry for entry in json.loads((corpus / "manifest.json").read_text(encoding="utf-8"))
        if entry["format"] in {"pdf", "image"}
    ]  # fmt: skip
    files = [corpus / "files" / f"{entry['slug']}.{SUFFIX.get(entry['format'], 'pdf')}" for entry in entries]
    sources = [(corpus / "source" / f"{entry['slug']}.md").read_text(encoding="utf-8") for entry in entries]
    pages = sum(page_count(path) for path in files)

    def error_rate(outputs: Sequence[str], kind: str) -> float:
        pairs = [
            (reference_text("" if entry["format"] == "image" else entry["title"], source),
             FURNITURE.sub("", plain(output)))
            for entry, source, output in zip(entries, sources, outputs, strict=True) if entry["format"] == kind
        ]  # fmt: skip
        return round(float(jiwer.wer([a for a, _ in pairs], [b or "nothing" for _, b in pairs])), 4)

    rows = []
    readers: tuple[tuple[str, Callable[[], Reader]], ...] = (
        ("Docling with layout, tables and text recognition", lambda: docling_reader("cuda")),
        ("Text stored in the PDF (PDFium)", embedded_text_reader),
        ("PaddleOCR-VL 1.8, page as a picture", vision_model_reader),
    )
    for name, load in readers:
        before = memory()
        read = load()
        read(files[0])
        started = time.perf_counter()
        outputs = [read(path) for path in files]
        seconds = time.perf_counter() - started
        kept = [rows_kept(source, output) for source, output in zip(sources, outputs, strict=True)]
        rows.append({
            "name": name, "pages": pages, "pages_per_s": round(pages / seconds, 2),
            "word_error_rate_pdf": error_rate(outputs, "pdf"), "word_error_rate_scan": error_rate(outputs, "image"),
            "table_rows_kept": sum(found for found, _ in kept), "table_rows": sum(total for _, total in kept),
            "memory_mib": max(memory() - before, 0),
        })  # fmt: skip
        say(json.dumps(rows[-1]))
        del read
        release_models()
    return rows
