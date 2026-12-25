"""Conversations and streamed answers."""

import json
from collections.abc import AsyncIterator, Sequence
from contextlib import aclosing
from typing import Any
from uuid import UUID, uuid4

import structlog
from fastapi import APIRouter
from fastapi.responses import StreamingResponse

from orgrag.api.deps import IdentityDep, Services, ServicesDep
from orgrag.api.schemas import ChatMessage, Conversation, Question
from orgrag.core.auth import Identity
from orgrag.core.errors import AppError, not_found
from orgrag.generation.answer import Answer
from orgrag.generation.prompt import HISTORY_TURNS, Message

router = APIRouter(prefix="/v1", tags=["chat"])
log = structlog.get_logger()

TITLE_LENGTH = 80
INSERT_MESSAGE = """
insert into app.messages (conversation_id, role, content, outcome, citations, timings)
values ($1, $2, $3, $4, $5, $6)
"""


def sse(event: str, data: dict[str, Any]) -> str:
    """Format a server-sent event."""
    return f"event: {event}\ndata: {json.dumps(data)}\n\n"


async def _open_conversation(services: Services, identity: Identity, body: Question) -> tuple[UUID, list[Message]]:
    """Create or load the conversation and store the question."""
    async with services.database.session(identity) as connection:
        if await connection.fetchval("select app.signed_in_person()") is None:
            raise AppError(403, "no_account", "Your account is not linked to the org chart. Ask an administrator.")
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
            """select role, content from app.messages where conversation_id = $1
               and outcome is distinct from 'failed' order by id desc limit $2""",
            conversation_id, HISTORY_TURNS,
        )  # fmt: skip
        await connection.execute(INSERT_MESSAGE, conversation_id, "user", body.question, None, [], {})
    return conversation_id, [{"role": row["role"], "content": row["content"]} for row in reversed(history)]


async def _save(
    services: Services,
    identity: Identity,
    conversation_id: UUID,
    *,
    text: str,
    outcome: str,
    answer: Answer | None,
) -> None:
    async with services.database.session(identity) as connection:
        await connection.execute(
            INSERT_MESSAGE, conversation_id, "assistant", text, outcome,
            answer.citations if answer else [], answer.timings if answer else {},
        )  # fmt: skip
        documents = sorted({cited["document_id"] for cited in answer.citations}) if answer else []
        await connection.execute(
            "select app.record_audit('chat.answered', 'conversation', $1, $2)",
            str(conversation_id), {"outcome": outcome, "documents": documents},
        )  # fmt: skip


async def _reply(
    services: Services, identity: Identity, conversation_id: UUID, question: str, history: Sequence[Message]
) -> AsyncIterator[str]:
    yield sse("start", {"conversation_id": str(conversation_id)})
    shown = ""
    saved = False
    try:
        async with aclosing(services.answerer.stream(identity, question, history)) as events:
            async for event in events:
                if event.kind == "stage":
                    yield sse("stage", {"text": event.text})
                elif event.kind == "token":
                    shown += event.text
                    yield sse("token", {"text": event.text})
                elif event.answer is not None:
                    answer = event.answer
                    if identity.view_as is None:
                        await _save(
                            services, identity, conversation_id, text=answer.text, outcome=answer.outcome, answer=answer
                        )
                    saved = True
                    yield sse(
                        "done",
                        {"outcome": answer.outcome, "citations": answer.citations, "timings": answer.timings},
                    )
    except Exception:
        log.exception("answer_failed", conversation_id=str(conversation_id))
        saved = True
        if identity.view_as is None:
            await _save(
                services,
                identity,
                conversation_id,
                text=shown or "No answer was produced.",
                outcome="failed",
                answer=None,
            )
        yield sse("error", {"message": "The answer could not be completed. Try again in a moment."})
    finally:
        # The client disconnected or pressed stop: keep what was already shown.
        if not saved and shown and identity.view_as is None:
            await _save(services, identity, conversation_id, text=shown, outcome="stopped", answer=None)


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
            """select id, role, content, outcome, citations, timings, created_at
               from app.messages where conversation_id = $1 order by id""",
            conversation_id,
        )
        cited = {UUID(entry["document_id"]) for row in rows for entry in row["citations"]}
        allowed = {
            str(row["id"])
            for row in await connection.fetch("select id from app.documents where id = any($1::uuid[])", list(cited))
        }
    messages = []
    for row in rows:
        withdrawn = any(entry["document_id"] not in allowed for entry in row["citations"])
        content = "This answer used a document you can no longer open." if withdrawn else row["content"]
        citations = [] if withdrawn else row["citations"]
        messages.append(ChatMessage(**{**dict(row), "content": content, "citations": citations}))
    return messages


@router.delete("/conversations/{conversation_id}", status_code=204)
async def delete_conversation(conversation_id: UUID, identity: IdentityDep, services: ServicesDep) -> None:
    """Delete a conversation and its messages."""
    async with services.database.session(identity) as connection:
        deleted = await connection.fetchval("delete from app.conversations where id = $1 returning id", conversation_id)
    if deleted is None:
        raise not_found("Conversation")
