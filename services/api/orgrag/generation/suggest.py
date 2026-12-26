"""Questions to start from, built from the headings of documents the reader can open."""

import re
from typing import Any

from orgrag.core.db import Connection

MAX_SUGGESTIONS = 3
RECENT_DOCUMENTS = 20
MAX_TOPIC_LENGTH = 48
MIN_TOPIC_WORDS = 2
# "Three priorities" does not read well after "say about".
COUNTED = re.compile(r"(\d|two|three|four|five|six|seven|eight|nine|ten)\b", re.IGNORECASE)
# "Where we are" says nothing without its document.
VAGUE = {"we", "us", "our", "you", "your", "it", "this", "that", "these", "here"}
SECTIONS = """
select d.id, d.title, d.scope::text, array_agg(c.section order by c.token_count desc, c.ordinal) as sections
from (
    select id, title, scope, created_at from app.accessible_documents where status = 'ready'
    order by created_at desc, id limit $1
) d join app.chunks c on c.document_id = d.id
where c.section is not null
group by d.id, d.title, d.scope, d.created_at
order by d.created_at desc, d.id
"""


def topic(title: str, section: str) -> str | None:
    """Return the innermost heading as words inside a sentence, or nothing when it only repeats the title."""
    heading = section.rsplit(" / ", maxsplit=1)[-1].strip()
    words = {word.lower() for word in re.findall(r"\w+", heading)}
    if len(words) < MIN_TOPIC_WORDS or len(heading) > MAX_TOPIC_LENGTH or heading.isupper():
        return None
    if COUNTED.match(heading) or words & VAGUE or words <= {word.lower() for word in re.findall(r"\w+", title)}:
        return None
    return heading.lower()


async def suggestions(connection: Connection) -> list[dict[str, Any]]:
    """Return a topic with its question for each of the newest documents that has a telling heading."""
    found: list[dict[str, Any]] = []
    for row in await connection.fetch(SECTIONS, RECENT_DOCUMENTS):
        topics = (topic(row["title"], section) for section in row["sections"])
        if about := next(filter(None, topics), None):
            title = f"\N{LEFT DOUBLE QUOTATION MARK}{row['title']}\N{RIGHT DOUBLE QUOTATION MARK}"
            found.append({
                "document_id": row["id"], "title": row["title"], "scope": row["scope"],
                "topic": about[0].upper() + about[1:],
                "question": f"What does {title} say about {about}?",
            })  # fmt: skip
        if len(found) == MAX_SUGGESTIONS:
            break
    return found
