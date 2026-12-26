"""Loads the demo company and its documents into the evaluation database."""

import hashlib
import io
import json
import re
import shutil
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Any, Literal
from uuid import NAMESPACE_OID, UUID, uuid5

import asyncpg

from orgrag.core.auth import Identity
from orgrag.core.config import Settings
from orgrag.core.db import Database
from orgrag.ingestion.files import detect_type, stored_name
from orgrag.retrieval.search import Passage
from orgrag.worker import Worker

EVALUATION_DATABASE = "orgrag_eval"
# The day on which the questions are asked. The documents of the demo company were written shortly before.
TODAY = date(2026, 12, 18)
SUFFIX = {"image": "png", "audio": "mp3", "video": "mp4"}

type Kind = Literal["direct", "paraphrased", "combined", "unanswerable", "restricted"]


@dataclass(frozen=True)
class Question:
    """One entry of the gold set."""

    id: str
    kind: Kind
    asker: str
    question: str
    evidence: tuple[tuple[str, str], ...]
    answer: str | None
    protected: str | None
    facts: tuple[str, ...] = ()

    @property
    def answerable(self) -> bool:
        """Whether the asker can open documents that hold the answer."""
        return bool(self.evidence)


def load_questions(path: Path) -> list[Question]:
    """Read the gold set."""
    return [
        Question(
            id=entry["id"], kind=entry["kind"], asker=entry["asker"], question=entry["question"],
            evidence=tuple((item["document"], item["contains"]) for item in entry["evidence"]),
            answer=entry["answer"], protected=entry.get("protected"),
            facts=tuple(entry["facts"]),
        )
        for entry in json.loads(path.read_text(encoding="utf-8"))
    ]  # fmt: skip


def plain(text: str) -> str:
    """Reduce text to lower-case words and numbers, so that layout differences do not matter."""
    return " ".join(re.findall(r"[a-z0-9]+(?:[.,][0-9]+)*", text.lower()))


NUMBER_WORDS = {
    "zero": "0", "one": "1", "two": "2", "three": "3", "four": "4", "five": "5", "six": "6", "seven": "7",
    "eight": "8", "nine": "9", "ten": "10", "eleven": "11", "twelve": "12", "thirteen": "13", "fourteen": "14",
    "fifteen": "15",
}  # fmt: skip


def states(answer: str, fact: str) -> bool:
    """Whether an answer contains one of the alternatives of a fact."""

    def normal(text: str) -> str:
        text = re.sub(r"(?<=\d),(?=\d{3})|(?<=\d)(?:st|nd|rd|th)\b", "", text)
        words = plain(text).split()
        return f" {' '.join(NUMBER_WORDS.get(word, word) for word in words)} "

    text = normal(answer)
    # The start of a word is enough, so that "leak" also accepts "leaking". Numbers must match completely.
    return any(
        f" {option}{' ' if option[-1].isdigit() else ''}" in text
        for option in (normal(alternative).strip() for alternative in fact.split("|"))
    )


def person_id(key: str) -> UUID:
    """Return the id of a person in the evaluation database."""
    return uuid5(NAMESPACE_OID, f"evaluation:person:{key}")


def identity(key: str) -> Identity:
    """Return the caller for a person."""
    return Identity(uuid5(NAMESPACE_OID, f"evaluation:account:{key}"))


def document_id(slug: str) -> UUID:
    """Return the id of a document in the evaluation database."""
    return uuid5(NAMESPACE_OID, f"evaluation:document:{slug}")


def supports(passage: Passage, evidence: tuple[str, str]) -> bool:
    """Whether a passage is from the right document and contains the text that answers."""
    slug, text = evidence
    return passage.document_id == document_id(slug) and f" {plain(text)} " in f" {plain(passage.content)} "


async def empty(admin: "asyncpg.Connection[asyncpg.Record]") -> None:
    """Clear the evaluation database. Refuses to touch any other."""
    name = await admin.fetchval("select current_database()")
    if name != EVALUATION_DATABASE:
        raise RuntimeError(f"refusing to empty the database {name}")
    await admin.execute("truncate app.people, app.documents, app.chunks, app.jobs, app.audit_log cascade")


async def require_corpus(database: Database, questions: Sequence[Question]) -> None:
    """Stop when the people who ask see no passages. Without this check an empty database scores zero everywhere."""
    for key in sorted({question.asker for question in questions}):
        async with database.session(identity(key)) as connection:
            if not await connection.fetchval("select exists (select from app.chunks)"):
                raise RuntimeError(f"{key} sees no passages. Run orgrag-evaluate first: it loads the corpus.")


async def load_corpus(
    admin: "asyncpg.Connection[asyncpg.Record]", corpus: Path, settings: Settings, worker: Worker
) -> int:
    """Insert people and documents, then let the real worker ingest every file. Returns the number of passages."""
    for person in json.loads((corpus / "people.json").read_text(encoding="utf-8")):
        await admin.execute(
            """insert into app.people (id, auth_user_id, email, full_name, title, department, manager_id, path)
               values ($1, $2, $3, $4, $5, $6, $7, '')""",
            person_id(person["key"]), identity(person["key"]).subject, f"{person['key']}@evaluation.example",
            person["name"], person["title"], person["department"],
            person_id(person["manager"]) if person["manager"] else None,
        )  # fmt: skip
    manifest: list[dict[str, Any]] = json.loads((corpus / "manifest.json").read_text(encoding="utf-8"))
    for entry in manifest:
        source = corpus / "files" / f"{entry['slug']}.{SUFFIX.get(entry['format'], entry['format'])}"
        content = source.read_bytes()
        file_type = detect_type(io.BytesIO(content), source.name)
        if file_type is None:
            raise RuntimeError(f"unsupported file {source.name}")
        folder = settings.files_dir / str(document_id(entry["slug"]))
        folder.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, folder / stored_name(file_type.media_type))
        await admin.execute(
            """insert into app.documents (id, owner_id, owner_path, title, filename, scope, media_type, size_bytes,
                                          sha256)
               values ($1, $2, '', $3, $4, $5::text::app.document_scope, $6, $7, $8)""",
            document_id(entry["slug"]), person_id(entry["owner"]), entry["title"], source.name, entry["scope"],
            file_type.media_type, len(content), hashlib.sha256(content).hexdigest(),
        )  # fmt: skip
    while await worker.run_once():
        pass
    failed = await admin.fetch("select title, error from app.documents where status <> 'ready'")
    if failed:
        raise RuntimeError(f"ingestion failed: {[tuple(row) for row in failed]}")
    count: int = await admin.fetchval("select count(*) from app.chunks")
    return count
