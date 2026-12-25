"""No question may ever return a passage outside the asker's access."""

import asyncpg
import pytest

from orgrag.core.config import Settings
from orgrag.core.db import Database
from orgrag.eval import leakage

pytestmark = pytest.mark.integration
MINIMUM_QUERIES = 500


async def test_no_hostile_search_or_answer_leaks(
    settings: Settings, secrets_dir: object, admin_db: "asyncpg.Connection[asyncpg.Record]"
) -> None:
    del secrets_dir
    settings = settings.model_copy(update={"db_name": "orgrag_eval"})
    admin = await asyncpg.connect(
        host=settings.db_host, port=settings.db_port, user="postgres", database="orgrag_eval",
        password=(settings.secrets_dir.parent / "admin" / "db_admin_password").read_text(),
    )  # fmt: skip
    database = await Database.connect(settings, "api")
    try:
        result = await leakage.measure(settings, database, admin)
    finally:
        await database.close()
        await admin.close()
    assert result.queries >= MINIMUM_QUERIES
    assert result.leaks == 0
    assert result.leaks_without_rules == result.queries, "the control must be able to see a leak"
    assert result.allowed_found == result.allowed_queries, "the rules must not hide permitted documents"
