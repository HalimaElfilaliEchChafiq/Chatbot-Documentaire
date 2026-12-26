"""Conversations and streamed answers."""

import json
from collections.abc import AsyncIterator, Sequence
from contextlib import aclosing
from typing import Any
from uuid import UUID, uuid4

import anyio
import asyncpg
import structlog
from fastapi import APIRouter
from fastapi.responses import StreamingResponse

from orgrag.api.deps import IdentityDep, Services, ServicesDep
from orgrag.api.schemas import ChatMessage, Conversation, Question, Suggestion
from orgrag.core.auth import Identity
from orgrag.core.db import Connection
from orgrag.core.errors import no_account, not_found
from orgrag.generation.answer import Answer
from orgrag.generation.prompt import HISTORY_TURNS, Message
from orgrag.generation.suggest import suggestions

router = APIRouter(prefix="/v1", tags=["chat"])
log = structlog.get_logger()

TITLE_LENGTH = 80
SAVE_SECONDS = 10
WITHDRAWN = "This answer used a document you can no longer open."
INSERT_MESSAGE = """
insert into app.messages (conversation_id, role, content, outcome, citations, document_ids, timings)
values ($1, $2, $3, $4, $5, $6, $7)
"""


def sse(event: str, data: dict[str, Any]) -> str:
    """Format a server-sent event."""
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"


async def _withdrawn(connection: Connection, rows: Sequence[asyncpg.Record]) -> set[int]:
    """Return the ids of answers written from a document the caller can no longer open."""
    used = {document for row in rows for document in row["document_ids"]}
    found = await connection.fetch("select id from app.documents where id = any($1::uuid[])", list(used))
    lost = used - {row["id"] for row in found}
    return {row["id"] for row in rows if lost.intersection(row["document_ids"])}


async def _open_conversation(services: Services, identity: Identity, body: Question) -> tuple[UUID, list[Message]]:
    """Create or load the conversation and store the question."""
    async with services.database.session(identity) as connection:
        if await connection.fetchval("select app.signed_in_person()") is None:
            raise no_account()
        if body.conversation_id is None:
            conversation_id = uuid4()
            await connection.execute(
                "insert into app.conversations (id, owner_id, title) values ($1, app.current_person(), $2)",
                conversation_id, body.question[:TITLE_LENGTH],
            )  # fmt: skip
        else:
            conversation_id = body.conversation_id
            touched = await connection.fetchval(
                "update app.conversations set updated_at = now() where id = $1 returning id", conversation_id
            )
            if touched is None:
                raise not_found("Conversation")
        history = await connection.fetch(
            """select id, role, content, document_ids from app.messages where conversation_id = $1
               and outcome is distinct from 'failed' order by id desc limit $2""",
            conversation_id, HISTORY_TURNS,
        )  # fmt: skip
        await connection.execute(INSERT_MESSAGE, conversation_id, "user", body.question, None, [], [], {})
        withdrawn = await _withdrawn(connection, history)
    return conversation_id, [
        {"role": row["role"], "content": row["content"]} for row in reversed(history) if row["id"] not in withdrawn
    ]


async def _save(
    services: Services,
    identity: Identity,
    conversation_id: UUID,
    *,
    text: str,
    outcome: str,
    documents: Sequence[UUID],
    answer: Answer | None,
) -> None:
    """Store the reply and record it. While viewing as another person only the audit entry is written."""
    async with services.database.session(identity) as connection:
        if identity.view_as is None:
            await connection.execute(
                INSERT_MESSAGE, conversation_id, "assistant", text, outcome,
                answer.citations if answer else [], list(documents), answer.timings if answer else {},
            )  # fmt: skip
        await connection.execute(
            "select app.record_audit('chat.answered', 'conversation', $1, $2)",
            str(conversation_id), {
                "outcome": outcome,
                "documents": sorted(map(str, documents)),
                "cited": len({citation["document_id"] for citation in answer.citations}) if answer else 0,
            },
        )  # fmt: skip


async def _reply(
    services: Services, identity: Identity, conversation_id: UUID, question: str, history: Sequence[Message]
) -> AsyncIterator[str]:
    yield sse("start", {"conversation_id": str(conversation_id)})
    shown = ""
    documents: Sequence[UUID] = ()
    saved = False

    async def save(text: str, outcome: str, answer: Answer | None = None) -> None:
        nonlocal saved
        saved = True
        await _save(services, identity, conversation_id, text=text, outcome=outcome, documents=documents, answer=answer)

    try:
        async with aclosing(services.answerer.stream(identity, question, history)) as events:
            async for event in events:
                if event.kind == "stage":
                    documents = event.documents or documents
                    yield sse("stage", {"text": event.text})
                elif event.kind == "token":
                    shown += event.text
                    yield sse("token", {"text": event.text})
                elif event.kind == "replace":
                    shown = event.text
                    yield sse("replace", {"text": event.text})
                elif event.answer is not None:
                    answer = event.answer
                    await save(answer.text, answer.outcome, answer)
                    yield sse(
                        "done",
                        {"outcome": answer.outcome, "citations": answer.citations, "timings": answer.timings},
                    )
    except Exception:
        log.exception("answer_failed", conversation_id=str(conversation_id))
        await save(shown or "No answer was produced.", "failed")
        yield sse("error", {"message": "The answer could not be completed. Try again in a moment."})
    finally:
        # The reader left or pressed stop: keep what was already shown. The request is being cancelled at this
        # point, so the save has to be shielded from that cancellation.
        if not saved and shown:
            with anyio.move_on_after(SAVE_SECONDS, shield=True):
                await save(shown, "stopped")


@router.post("/chat")
async def ask(body: Question, identity: IdentityDep, services: ServicesDep) -> StreamingResponse:
    """Answer a question from the documents the caller may open, as a stream of events.

    While viewing as another person nothing is stored: each question stands alone.
    """
    services.chat_limit.check(str(identity.subject))
    if identity.view_as is None:
        conversation_id, history = await _open_conversation(services, identity, body)
    else:
        conversation_id, history = uuid4(), []
    return StreamingResponse(
        _reply(services, identity, conversation_id, body.question, history),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )


@router.get("/chat/suggestions")
async def suggest_questions(identity: IdentityDep, services: ServicesDep) -> list[Suggestion]:
    """Return a few questions about the newest documents the caller can open."""
    async with services.database.session(identity) as connection:
        found = await suggestions(connection)
    return [Suggestion(document_id=document, question=question) for document, question in found]


@router.get("/conversations")
async def list_conversations(identity: IdentityDep, services: ServicesDep) -> list[Conversation]:
    """List the caller's conversations, latest first."""
    async with services.database.session(identity) as connection:
        rows = await connection.fetch(
            "select id, title, updated_at from app.conversations order by updated_at desc limit 200"
        )
    return [Conversation(**dict(row)) for row in rows]


@router.get("/conversations/{conversation_id}")
async def read_conversation(conversation_id: UUID, identity: IdentityDep, services: ServicesDep) -> list[ChatMessage]:
    """Return the messages of a conversation. Quotes from documents the caller has lost access to are removed."""
    async with services.database.session(identity) as connection:
        if not await connection.fetchval("select 1 from app.conversations where id = $1", conversation_id):
            raise not_found("Conversation")
        rows = await connection.fetch(
            """select id, role, content, outcome, citations, document_ids, timings, created_at
               from app.messages where conversation_id = $1 order by id""",
            conversation_id,
        )
        withdrawn = await _withdrawn(connection, rows)
    messages = []
    for row in rows:
        values = {name: value for name, value in row.items() if name != "document_ids"}
        if row["id"] in withdrawn:
            values |= {"content": WITHDRAWN, "citations": []}
        messages.append(ChatMessage(**values))
    return messages


@router.delete("/conversations/{conversation_id}", status_code=204)
async def delete_conversation(conversation_id: UUID, identity: IdentityDep, services: ServicesDep) -> None:
    """Delete a conversation and its messages."""
    async with services.database.session(identity) as connection:
        deleted = await connection.fetchval("delete from app.conversations where id = $1 returning id", conversation_id)
    if deleted is None:
        raise not_found("Conversation")
