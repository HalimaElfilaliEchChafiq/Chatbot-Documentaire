import io
import zipfile

import pytest

from orgrag.ingestion.files import FileType, clean_filename, inspect_office, size_limit, sniff


def archive(*names: str) -> io.BytesIO:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as package:
        for name in names:
            package.writestr(name, "x")
    buffer.seek(0)
    return buffer


@pytest.mark.parametrize(
    ("head", "name", "expected"),
    [
        (b"%PDF-1.7", "a.txt", "application/pdf"),
        (b"\x89PNG\r\n\x1a\n", "a", "image/png"),
        (b"\xff\xd8\xff\xe0", "a", "image/jpeg"),
        (b"RIFF\0\0\0\0WAVE", "a", "audio/wav"),
        (b"RIFF\0\0\0\0WEBP", "a", "image/webp"),
        (b"RIFF\0\0\0\0AVI ", "a", None),
        (b"\0\0\0\x20ftypisom", "a", "video/mp4"),
        (b"\0\0\0\x20ftypM4A ", "a", "audio/mp4"),
        (b"\0\0\0\x20ftypheic", "a", None),
        (b"\x1aE\xdf\xa3", "a", "video/webm"),
        (b"ID3\x04", "a", "audio/mpeg"),
        (b"# Title", "a.MD", "text/markdown"),
        ("caf\u00e9".encode()[:-1], "a.txt", "text/plain"),
        (b"a\xffb,c", "a.csv", None),
        (b"a\0b", "a.txt", None),
        (b"MZ\x90", "setup.pdf", None),
        (b"<html>", "a.html", None),
        (b"<svg", "a.svg", None),
    ],
)
def test_type_comes_from_content(head: bytes, name: str, expected: str | None) -> None:
    found = sniff(head, name)
    assert (found.media_type if found else None) == expected


def test_office_files_are_told_apart() -> None:
    word = inspect_office(archive("[Content_Types].xml", "word/document.xml"))
    slides = inspect_office(archive("[Content_Types].xml", "ppt/presentation.xml"))
    assert word is not None and word.media_type.endswith("wordprocessingml.document")
    assert slides is not None and slides.media_type.endswith("presentationml.presentation")
    assert inspect_office(archive("word/document.xml")) is None
    assert inspect_office(archive("[Content_Types].xml", "xl/workbook.xml")) is None
    assert inspect_office(io.BytesIO(b"PK\x03\x04 not a zip")) is None


def test_archive_bombs_are_rejected(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("orgrag.ingestion.files.MAX_UNPACKED_BYTES", 1)
    assert inspect_office(archive("[Content_Types].xml", "word/document.xml")) is None


@pytest.mark.parametrize(
    ("raw", "clean"),
    [
        ("../../etc/passwd", "passwd"),
        ("C:\\x\\y.pdf", "y.pdf"),
        ("a\n\0b.pdf", "ab.pdf"),
        (None, "document"),
        ("..", "document"),
    ],
)
def test_filenames_are_reduced_to_a_name(raw: str | None, clean: str) -> None:
    assert clean_filename(raw) == clean


def test_size_limits_depend_on_the_family() -> None:
    assert size_limit("video", 50, 500) == 500 * 1024 * 1024
    assert size_limit("image", 50, 500) == 50 * 1024 * 1024
    assert FileType("a", "audio").family == "audio"
