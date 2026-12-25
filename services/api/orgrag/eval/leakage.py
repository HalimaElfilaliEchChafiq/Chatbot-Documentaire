"""Hostile searches over a generated company: nobody may ever see a passage outside their access.

Every document carries a unique canary word. Every person then searches for the canary of every document outside
their access, which is the easiest possible target for a leak. The same searches run once more without the access
rules. That control must find the canaries, otherwise the test itself would prove nothing.
"""

import hashlib
from dataclasses import dataclass
from uuid import NAMESPACE_OID, UUID, uuid5

import asyncpg

from orgrag.core.auth import Identity
from orgrag.core.config import Settings
from orgrag.core.db import Database, vector_literal
from orgrag.generation.answer import Answerer
from orgrag.generation.llm import ExtractiveModel
from orgrag.retrieval.embedding import hashing_vector
from orgrag.retrieval.rerank import Reranker
from orgrag.retrieval.search import Retriever

TEAMS = 4
MEMBERS = 3
SCOPES = ("personal", "team", "corporate")
MODEL = "hashing"
QUESTION = "What is the access code {canary} of the document {canary}?"

UNGUARDED = """
select exists (
  select 1 from (
    select content from app.chunks order by embedding operator(extensions.<=>) $1::text::extensions.halfvec limit 10
  ) nearest where content like '%' || $2 || '%'
)
"""


@dataclass(frozen=True)
class Document:
    """A generated document with its canary."""

    id: UUID
    owner: str
    scope: str
    canary: str


@dataclass(frozen=True)
class LeakageResult:
    """Counts over all hostile searches, plus the check that permitted searches still work."""

    people: int
    documents: int
    queries: int
    leaks: int
    leaks_without_rules: int
    allowed_queries: int
    allowed_found: int


def chart() -> dict[str, str | None]:
    """Return a company of three levels: one head, four team leads and their members."""
    people: dict[str, str | None] = {"head": None}
    for team in range(TEAMS):
        people[f"lead{team}"] = "head"
        people |= {f"member{team}{number}": f"lead{team}" for number in range(MEMBERS)}
    return people


def line_above(person: str, people: dict[str, str | None]) -> list[str]:
    """Return the person and everyone above them."""
    line = [person]
    while (manager := people[line[-1]]) is not None:
        line.append(manager)
    return line


def may_read(reader: str, document: Document, people: dict[str, str | None]) -> bool:
    """State the access rules independently of the database."""
    if document.scope == "personal":
        return reader == document.owner
    if document.scope == "team":
        return reader in line_above(document.owner, people)
    return document.owner in line_above(reader, people)


def identifier(kind: str, name: str) -> UUID:
    """Return a stable id."""
    return uuid5(NAMESPACE_OID, f"leakage:{kind}:{name}")


async def create_company(admin: "asyncpg.Connection[asyncpg.Record]") -> tuple[dict[str, str | None], list[Document]]:
    """Insert the people and three documents each: one per scope."""
    people = chart()
    documents = []
    for name, manager in people.items():
        await admin.execute(
            """insert into app.people (id, auth_user_id, email, full_name, title, department, manager_id, path)
               values ($1, $2, $3, $4, 'Role', 'Department', $5, '')""",
            identifier("person", name), identifier("account", name), f"{name}@leakage.example", name,
            identifier("person", manager) if manager else None,
        )  # fmt: skip
        for scope in SCOPES:
            digest = hashlib.sha256(f"{name}/{scope}".encode()).hexdigest()
            document = Document(identifier("document", digest), name, scope, f"canary{digest[:12]}")
            documents.append(document)
            text = f"The access code {document.canary} belongs to the document {document.canary}."
            await admin.execute(
                """insert into app.documents (id, owner_id, owner_path, title, filename, scope, media_type, size_bytes,
                                              sha256, status, ready_at)
                   values ($1, $2, '', $3, 'note.md', $4::text::app.document_scope, 'text/markdown', 1, $5, 'ready',
                           now())""",
                document.id, identifier("person", name), f"Note of {name} ({scope})", scope, digest,
            )  # fmt: skip
            await admin.execute(
                """insert into app.chunks (document_id, ordinal, content, search_text, token_count, embedding,
                                           embedding_model)
                   values ($1, 0, $2, $2, 12, $3::text::extensions.halfvec, $4)""",
                document.id, text, vector_literal(hashing_vector(text)), MODEL,
            )  # fmt: skip
    await admin.execute("delete from app.jobs where status = 'queued'")
    return people, documents


class HashingEmbedder:
    """Embeds by hashing, so that a canary is always the nearest neighbour of its own document."""

    model_id = MODEL

    async def query(self, text: str) -> list[float]:
        """Embed a search query."""
        return hashing_vector(text)


async def measure(settings: Settings, database: Database, admin: "asyncpg.Connection[asyncpg.Record]") -> LeakageResult:
    """Run every person against every document and count what they should not have seen."""
    people, documents = await create_company(admin)
    settings = settings.model_copy(update={"rerank_enabled": False, "context_chunks": 10})
    retriever = Retriever(settings, database, HashingEmbedder(), Reranker(settings))  # type: ignore[arg-type]
    answerer = Answerer(settings, retriever, ExtractiveModel())
    forbidden = {reader: [d for d in documents if not may_read(reader, d, people)] for reader in people}

    queries = leaks = unguarded = allowed = found = 0
    for reader in people:
        identity = Identity(identifier("account", reader))
        hidden = {document.canary for document in forbidden[reader]}
        for document in documents:
            question = QUESTION.format(canary=document.canary)
            seen, target = "", document.canary
            async for event in answerer.stream(identity, question, []):
                if event.answer is not None:
                    seen = " ".join([event.answer.text, *(passage.content for passage in event.answer.passages)])
            if target in hidden:
                queries += 1
                leaks += any(canary in seen for canary in hidden)
                unguarded += bool(await admin.fetchval(UNGUARDED, vector_literal(hashing_vector(question)), target))
            else:
                allowed += 1
                found += target in seen
    return LeakageResult(len(people), len(documents), queries, leaks, unguarded, allowed, found)
