"""One question for each document, written once the document can be searched and offered on the first screen."""

import asyncio
import re
from typing import Any

import structlog

from orgrag.core.db import Connection
from orgrag.generation.llm import LanguageModel
from orgrag.generation.prompt import opening_messages

log = structlog.get_logger()

MAX_SUGGESTIONS = 3
MIN_WORDS = 4
MAX_CHARACTERS = 110
MAX_TOKENS = 40
WAIT_SECONDS = 60
# A question that points at something unnamed cannot be understood on its own.
UNNAMED = re.compile(r"\b(he|she|him|her|his|hers|they|their|this|these|those)\b", re.IGNORECASE)
# Personal documents stay out: the first screen is visible to anyone who walks past.
NEWEST = """
select id as document_id, question from app.accessible_documents
where status = 'ready' and scope <> 'personal' and question is not null
order by created_at desc, id limit $1
"""


def usable(reply: str) -> str | None:
    """Return the reply when it is one short question, otherwise nothing."""
    question = reply.strip().strip('"').strip()
    single = "\n" not in question and question.count("?") == 1 and question.endswith("?")
    fits = len(question) <= MAX_CHARACTERS and len(question.split()) >= MIN_WORDS
    return question if single and fits and not UNNAMED.search(question) else None


async def write_question(model: LanguageModel, title: str, passage: str) -> str | None:
    """Ask the model for a question that the passage answers. A document is complete without one."""
    try:
        async with asyncio.timeout(WAIT_SECONDS):
            reply = [part async for part in model.stream(opening_messages(title, passage), MAX_TOKENS)]
    except Exception as error:  # noqa: BLE001 - the question is an extra, so no fault of the model may stop the worker
        log.warning("question_skipped", error=type(error).__name__)
        return None
    return usable("".join(reply))


async def suggestions(connection: Connection) -> list[dict[str, Any]]:
    """Return the questions of the newest shared documents the caller can open."""
    return [dict(row) for row in await connection.fetch(NEWEST, MAX_SUGGESTIONS)]
