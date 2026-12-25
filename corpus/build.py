"""Renders the demo corpus from corpus/source into real files in corpus/files.

Run from services/api: uv run --group corpus python ../../corpus/build.py
Audio and video need ffmpeg on the PATH. The Kokoro voice model is downloaded once to the user's cache folder.
"""

import json
import random
import re
import subprocess
import sys
import tempfile
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import soundfile
from docx import Document as WordDocument
from PIL import Image, ImageDraw, ImageFilter, ImageFont
from pptx import Presentation
from pptx.util import Inches, Pt
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

HERE = Path(__file__).parent
SOURCE, OUTPUT = HERE / "source", HERE / "files"
VOICE_CACHE = Path.home() / ".cache" / "orgrag" / "kokoro"
VOICE_URL = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/"
VOICES = {
    "Evelyn": "bf_emma", "Grace": "af_sarah", "Tomas": "bm_george", "Priya": "af_bella", "Mei": "af_nicole",
    "Daniel": "am_michael", "Narrator": "af_heart",
}  # fmt: skip
PAUSE_SECONDS = 0.45
SUFFIX = {"pdf": "pdf", "docx": "docx", "pptx": "pptx", "md": "md", "csv": "csv", "image": "png", "audio": "mp3", "video": "mp4"}
INK, ACCENT, RULE = colors.HexColor("#1c2430"), colors.HexColor("#0f5c5c"), colors.HexColor("#c9d1d6")


def blocks(text: str) -> list[tuple[str, object]]:
    """Read the small Markdown subset used by the sources: headings, tables, lists and paragraphs."""
    parsed: list[tuple[str, object]] = []
    for line in text.splitlines():
        if line.startswith("# "):
            parsed.append(("heading", line[2:]))
        elif line.startswith("|"):
            cells = [cell.strip() for cell in line.strip("|").split("|")]
            if set("".join(cells)) <= set("-"):
                continue
            if parsed and parsed[-1][0] == "table":
                parsed[-1][1].append(cells)
            else:
                parsed.append(("table", [cells]))
        elif match := re.match(r"(- |\d+\. )(.*)", line):
            parsed.append(("bullet" if match[1] == "- " else "step", match[2] if match[1] == "- " else line))
        elif line.strip():
            parsed.append(("paragraph", line))
    return parsed


def build_pdf(title: str, text: str, target: Path) -> None:
    body = ParagraphStyle("body", fontName="Helvetica", fontSize=10.5, leading=15.5, textColor=INK, spaceAfter=7)
    heading = ParagraphStyle("heading", parent=body, fontName="Helvetica-Bold", fontSize=13, leading=17, spaceBefore=11)
    cover = ParagraphStyle("cover", parent=heading, fontSize=21, leading=26, spaceBefore=0, spaceAfter=14)
    item = ParagraphStyle("item", parent=body, leftIndent=12, spaceAfter=4)

    def frame(canvas: object, document: object) -> None:
        canvas.setStrokeColor(ACCENT)
        canvas.setLineWidth(1.6)
        canvas.line(22 * mm, 283 * mm, 40 * mm, 283 * mm)
        canvas.setFont("Helvetica", 8)
        canvas.setFillColor(colors.HexColor("#5b6670"))
        canvas.drawString(22 * mm, 12 * mm, "Northwind Robotics")
        canvas.drawRightString(188 * mm, 12 * mm, f"Page {document.page}")

    story: list[object] = [Paragraph(title, cover)]
    for kind, value in blocks(text):
        if kind == "table":
            table = Table(value, hAlign="LEFT", repeatRows=1)
            table.setStyle(TableStyle([
                ("FONT", (0, 0), (-1, 0), "Helvetica-Bold", 9.5), ("FONT", (0, 1), (-1, -1), "Helvetica", 9.5),
                ("TEXTCOLOR", (0, 0), (-1, -1), INK), ("LINEBELOW", (0, 0), (-1, 0), 1, ACCENT),
                ("LINEBELOW", (0, 1), (-1, -1), 0.4, RULE), ("RIGHTPADDING", (0, 0), (-1, -1), 14),
                ("LEFTPADDING", (0, 0), (0, -1), 0), ("TOPPADDING", (0, 0), (-1, -1), 5),
            ]))  # fmt: skip
            story += [table, Spacer(1, 10)]
        else:
            style = {"heading": heading, "paragraph": body}.get(kind, item)
            story.append(Paragraph(f"&bull; {value}" if kind == "bullet" else str(value), style))
    SimpleDocTemplate(
        str(target), pagesize=A4, leftMargin=22 * mm, rightMargin=22 * mm, topMargin=22 * mm, bottomMargin=22 * mm,
        title=title, author="Northwind Robotics", invariant=1,
    ).build(story, onFirstPage=frame, onLaterPages=frame)  # fmt: skip


def build_docx(title: str, text: str, target: Path) -> None:
    document = WordDocument()
    document.add_heading(title, 0)
    for kind, value in blocks(text):
        if kind == "heading":
            document.add_heading(str(value), 1)
        elif kind == "table":
            table = document.add_table(rows=0, cols=len(value[0]), style="Light Grid Accent 1")
            for row in value:
                for cell, content in zip(table.add_row().cells, row, strict=True):
                    cell.text = content
        else:
            document.add_paragraph(str(value), style="List Bullet" if kind == "bullet" else None)
    document.save(target)


def build_pptx(title: str, text: str, target: Path) -> None:
    deck = Presentation()
    deck.slide_width, deck.slide_height = Inches(13.333), Inches(7.5)
    deck.slides.add_slide(deck.slide_layouts[5]).shapes.title.text = title
    for kind, value in blocks(text):
        if kind == "heading":
            slide = deck.slides.add_slide(deck.slide_layouts[5])
            slide.shapes.title.text = str(value)
            frame = slide.shapes.add_textbox(Inches(1), Inches(2), Inches(11), Inches(4)).text_frame
            frame.word_wrap = True
        else:
            for index, sentence in enumerate(re.split(r"(?<=\.) ", str(value))):
                paragraph = frame.paragraphs[0] if index == 0 else frame.add_paragraph()
                paragraph.text, paragraph.font.size = sentence, Pt(24)
    deck.save(target)


def build_scan(title: str, text: str, target: Path) -> None:
    """Draw a filled-in form, then age it: slight rotation, uneven light and grain."""
    generator = random.Random(title)  # noqa: S311 - reproducible noise, not cryptography
    page = Image.new("L", (1240, 1500), 250)
    draw = ImageDraw.Draw(page)
    lines = text.strip().splitlines()
    draw.text((110, 110), lines[0], font=ImageFont.load_default(46), fill=25)
    draw.line((110, 180, 1130, 180), fill=40, width=4)
    for index, line in enumerate(lines[1:]):
        label, _, value = line.partition(": ")
        top = 235 + index * 104
        draw.text((110, top), f"{label}:", font=ImageFont.load_default(29), fill=70)
        draw.text((470, top - 3), value, font=ImageFont.load_default(34), fill=20)
        draw.line((460, top + 48, 1130, top + 48), fill=165, width=2)
    page = page.rotate(generator.uniform(-1.1, 1.1), fillcolor=245, resample=Image.Resampling.BICUBIC)
    pixels = np.asarray(page.filter(ImageFilter.GaussianBlur(0.6)), dtype=np.float32)
    noise = np.random.default_rng(generator.randrange(2**32)).normal(0, 5, pixels.shape)
    light = np.linspace(1.0, 0.93, pixels.shape[1])[None, :]
    Image.fromarray(np.clip(pixels * light + noise, 0, 255).astype(np.uint8)).quantize(24).save(target, optimize=True)


def load_voice() -> object:
    from kokoro_onnx import Kokoro

    VOICE_CACHE.mkdir(parents=True, exist_ok=True)
    for name in ("kokoro-v1.0.int8.onnx", "voices-v1.0.bin"):
        if not (VOICE_CACHE / name).exists():
            partial = VOICE_CACHE / f"{name}.part"
            urllib.request.urlretrieve(VOICE_URL + name, partial)  # noqa: S310 - fixed https address
            partial.rename(VOICE_CACHE / name)
    return Kokoro(str(VOICE_CACHE / "kokoro-v1.0.int8.onnx"), str(VOICE_CACHE / "voices-v1.0.bin"))


def speak(voice: object, speaker: str, text: str) -> tuple[np.ndarray, int]:
    language = "en-gb" if VOICES[speaker].startswith("b") else "en-us"
    samples, rate = voice.create(text, voice=VOICES[speaker], speed=1.0, lang=language)
    return np.concatenate([samples, np.zeros(int(PAUSE_SECONDS * rate), dtype=samples.dtype)]), rate


def ffmpeg(*arguments: str) -> None:
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *arguments], check=True)


def build_audio(voice: object, text: str, target: Path) -> None:
    parts = [speak(voice, *line.split(": ", 1)) for line in text.strip().splitlines()]
    with tempfile.TemporaryDirectory() as folder:
        wav = Path(folder) / "speech.wav"
        soundfile.write(wav, np.concatenate([samples for samples, _ in parts]), parts[0][1])
        ffmpeg("-i", str(wav), "-ac", "1", "-b:a", "48k", "-map_metadata", "-1", str(target))


def build_video(voice: object, title: str, text: str, target: Path) -> None:
    slides: list[tuple[str, str]] = []
    for kind, value in blocks(text):
        if kind == "heading":
            slides.append((str(value), ""))
        else:
            slides[-1] = (slides[-1][0], str(value))
    with tempfile.TemporaryDirectory() as folder:
        clips = []
        for index, (heading, narration) in enumerate(slides):
            image = Image.new("RGB", (1280, 720), "#10222b")
            draw = ImageDraw.Draw(image)
            draw.text((90, 80), title, font=ImageFont.load_default(24), fill="#8fb3b0")
            draw.text((90, 130), heading, font=ImageFont.load_default(54), fill="#ffffff")
            draw.rectangle((90, 215, 190, 220), fill="#e0a03c")
            line, top = "", 270
            for word in narration.split() + [None]:
                if word is None or draw.textlength(f"{line} {word}", font=ImageFont.load_default(30)) > 1080:
                    draw.text((90, top), line.strip(), font=ImageFont.load_default(30), fill="#d6e2e4")
                    line, top = "", top + 50
                line += f" {word}" if word else ""
            picture, wav, clip = (Path(folder) / f"{index}.{suffix}" for suffix in ("png", "wav", "mp4"))
            image.save(picture)
            samples, rate = speak(voice, "Narrator", narration)
            soundfile.write(wav, samples, rate)
            ffmpeg(
                "-loop", "1", "-framerate", "5", "-i", str(picture), "-i", str(wav), "-c:v", "libx264", "-tune",
                "stillimage", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "64k", "-ac", "1", "-shortest", str(clip),
            )  # fmt: skip
            clips.append(f"file '{clip.as_posix()}'")
        listing = Path(folder) / "clips.txt"
        listing.write_text("\n".join(clips))
        ffmpeg("-f", "concat", "-safe", "0", "-i", str(listing), "-c", "copy", "-movflags", "+faststart", str(target))


def main() -> None:
    OUTPUT.mkdir(exist_ok=True)
    manifest = json.loads((HERE / "manifest.json").read_text(encoding="utf-8"))
    voice = load_voice()

    def build(entry: dict[str, str]) -> None:
        kind, title = entry["format"], entry["title"]
        source = SOURCE / f"{entry['slug']}.{'csv' if kind == 'csv' else 'md'}"
        text = source.read_text(encoding="utf-8")
        target = OUTPUT / f"{entry['slug']}.{SUFFIX[kind]}"
        if kind == "audio":
            build_audio(voice, text, target)
        elif kind == "video":
            build_video(voice, title, text, target)
        elif kind in {"md", "csv"}:
            target.write_text(text, encoding="utf-8", newline="\n")
        else:
            {"pdf": build_pdf, "docx": build_docx, "pptx": build_pptx, "image": build_scan}[kind](title, text, target)

    with ThreadPoolExecutor(4) as pool:
        list(pool.map(build, manifest))
    total = sum(file.stat().st_size for file in OUTPUT.iterdir())
    sys.stdout.write(f"{len(manifest)} files, {total / 1e6:.1f} MB in {OUTPUT}\n")


if __name__ == "__main__":
    main()
