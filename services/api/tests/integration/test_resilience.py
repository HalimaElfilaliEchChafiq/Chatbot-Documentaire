"""What happens when people leave, services fail, bodies are too large and workers stop."""

import asyncio
import json
import uuid
from collections.abc import AsyncIterator, Sequence
from typing import Any

import asyncpg
import httpx
import pytest
from fastapi import FastAPI

from orgrag.api.deps import Services
from orgrag.core.config import Settings
from orgrag.generation import prompt
from orgrag.generation.prompt import Message
from orgrag.worker import MAX_ATTEMPTS, MAX_INVITE_ATTEMPTS, Worker

from .conftest import Headers, person
from .test_authorization import upload
from .test_journeys import ask, drain, plain_markdown

pytestmark = pytest.mark.integration
__all__ = ["plain_markdown"]

type AdminConnection = asyncpg.Connection[asyncpg.Record]


class ScriptedModel:
    """Replies with fixed pieces and remembers what it was asked."""

    def __init__(self, pieces: Sequence[str], failure: Exception | None = None, *, hang: bool = False) -> None:
        self.pieces, self.failure, self.hang = pieces, failure, hang
        self.prompts: list[Sequence[Message]] = []

    async def stream(self, messages: Sequence[Message], max_tokens: int) -> AsyncIterator[str]:
        del max_tokens
        self.prompts.append(messages)
        for piece in self.pieces:
            yield piece
        if self.failure:
            raise self.failure
        if self.hang:
            await asyncio.sleep(60)


def use_model(app: FastAPI, monkeypatch: pytest.MonkeyPatch, model: ScriptedModel) -> ScriptedModel:
    services: Services = app.state.services
    monkeypatch.setattr(services.answerer, "_model", model)
    return model


async def indexed(client: httpx.AsyncClient, worker: Worker, headers: dict[str, str], text: str) -> str:
    document = await upload(client, headers, "team", text)
    await drain(worker)
    return document


async def audit(client: httpx.AsyncClient, as_: Headers, action: str) -> list[dict[str, Any]]:
    entries: list[dict[str, Any]] = (await client.get("/v1/audit", headers=as_("admin"))).json()
    return [entry for entry in entries if entry["action"] == action]


async def test_a_follow_up_never_sees_an_answer_from_a_lost_document(
    app: FastAPI, client: httpx.AsyncClient, worker: Worker, as_: Headers, monkeypatch: pytest.MonkeyPatch
) -> None:
    secret = f"heron{uuid.uuid4().hex[:8]}"
    document = await indexed(client, worker, as_("ada"), f"The ferry gantry passphrase is {secret}.")
    first = await ask(client, as_("ana"), "What is the ferry gantry passphrase?")
    assert secret in str(first["text"])
    model = use_model(app, monkeypatch, ScriptedModel(["Which passphrase?"]))
    conversation = str(first["conversation_id"])
    await ask(client, as_("ana"), "And who chose it?", conversation_id=conversation)
    assert secret in json.dumps(model.prompts)

    model.prompts.clear()
    await client.patch(f"/v1/documents/{document}", headers=as_("ada"), json={"scope": "personal"})
    await ask(client, as_("ana"), "And who chose it?", conversation_id=conversation)
    assert model.prompts
    assert secret not in json.dumps(model.prompts)


async def test_unfinished_answers_are_withdrawn_with_their_document(
    app: FastAPI, client: httpx.AsyncClient, worker: Worker, as_: Headers, monkeypatch: pytest.MonkeyPatch
) -> None:
    document = await indexed(client, worker, as_("ada"), "The otter winch budget is 9417 euros.")
    use_model(app, monkeypatch, ScriptedModel(["The otter winch budget is 9417"], RuntimeError("gpu lost")))
    broken = await ask(client, as_("ana"), "What is the otter winch budget?")
    (conversation,) = [
        entry["id"]
        for entry in (await client.get("/v1/conversations", headers=as_("ana"))).json()
        if entry["title"] == "What is the otter winch budget?"
    ]
    assert broken["message"] == "The answer could not be completed. Try again in a moment."
    history = (await client.get(f"/v1/conversations/{conversation}", headers=as_("ana"))).json()
    assert (history[1]["outcome"], "9417" in history[1]["content"]) == ("failed", True)
    await client.patch(f"/v1/documents/{document}", headers=as_("ada"), json={"scope": "personal"})
    assert "9417" not in (await client.get(f"/v1/conversations/{conversation}", headers=as_("ana"))).text


async def test_text_without_a_source_is_taken_back(
    app: FastAPI, client: httpx.AsyncClient, worker: Worker, as_: Headers, monkeypatch: pytest.MonkeyPatch
) -> None:
    await indexed(client, worker, as_("ada"), "The badger crane lifts 12 tonnes.")
    use_model(app, monkeypatch, ScriptedModel(["It lifts ", "90 tonnes."]))
    response = await client.post("/v1/chat", headers=as_("ada"), json={"question": "What does the badger crane lift?"})
    assert "event: replace" in response.text
    (conversation, *_) = (await client.get("/v1/conversations", headers=as_("ada"))).json()
    stored = (await client.get(f"/v1/conversations/{conversation['id']}", headers=as_("ada"))).json()
    assert (stored[1]["outcome"], stored[1]["content"]) == ("refused", prompt.REFUSAL)


async def test_an_answer_is_kept_when_the_reader_leaves(
    app: FastAPI, client: httpx.AsyncClient, worker: Worker, as_: Headers, monkeypatch: pytest.MonkeyPatch
) -> None:
    await indexed(client, worker, as_("ada"), "The walrus press runs at 40 bar.")
    use_model(app, monkeypatch, ScriptedModel(["The walrus press runs at 40 bar [1]."], hang=True))
    body = json.dumps({"question": "How does the walrus press run?"}).encode()
    seen = asyncio.Event()
    requests = iter([{"type": "http.request", "body": body, "more_body": False}])

    async def receive() -> dict[str, Any]:
        if (message := next(requests, None)) is not None:
            return message
        await seen.wait()
        return {"type": "http.disconnect"}

    async def send(message: Any) -> None:
        if b"40 bar" in message.get("body", b""):
            seen.set()

    headers = [(name.lower().encode(), value.encode()) for name, value in as_("ada").items()]
    scope = {
        "type": "http", "asgi": {"version": "3.0", "spec_version": "2.3"}, "http_version": "1.1", "method": "POST",
        "path": "/v1/chat", "raw_path": b"/v1/chat", "query_string": b"", "root_path": "", "scheme": "http",
        "headers": [*headers, (b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())],
        "client": ("127.0.0.1", 1), "server": ("api.test", 80), "app": app,
    }  # fmt: skip
    async with asyncio.timeout(20):
        await app(scope, receive, send)
    (conversation, *_) = (await client.get("/v1/conversations", headers=as_("ada"))).json()
    stored = (await client.get(f"/v1/conversations/{conversation['id']}", headers=as_("ada"))).json()
    assert (stored[1]["outcome"], stored[1]["content"]) == ("stopped", "The walrus press runs at 40 bar [1].")


async def test_bodies_are_refused_before_they_are_read(client: httpx.AsyncClient, as_: Headers) -> None:
    read = 0

    async def flood() -> AsyncIterator[bytes]:
        nonlocal read
        while read < 4 * 1024 * 1024:
            read += 65536
            yield b"x" * 65536

    visitor = await client.post("/v1/documents", content=flood())
    assert (visitor.status_code, read) == (401, 0)
    endless = await client.post("/v1/chat", headers=as_("ada"), content=flood())
    assert (endless.status_code, endless.json()["code"]) == (413, "too_large")
    assert read <= 3 * 65536
    declared = await client.post("/v1/chat", headers=as_("ada"), content=b"x" * 70_000)
    assert declared.status_code == 413


async def test_questions_are_limited_per_person(
    app: FastAPI, client: httpx.AsyncClient, as_: Headers, monkeypatch: pytest.MonkeyPatch
) -> None:
    from orgrag.core.ratelimit import RateLimiter

    monkeypatch.setattr(app.state.services, "chat_limit", RateLimiter(2))
    question = {"question": "Where is the handbook?"}
    codes = [(await client.post("/v1/chat", headers=as_("bob"), json=question)).status_code for _ in range(3)]
    assert codes == [200, 200, 429]
    assert (await client.post("/v1/chat", headers=as_("ben"), json=question)).status_code == 200


async def test_openings_and_viewing_as_are_recorded_once_per_period(client: httpx.AsyncClient, as_: Headers) -> None:
    document = await upload(client, as_("ada"), "team")
    for suffix in ("/file", "/file", "/passages"):
        await client.get(f"/v1/documents/{document}{suffix}", headers=as_("ana"))
    opened = [entry for entry in await audit(client, as_, "document.opened") if entry["target_id"] == document]
    assert [entry["actor_name"] for entry in opened] == ["Ana"]
    assert opened[0]["detail"] == {"scope": "team", "owner_id": str(person("ada"))}

    viewing = as_("admin", "ceo")
    for _ in range(3):
        await client.get("/v1/documents", headers=viewing)
    used = [entry for entry in await audit(client, as_, "view_as.used") if entry["viewing_as_name"] == "Ceo"]
    assert len(used) == 1
    await client.post("/v1/chat", headers=viewing, json={"question": "What is new?"})
    asked = [entry for entry in await audit(client, as_, "chat.answered") if entry["viewing_as_name"] == "Ceo"]
    assert [entry["actor_name"] for entry in asked] == ["Admin"]


async def test_the_audit_trail_never_holds_a_title(client: httpx.AsyncClient, as_: Headers) -> None:
    document = await upload(client, as_("ada"), "team")
    title = f"Secret plan {uuid.uuid4().hex[:8]}"
    url = f"/v1/documents/{document}"
    assert (await client.patch(url, headers=as_("ada"), json={"title": title})).status_code == 200
    assert (await client.delete(url, headers=as_("ada"))).status_code == 204
    owner = {"scope": "team", "owner_id": str(person("ada"))}
    for action, detail in (("document.changed", {**owner, "fields": ["title"]}), ("document.deleted", owner)):
        found = [entry["detail"] for entry in await audit(client, as_, action) if entry["target_id"] == document]
        assert found == [detail]
    assert title not in (await client.get("/v1/audit", headers=as_("admin"))).text


async def test_impossible_changes_are_explained(client: httpx.AsyncClient, as_: Headers) -> None:
    async def move(name: str, manager: uuid.UUID) -> httpx.Response:
        url = f"/v1/people/{person(name)}"
        return await client.patch(url, headers=as_("admin"), json={"manager_id": str(manager)})

    top = await move("ceo", person("ana"))
    assert (top.status_code, top.json()["message"]) == (409, "The person at the top of the org chart cannot be moved.")
    unknown = await move("bob", uuid.uuid4())
    assert (unknown.status_code, unknown.json()["message"]) == (409, "The new manager must be an active person.")
    files = {"file": ("note.md", b"A note from nobody.")}
    stranger = await client.post("/v1/documents", headers=as_("stranger"), files=files)
    assert (stranger.status_code, stranger.json()["code"]) == (403, "no_account")


async def test_renaming_a_document_changes_what_search_finds(
    client: httpx.AsyncClient, worker: Worker, as_: Headers, admin_db: AdminConnection
) -> None:
    document = await indexed(client, worker, as_("ada"), "Press the green button twice.")
    await client.patch(f"/v1/documents/{document}", headers=as_("ada"), json={"title": "Pelican lift manual"})
    await drain(worker)
    text = await admin_db.fetchval("select search_text from app.chunks where document_id = $1", uuid.UUID(document))
    assert text == "Pelican lift manual\nPress the green button twice."


async def test_vectors_of_another_model_are_replaced(
    client: httpx.AsyncClient, worker: Worker, as_: Headers, admin_db: AdminConnection
) -> None:
    document = uuid.UUID(await indexed(client, worker, as_("ada"), "The ibis pump needs new seals."))
    await admin_db.execute("update app.chunks set embedding_model = 'other' where document_id = $1", document)
    await worker.queue_outdated()
    await worker.queue_outdated()
    queued = "select count(*) from app.jobs where kind = 'reindex' and status = 'queued'"
    assert await admin_db.fetchval(queued) == 1
    await drain(worker)
    model = await admin_db.fetchval("select embedding_model from app.chunks where document_id = $1", document)
    assert model == "hashing"


async def test_long_names_in_any_script_are_accepted(client: httpx.AsyncClient, as_: Headers) -> None:
    name = "会議の議事録" * 40 + ".md"
    response = await client.post(
        "/v1/documents", headers=as_("ada"), files={"file": (name, f"Minutes {uuid.uuid4()}".encode())}
    )
    assert response.status_code == 201
    document = response.json()["id"]
    assert (await client.get(f"/v1/documents/{document}/file", headers=as_("ada"))).text.startswith("Minutes")


async def test_a_job_that_stops_the_worker_is_given_up(
    client: httpx.AsyncClient, worker: Worker, as_: Headers, admin_db: AdminConnection
) -> None:
    document = await upload(client, as_("ada"), "personal")
    await admin_db.execute(
        """update app.jobs set status = 'running', attempts = $2, locked_at = now() - interval '1 hour'
           where payload ->> 'document_id' = $1""",
        document, MAX_ATTEMPTS,
    )  # fmt: skip
    await drain(worker)
    shown = (await client.get(f"/v1/documents/{document}", headers=as_("ada"))).json()
    assert (shown["status"], "Try again" in shown["error"]) == ("failed", True)


async def test_a_stopped_worker_returns_its_job(
    client: httpx.AsyncClient,
    worker: Worker,
    as_: Headers,
    admin_db: AdminConnection,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await drain(worker)
    started = asyncio.Event()

    async def endless(_: object) -> None:
        started.set()
        await asyncio.sleep(60)

    monkeypatch.setattr(worker, "_ingest", endless)
    document = await upload(client, as_("ada"), "personal")
    stop = asyncio.Event()
    running = asyncio.create_task(worker.run(stop))
    async with asyncio.timeout(10):
        await started.wait()
        stop.set()
        await running
    job = await admin_db.fetchrow(
        "select status::text, attempts from app.jobs where payload ->> 'document_id' = $1", document
    )
    assert job is not None
    assert tuple(job) == ("queued", 0)
    monkeypatch.undo()
    await client.delete(f"/v1/documents/{document}", headers=as_("ada"))
    await drain(worker)


async def test_invitations_outlast_a_mail_outage_and_can_be_repeated(
    client: httpx.AsyncClient,
    worker: Worker,
    as_: Headers,
    admin_db: AdminConnection,
    invitations: list[httpx.Request],
    settings: Settings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    del settings
    await drain(worker)
    body = {
        "email": "omar@example.com", "full_name": "Omar", "title": "Engineer", "department": "Dept",
        "manager_id": str(person("ana")),
    }  # fmt: skip
    created = await client.post("/v1/access-requests", headers=as_("ana"), json=body)
    url = f"/v1/access-requests/{created.json()['id']}/decision"
    await client.post(url, headers=as_("admin"), json={"approve": True})
    omar = await admin_db.fetchval("select id from app.people where email = 'omar@example.com'")

    async def refuse(*_: object, **__: object) -> httpx.Response:
        raise httpx.ConnectError("mail is down")

    with monkeypatch.context() as outage:
        outage.setattr(worker._http, "post", refuse)
        for _ in range(MAX_ATTEMPTS + 1):
            await admin_db.execute("update app.jobs set run_after = now() where status = 'queued'")
            assert await worker.run_once()
    job = await admin_db.fetchrow(
        """select status::text, attempts, extract(epoch from run_after - now()) as wait
           from app.jobs where payload ->> 'person_id' = $1""", str(omar),
    )  # fmt: skip
    assert job is not None
    assert (job["status"], job["attempts"]) == ("queued", MAX_ATTEMPTS + 1)
    assert MAX_ATTEMPTS + 1 < MAX_INVITE_ATTEMPTS
    assert job["wait"] > 300

    again = f"/v1/people/{omar}/invitation"
    assert (await client.post(again, headers=as_("ana"))).status_code == 403
    for sent in (1, 2):
        assert (await client.post(again, headers=as_("admin"))).status_code == 204
        assert (await client.post(again, headers=as_("admin"))).status_code == 409
        await drain(worker)
        assert [json.loads(call.content)["email"] for call in invitations].count("omar@example.com") == sent
    assert len(await audit(client, as_, "person.invited_again")) == 2
