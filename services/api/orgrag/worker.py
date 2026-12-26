"""Background worker: ingests documents, sends invitations and removes files of deleted documents."""

import asyncio
import signal
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress
from pathlib import Path
from typing import Any
from uuid import UUID

import httpx
import structlog

from orgrag.core.config import Settings, get_settings
from orgrag.core.db import Database, vector_literal
from orgrag.core.logging import configure_logging
from orgrag.generation.llm import create_model
from orgrag.generation.suggest import write_question
from orgrag.ingestion.chunking import SPEECH_MAX_TOKENS, SPEECH_OVERLAP_TOKENS, Chunk, chunk_blocks
from orgrag.ingestion.files import stored_name
from orgrag.ingestion.parsers import UnreadableFileError, parse, release_models, resolve_device
from orgrag.retrieval.embedding import Embedder

log = structlog.get_logger()

POLL_SECONDS = 1.0
MAX_ATTEMPTS = 3
# Mail servers can be away for hours, so invitations are tried for about half a day.
MAX_INVITE_ATTEMPTS = 8
MAX_DELAY_SECONDS = 4 * 3600
KEEP_ALIVE_SECONDS = 30
# A running job renews its lock every half minute. An older lock belongs to a worker that has stopped.
STALE_MINUTES = 5
IDLE_RELEASE_SECONDS = 60
PARSE_SHARE = 70
ALREADY_REGISTERED = 422
EMBED_BATCH = 16
HEARTBEAT = Path("/tmp/worker-alive")  # noqa: S108 - a private file inside the container

CLAIM = f"""
update app.jobs set status = 'running', locked_at = now(), attempts = attempts + 1
where id = (
  select id from app.jobs
  where (status = 'queued' and run_after <= now())
     or (status = 'running' and locked_at < now() - interval '{STALE_MINUTES} minutes')
  order by kind = 'suggest', run_after, id for update skip locked limit 1
)
returning id, kind::text, payload, attempts
"""  # noqa: S608 - the only interpolated value is a constant
# A job that stops the worker itself, for example by using all memory, never reports its own failure.
ABANDONED = f"""
select id, kind::text, payload, attempts from app.jobs
where status = 'running' and locked_at < now() - interval '{STALE_MINUTES} minutes'
  and attempts >= case when kind = 'invite' then {MAX_INVITE_ATTEMPTS} else {MAX_ATTEMPTS} end
for update skip locked
"""  # noqa: S608 - the only interpolated values are constants
OUTDATED = """
insert into app.jobs (kind, payload)
select 'reindex', jsonb_build_object('document_id', c.document_id)
from (select distinct document_id from app.chunks where embedding_model <> $1) c
where not exists (
  select 1 from app.jobs j
  where j.kind = 'reindex' and j.status in ('queued', 'running') and j.payload ->> 'document_id' = c.document_id::text
)
"""
RICHEST_PASSAGE = """
select d.title, c.content from app.documents d join app.chunks c on c.document_id = d.id
where d.id = $1 and d.scope <> 'personal' and d.question is null
order by c.token_count desc, c.ordinal limit 1
"""
INSERT_CHUNK = """
insert into app.chunks (document_id, ordinal, content, search_text, section, page_start, page_end, t_start, t_end,
                        cues, boxes, token_count, embedding, embedding_model)
values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13::text::extensions.halfvec, $14)
"""


def max_attempts(kind: str) -> int:
    """Return how often a kind of job is tried."""
    return MAX_INVITE_ATTEMPTS if kind == "invite" else MAX_ATTEMPTS


def retry_delay(attempts: int) -> int:
    """Return the seconds to wait after a failed attempt: 10, 40, 160 and so on."""
    return min(10 * 4 ** (attempts - 1), MAX_DELAY_SECONDS)


def index_text(title: str, section: str | None, content: str) -> str:
    """Return the text of a passage as it is searched: with its title and section."""
    return "\n".join(part for part in (title, section, content) if part)


def beat() -> None:
    """Tell the container health check that the loop is alive."""
    if HEARTBEAT.parent.is_dir():
        HEARTBEAT.touch()


class PermanentError(Exception):
    """A failure that a retry cannot fix, with a message for the document's owner."""


class Worker:
    """Claims jobs from the database, one at a time."""

    def __init__(self, settings: Settings, database: Database, http: httpx.AsyncClient) -> None:
        self._settings = settings
        self._database = database
        self._http = http
        self._embedder = Embedder(settings, http)
        self._model = create_model(settings, http)
        self._last_ingest = 0.0

    async def run_once(self) -> bool:
        """Process one job. Returns whether there was one."""
        async with self._database.system() as connection:
            abandoned = await connection.fetch(ABANDONED)
        for lost in abandoned:
            await self._fail(lost, "WorkerStopped", final=True)
        async with self._database.system() as connection:
            job = await connection.fetchrow(CLAIM)
        if job is None:
            return False
        handler = {
            "ingest": self._ingest, "reindex": self._reindex, "invite": self._invite, "purge_file": self._purge,
            "suggest": self._suggest,
        }[job["kind"]]  # fmt: skip
        try:
            async with self._keep_alive(job["id"]):
                await handler(job["payload"])
        except asyncio.CancelledError:
            # The worker is being stopped. Another one may take over at once, and the attempt does not count.
            async with self._database.system() as connection:
                await connection.execute(
                    "update app.jobs set status = 'queued', attempts = attempts - 1 where id = $1", job["id"]
                )
            raise
        except PermanentError as error:
            await self._fail(job, str(error), final=True)
        except Exception as error:
            log.exception("job_failed", job_id=job["id"], kind=job["kind"])
            await self._fail(job, type(error).__name__, final=job["attempts"] >= max_attempts(job["kind"]))
        else:
            async with self._database.system() as connection:
                await connection.execute(
                    "update app.jobs set status = 'done', finished_at = now(), error = null where id = $1",
                    job["id"],
                )
        return True

    @asynccontextmanager
    async def _keep_alive(self, job_id: int) -> AsyncIterator[None]:
        """Renew the lock of a job and the health signal while it runs."""

        async def renew() -> None:
            while True:
                await asyncio.sleep(KEEP_ALIVE_SECONDS)
                await asyncio.to_thread(beat)
                async with self._database.system() as connection:
                    await connection.execute("update app.jobs set locked_at = now() where id = $1", job_id)

        task = asyncio.create_task(renew())
        try:
            yield
        finally:
            task.cancel()
            with suppress(asyncio.CancelledError):
                await task

    async def _fail(self, job: Any, message: str, *, final: bool) -> None:
        async with self._database.system() as connection:
            await connection.execute(
                """update app.jobs set status = $2::text::app.job_status, error = $3,
                   run_after = now() + $4 * interval '1 second' where id = $1""",
                job["id"], "failed" if final else "queued", message, retry_delay(job["attempts"]),
            )  # fmt: skip
        if final and job["kind"] == "ingest":
            shown = message if " " in message else "Processing failed. Try again, or upload the file in another format."
            await self._progress(UUID(job["payload"]["document_id"]), "Failed", 0, status="failed", error=shown)

    async def _progress(
        self,
        document_id: UUID,
        stage: str,
        percent: int,
        *,
        status: str = "processing",
        error: str | None = None,
    ) -> None:
        async with self._database.system() as connection:
            await connection.execute(
                """update app.documents set status = $2::text::app.document_status, stage = $3, progress = $4,
                   error = $5, ready_at = case when $2 = 'ready' then now() end where id = $1""",
                document_id, status, stage, percent, error,
            )  # fmt: skip

    async def _ingest(self, payload: dict[str, str]) -> None:
        document_id = UUID(payload["document_id"])
        async with self._database.system() as connection:
            document = await connection.fetchrow(
                "select title, media_type from app.documents where id = $1", document_id
            )
        if document is None:
            return
        started = time.perf_counter()
        spoken = document["media_type"].startswith(("audio/", "video/"))
        stage = "Transcribing speech" if spoken else "Reading layout and text"
        await self._progress(document_id, stage, 5)

        loop = asyncio.get_running_loop()
        pending: set[asyncio.Task[None]] = set()

        def report(fraction: float) -> None:
            def schedule() -> None:
                task = loop.create_task(self._progress(document_id, stage, 5 + int(fraction * (PARSE_SHARE - 5))))
                pending.add(task)
                task.add_done_callback(pending.discard)

            loop.call_soon_threadsafe(schedule)

        path = self._settings.files_dir / str(document_id) / stored_name(document["media_type"])
        try:
            parsed = await asyncio.to_thread(
                parse, path, document["media_type"], resolve_device(self._settings.device),
                self._settings.whisper_model, report,
            )  # fmt: skip
        except UnreadableFileError as error:
            raise PermanentError(str(error)) from error
        except FileNotFoundError as error:
            raise PermanentError("The uploaded file is missing. Upload it again.") from error
        finally:
            self._last_ingest = time.monotonic()
        if pending:
            await asyncio.wait(pending)

        if parsed.duration_s is None:
            chunks = chunk_blocks(parsed.blocks)
        else:
            chunks = chunk_blocks(parsed.blocks, SPEECH_MAX_TOKENS, SPEECH_OVERLAP_TOKENS)
        await self._store(document_id, document["title"], chunks)
        async with self._database.system() as connection:
            await connection.execute(
                "update app.documents set page_count = $2, duration_s = $3 where id = $1",
                document_id, parsed.page_count, parsed.duration_s,
            )  # fmt: skip
        await self._progress(document_id, "Ready", 100, status="ready")
        log.info(
            "document_ready", document_id=str(document_id), chunks=len(chunks), pages=parsed.page_count,
            media_s=parsed.duration_s, seconds=round(time.perf_counter() - started, 2),
        )  # fmt: skip

    async def _suggest(self, payload: dict[str, str]) -> None:
        """Write the question that the first screen offers for a shared document."""
        document_id = UUID(payload["document_id"])
        async with self._database.system() as connection:
            document = await connection.fetchrow(RICHEST_PASSAGE, document_id)
        if document is None:
            return
        question = await write_question(self._model, document["title"], document["content"])
        async with self._database.system() as connection:
            await connection.execute(
                "update app.documents set question = $2 where id = $1 and scope <> 'personal'", document_id, question
            )

    async def _store(self, document_id: UUID, title: str, chunks: list[Chunk]) -> None:
        rows = []
        for start in range(0, len(chunks), EMBED_BATCH):
            batch = chunks[start : start + EMBED_BATCH]
            texts = [index_text(title, chunk.section, chunk.content) for chunk in batch]
            for chunk, text, vector in zip(batch, texts, await self._embedder.passages(texts), strict=True):
                rows.append((
                    document_id, chunk.ordinal, chunk.content, text, chunk.section, chunk.page_start, chunk.page_end,
                    chunk.t_start, chunk.t_end, chunk.cues, [box.as_dict() for box in chunk.boxes], chunk.token_count,
                    vector_literal(vector), self._embedder.model_id,
                ))  # fmt: skip
            done = min(start + EMBED_BATCH, len(chunks)) / len(chunks)
            await self._progress(document_id, "Indexing passages", PARSE_SHARE + int(done * (99 - PARSE_SHARE)))
        async with self._database.system() as connection:
            await connection.execute("delete from app.chunks where document_id = $1", document_id)
            await connection.executemany(INSERT_CHUNK, rows)

    async def _reindex(self, payload: dict[str, str]) -> None:
        """Index the stored passages again, after a new title or a change of the embedding model."""
        document_id = UUID(payload["document_id"])
        async with self._database.system() as connection:
            title = await connection.fetchval("select title from app.documents where id = $1", document_id)
            rows = await connection.fetch(
                "select id, section, content from app.chunks where document_id = $1 order by ordinal", document_id
            )
        if not rows:
            return
        texts = [index_text(title, row["section"], row["content"]) for row in rows]
        vectors = await self._embedder.passages(texts)
        async with self._database.system() as connection:
            await connection.executemany(
                """update app.chunks set search_text = $2, embedding = $3::text::extensions.halfvec,
                   embedding_model = $4 where id = $1""",
                [
                    (row["id"], text, vector_literal(vector), self._embedder.model_id)
                    for row, text, vector in zip(rows, texts, vectors, strict=True)
                ],
            )

    async def queue_outdated(self) -> None:
        """Queue documents whose vectors come from another embedding model. Search would not find them."""
        async with self._database.system() as connection:
            await connection.execute(OUTDATED, self._embedder.model_id)

    async def _invite(self, payload: dict[str, Any]) -> None:
        """Ask Supabase Auth to invite a person. The address comes from the approved record only."""
        person_id = UUID(payload["person_id"])
        async with self._database.system() as connection:
            person = await connection.fetchrow(
                "select email, full_name, auth_user_id from app.people where id = $1 and is_active", person_id
            )
        if person is None or (person["auth_user_id"] is not None and not payload.get("again")):
            return
        response = await self._http.post(
            f"{self._settings.auth_url}/invite",
            json={"email": person["email"], "data": {"full_name": person["full_name"]}},
            params={"redirect_to": f"{self._settings.site_url}/accept-invite"},
            headers={"Authorization": f"Bearer {self._settings.secret('service_token')}"},
        )
        if response.status_code == ALREADY_REGISTERED and person["auth_user_id"] is not None:
            return  # They have accepted an earlier invitation.
        response.raise_for_status()
        async with self._database.system() as connection:
            await connection.execute("select app.link_auth_user($1, $2)", person_id, UUID(response.json()["id"]))

    async def _purge(self, payload: dict[str, str]) -> None:
        folder = self._settings.files_dir / str(UUID(payload["document_id"]))

        def remove() -> None:
            if folder.is_dir():
                for file in folder.iterdir():
                    file.unlink()
                folder.rmdir()

        await asyncio.to_thread(remove)

    async def run(self, stop: asyncio.Event) -> None:
        """Process jobs until asked to stop. A job that is running then goes back to the queue."""
        await self.queue_outdated()
        stopping = asyncio.create_task(stop.wait())
        while not stop.is_set():
            await asyncio.to_thread(beat)
            job = asyncio.create_task(self.run_once())
            await asyncio.wait({job, stopping}, return_when=asyncio.FIRST_COMPLETED)
            if not job.done():
                job.cancel()
                with suppress(asyncio.CancelledError):
                    await job
                break
            if job.result():
                continue
            if self._last_ingest and time.monotonic() - self._last_ingest > IDLE_RELEASE_SECONDS:
                release_models()
                self._last_ingest = 0.0
            try:
                await asyncio.wait_for(stop.wait(), POLL_SECONDS)
            except TimeoutError:
                continue


async def serve() -> None:
    """Connect and run until SIGTERM or SIGINT."""
    settings = get_settings()
    configure_logging(settings.log_level)
    stop = asyncio.Event()
    for name in (signal.SIGTERM, signal.SIGINT):
        signal.signal(name, lambda *_: stop.set())
    database = await Database.connect(settings, "worker")
    try:
        async with httpx.AsyncClient(timeout=30) as http:
            log.info("worker_started", device=resolve_device(settings.device))
            await Worker(settings, database, http).run(stop)
    finally:
        await database.close()


def main() -> None:
    """Command-line entry point: orgrag-worker."""
    asyncio.run(serve())
