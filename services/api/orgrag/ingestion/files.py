"""Upload checks: the type comes from the content, never from the name or the browser."""

import codecs
import zipfile
from dataclasses import dataclass
from pathlib import PurePath
from typing import IO, Literal

from orgrag.core.errors import AppError

HEAD_BYTES = 4096
MAX_UNPACKED_BYTES = 500 * 1024 * 1024
MAX_FILENAME = 255
MEGABYTE = 1024 * 1024
TEXT_SUFFIXES = {".md": "text/markdown", ".txt": "text/plain", ".csv": "text/csv"}
OFFICE_PARTS = {
    "word/": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "ppt/": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
}

STORED_SUFFIXES = {
    "application/pdf": ".pdf", "text/markdown": ".md", "text/plain": ".txt", "text/csv": ".csv",
    "image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp",
    OFFICE_PARTS["word/"]: ".docx", OFFICE_PARTS["ppt/"]: ".pptx",
}  # fmt: skip

type Family = Literal["document", "image", "audio", "video"]


@dataclass(frozen=True)
class FileType:
    """A supported media type and how it is processed."""

    media_type: str
    family: Family


def clean_filename(name: str | None) -> str:
    """Reduce a client-supplied name to a safe display name."""
    base = PurePath((name or "").replace("\\", "/")).name
    printable = "".join(character for character in base if character.isprintable()).strip(" .")
    return printable[-MAX_FILENAME:] or "document"


def stored_name(media_type: str) -> str:
    """Return the name of an upload on disk. The reader's own file name is only kept in the database."""
    return "original" + STORED_SUFFIXES.get(media_type, "")


def _iso_media(head: bytes) -> FileType | None:
    if head[4:8] != b"ftyp":
        return None
    brand = head[8:12]
    if brand.startswith(b"M4A"):
        return FileType("audio/mp4", "audio")
    if brand in {b"isom", b"iso2", b"iso5", b"iso6", b"mp41", b"mp42", b"avc1", b"M4V ", b"qt  ", b"dash"}:
        return FileType("video/mp4", "video")
    return None


def _riff(head: bytes) -> FileType | None:
    if head[:4] != b"RIFF":
        return None
    return {b"WAVE": FileType("audio/wav", "audio"), b"WEBP": FileType("image/webp", "image")}.get(head[8:12])


def _text(head: bytes, filename: str) -> FileType | None:
    media_type = TEXT_SUFFIXES.get(PurePath(filename).suffix.lower())
    if media_type is None or b"\0" in head:
        return None
    try:
        # The incremental decoder tolerates a character cut at the end of the sample.
        codecs.getincrementaldecoder("utf-8")().decode(head)
    except UnicodeDecodeError:
        return None
    return FileType(media_type, "document")


SIGNATURES: tuple[tuple[bytes, FileType], ...] = (
    (b"%PDF-", FileType("application/pdf", "document")),
    (b"\x89PNG\r\n\x1a\n", FileType("image/png", "image")),
    (b"\xff\xd8\xff", FileType("image/jpeg", "image")),
    (b"ID3", FileType("audio/mpeg", "audio")),
    (b"\xff\xfb", FileType("audio/mpeg", "audio")),
    (b"\xff\xf3", FileType("audio/mpeg", "audio")),
    (b"OggS", FileType("audio/ogg", "audio")),
    (b"fLaC", FileType("audio/flac", "audio")),
    (b"\x1aE\xdf\xa3", FileType("video/webm", "video")),
)


def sniff(head: bytes, filename: str) -> FileType | None:
    """Identify a file from its first bytes. Office files need `inspect_office` as a second step."""
    for signature, file_type in SIGNATURES:
        if head.startswith(signature):
            return file_type
    if head.startswith(b"PK\x03\x04"):
        return FileType("application/zip", "document")
    return _iso_media(head) or _riff(head) or _text(head, filename)


def inspect_office(archive: IO[bytes]) -> FileType | None:
    """Tell Word from PowerPoint and reject archives that unpack to an unreasonable size."""
    try:
        with zipfile.ZipFile(archive) as package:
            entries = package.infolist()
    except zipfile.BadZipFile:
        return None
    if sum(entry.file_size for entry in entries) > MAX_UNPACKED_BYTES:
        return None
    names = [entry.filename for entry in entries]
    if "[Content_Types].xml" not in names:
        return None
    for part, media_type in OFFICE_PARTS.items():
        if any(name.startswith(part) for name in names):
            return FileType(media_type, "document")
    return None


def detect_type(file: IO[bytes], filename: str) -> FileType | None:
    """Identify a file from its content, or return None when the type is not supported."""
    file.seek(0)
    found = sniff(file.read(HEAD_BYTES), filename)
    return inspect_office(file) if found is not None and found.media_type == "application/zip" else found


def size_limit(family: Family, document_mb: int, media_mb: int) -> int:
    """Return the size limit in bytes for a family of files."""
    return (media_mb if family in {"audio", "video"} else document_mb) * MEGABYTE


def unsupported() -> AppError:
    """Build the error for files that match no supported type."""
    return AppError(
        415,
        "unsupported_type",
        "This file type is not supported. Use PDF, Word, PowerPoint, Markdown, text, CSV, PNG, JPEG, WebP, "
        "MP3, WAV, M4A, OGG, FLAC, MP4 or WebM.",
    )
