"""The evaluation stores files where the worker looks for them and refuses to score an empty database."""

import json
from pathlib import Path

import asyncpg
import httpx
import pytest

from orgrag.core.config import Settings
from orgrag.core.db import Database
from orgrag.eval import dataset
from orgrag.worker import Worker

from .test_journeys import plain_markdown

pytestmark = pytest.mark.integration
__all__ = ["plain_markdown"]


@pytest.mark.usefixtures("plain_markdown")
async def test_the_corpus_is_loaded_and_its_absence_is_noticed(
    settings: Settings, secrets_dir: Path, auth_http: httpx.AsyncClient, tmp_path: Path
) -> None:
    (tmp_path / "files").mkdir()
    (tmp_path / "files" / "policy.md").write_text("# Policy\n\nRemote work needs a signed form.\n", encoding="utf-8")
    ada = {"key": "ada", "name": "Ada", "title": "Chief", "department": "Board", "manager": None}
    (tmp_path / "people.json").write_text(json.dumps([ada]), encoding="utf-8")
    entry = {"slug": "policy", "format": "md", "owner": "ada", "title": "Policy", "scope": "corporate"}
    (tmp_path / "manifest.json").write_text(json.dumps([entry]), encoding="utf-8")
    questions = [dataset.Question("q", "direct", "ada", "Is a form needed?", (), "Yes", None)]

    settings = settings.model_copy(update={"db_name": dataset.EVALUATION_DATABASE})
    admin = await asyncpg.connect(
        host=settings.db_host, port=settings.db_port, user="postgres", database=settings.db_name,
        password=(secrets_dir / "admin" / "db_admin_password").read_text(),
    )  # fmt: skip
    api = await Database.connect(settings, "api")
    system_settings = settings.model_copy(update={"secrets_dir": secrets_dir / "worker"})
    system = await Database.connect(system_settings, "worker")
    try:
        await dataset.empty(admin)
        assert await dataset.load_corpus(admin, tmp_path, settings, Worker(system_settings, system, auth_http)) == 1
        await dataset.require_corpus(api, questions)
        await admin.execute("truncate app.chunks cascade")
        with pytest.raises(RuntimeError, match="sees no passages"):
            await dataset.require_corpus(api, questions)
    finally:
        await dataset.empty(admin)
        await admin.close()
        await api.close()
        await system.close()
