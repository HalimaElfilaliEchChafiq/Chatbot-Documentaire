"""What the product does, end to end, without a language model."""

import json
import uuid
from collections.abc import AsyncIterator, Callable, Sequence

import asyncpg
import httpx
import pytest

from orgrag.core.config import Settings
from orgrag.generation.prompt import Message
from orgrag.worker import MAX_ATTEMPTS, Worker

from .conftest import Headers, person
from .test_authorization import upload

pytestmark = pytest.mark.integration


async def drain(worker: Worker) -> None:
    while await worker.run_once():
        pass


def events(body: str) -> list[tuple[str, dict[str, object]]]:
    parsed = []
    for block in body.strip().split("\n\n"):
        name, data = block.split("\n", 1)
        parsed.append((name.removeprefix("event: "), json.loads(data.removeprefix("data: "))))
    return parsed


async def ask(client: httpx.AsyncClient, headers: dict[str, str], question: str, **extra: str) -> dict[str, object]:
    response = await client.post("/v1/chat", headers=headers, json={"question": question, **extra})
    stream = events(response.text)
    text = "".join(str(data["text"]) for name, data in stream if name == "token")
    return {**stream[0][1], **stream[-1][1], "text": text}


@pytest.fixture(autouse=True)
def plain_markdown(monkeypatch: pytest.MonkeyPatch) -> None:
    """Parse Markdown as text, so that these tests do not need the layout models."""
    from orgrag.ingestion import parsers

    monkeypatch.setattr(parsers, "parse_document", lambda path, _: parsers.parse_text(path))


async def test_upload_ingest_ask_and_lose_access(client: httpx.AsyncClient, worker: Worker, as_: Headers) -> None:
    canary = f"zebra{uuid.uuid4().hex[:8]}"
    document = await upload(client, as_("ada"), "team", f"The gripper torque limit is {canary} newton metres.")
    await drain(worker)
    ready = (await client.get(f"/v1/documents/{document}", headers=as_("ada"))).json()
    assert (ready["status"], ready["progress"], ready["error"]) == ("ready", 100, None)

    answered = await ask(client, as_("ana"), "What is the gripper torque limit?")
    assert answered["outcome"] == "answered"
    assert canary in str(answered["text"])
    assert str(answered["text"]).endswith("[1]")
    citations = answered["citations"]
    assert isinstance(citations, list)
    assert (citations[0]["number"], citations[0]["document_id"]) == (1, document)

    for outsider in ("ben", "bob", "admin"):
        refused = await ask(client, as_(outsider), "What is the gripper torque limit?")
        assert refused["outcome"] == "refused"
        assert canary not in json.dumps(refused)
    assert (await ask(client, as_("admin", "ana"), "What is the gripper torque limit?"))["outcome"] == "answered"

    history = f"/v1/conversations/{answered['conversation_id']}"
    assert canary in (await client.get(history, headers=as_("ana"))).text
    changed = await client.patch(f"/v1/documents/{document}", headers=as_("ada"), json={"scope": "personal"})
    assert changed.status_code == 200
    assert canary not in (await client.get(history, headers=as_("ana"))).text


async def test_the_original_file_is_served_safely(client: httpx.AsyncClient, as_: Headers) -> None:
    document = await upload(client, as_("ada"), "personal", "0123456789 original")
    response = await client.get(f"/v1/documents/{document}/file", headers=as_("ada") | {"Range": "bytes=0-9"})
    assert (response.status_code, response.text) == (206, "0123456789")
    assert "sandbox" in response.headers["content-security-policy"]


async def test_deleting_a_document_removes_its_file(
    client: httpx.AsyncClient, worker: Worker, as_: Headers, settings: Settings
) -> None:
    document = await upload(client, as_("ada"), "personal")
    folder = settings.files_dir / document
    assert folder.is_dir()
    await client.delete(f"/v1/documents/{document}", headers=as_("ada"))
    await drain(worker)
    assert not folder.exists()


@pytest.mark.parametrize(
    ("name", "content", "status"),
    [
        ("tool.pdf", b"MZ\x90\0", 415),
        ("page.html", b"<script>", 415),
        ("big.txt", b"a" * (1024 * 1024 + 1), 413),
        ("fake.docx", b"PK\x03\x04 broken", 415),
    ],
)
async def test_unsafe_uploads_leave_nothing_behind(
    client: httpx.AsyncClient, as_: Headers, settings: Settings, name: str, content: bytes, status: int
) -> None:
    before = set(settings.files_dir.iterdir())
    response = await client.post("/v1/documents", headers=as_("ada"), files={"file": (name, content)})
    assert response.status_code == status
    assert set(settings.files_dir.iterdir()) == before


async def test_duplicates_are_reported(client: httpx.AsyncClient, as_: Headers) -> None:
    await upload(client, as_("ada"), "team", "The same words.")
    again = await client.post(
        "/v1/documents", headers=as_("ada"), data={"scope": "team"}, files={"file": ("b.md", b"The same words.")}
    )
    assert (again.status_code, again.json()["code"]) == (409, "duplicate")


async def test_unreadable_files_fail_with_an_explanation_and_can_be_retried(
    client: httpx.AsyncClient, worker: Worker, as_: Headers
) -> None:
    document = await upload(client, as_("ada"), "personal", " \n\n ")
    await drain(worker)
    failed = (await client.get(f"/v1/documents/{document}", headers=as_("ada"))).json()
    assert (failed["status"], failed["error"]) == ("failed", "No text was found in this file.")
    stream = await client.get("/v1/documents/events", headers=as_("ada"))
    assert any(data.get("status") == "failed" for _, data in events(stream.text))
    assert (await client.post(f"/v1/documents/{document}/retry", headers=as_("ada"))).status_code == 204
    assert (await client.get(f"/v1/documents/{document}", headers=as_("ada"))).json()["status"] == "queued"
    await drain(worker)


async def test_a_colleague_is_requested_approved_and_invited(
    client: httpx.AsyncClient, worker: Worker, as_: Headers, invitations: list[httpx.Request]
) -> None:
    body = {
        "email": "Nina@Example.com", "full_name": "Nina", "title": "Engineer", "department": "Dept",
        "manager_id": str(person("ana")),
    }  # fmt: skip
    assert (await client.post("/v1/access-requests", headers=as_("ben"), json=body)).status_code == 403
    created = await client.post("/v1/access-requests", headers=as_("ana"), json=body)
    assert created.status_code == 201
    assert (await client.post("/v1/access-requests", headers=as_("ana"), json=body)).status_code == 409
    url = f"/v1/access-requests/{created.json()['id']}/decision"
    assert (await client.post(url, headers=as_("ana"), json={"approve": True})).status_code == 403
    assert (await client.post(url, headers=as_("admin"), json={"approve": True})).status_code == 204
    assert (await client.post(url, headers=as_("admin"), json={"approve": True})).status_code == 404
    await drain(worker)
    assert [json.loads(request.content)["email"] for request in invitations] == ["nina@example.com"]
    people = {entry["full_name"]: entry for entry in (await client.get("/v1/people", headers=as_("ana"))).json()}
    assert people["Nina"]["invited"] is False
    requests = (await client.get("/v1/access-requests", headers=as_("ana"))).json()
    assert (requests[0]["status"], requests[0]["manager_name"]) == ("approved", "Ana")


async def test_moving_a_person_moves_access(client: httpx.AsyncClient, as_: Headers) -> None:
    document = await upload(client, as_("bob"), "team")
    url = f"/v1/people/{person('bob')}"
    moved = await client.patch(url, headers=as_("admin"), json={"manager_id": str(person("ana"))})
    assert moved.status_code == 204
    assert (await client.get(f"/v1/documents/{document}", headers=as_("ana"))).status_code == 200
    assert (await client.get(f"/v1/documents/{document}", headers=as_("ben"))).status_code == 404
    cycle = await client.patch(
        f"/v1/people/{person('ana')}", headers=as_("admin"), json={"manager_id": str(person("bob"))}
    )
    assert cycle.status_code == 409
    await client.patch(url, headers=as_("admin"), json={"manager_id": str(person("ben"))})
    actions = [entry["action"] for entry in (await client.get("/v1/audit", headers=as_("admin"))).json()]
    assert "person.moved" in actions


async def test_deactivated_people_lose_access_at_once(client: httpx.AsyncClient, as_: Headers) -> None:
    url = f"/v1/people/{person('bob')}"
    assert (await client.patch(url, headers=as_("admin"), json={"is_active": False})).status_code == 204
    assert (await client.get("/v1/me", headers=as_("bob"))).status_code == 403
    assert (await client.get("/v1/documents", headers=as_("bob"))).json() == []
    await client.patch(url, headers=as_("admin"), json={"is_active": True})
    assert (await client.get("/v1/me", headers=as_("bob"))).status_code == 200


async def test_errors_never_reveal_internals(client: httpx.AsyncClient, as_: Headers, sign: Callable[..., str]) -> None:
    del sign
    response = await client.post("/v1/chat", headers=as_("ada"), json={"question": "x", "user_id": "1"})
    assert response.json() == {"code": "invalid", "message": "Check these fields: question, user_id."}


async def test_a_job_that_keeps_failing_is_given_up_with_a_plain_message(
    client: httpx.AsyncClient,
    worker: Worker,
    as_: Headers,
    admin_db: "asyncpg.Connection[asyncpg.Record]",
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def crash(*_: object) -> None:
        raise RuntimeError("driver at 10.0.0.7 crashed")

    monkeypatch.setattr("orgrag.worker.parse", crash)
    document = await upload(client, as_("bob"), "personal", "The pump is checked every Monday morning.")
    for _ in range(MAX_ATTEMPTS):
        await admin_db.execute("update app.jobs set run_after = now() where status = 'queued'")
        while await worker.run_once():
            pass
    shown = (await client.get(f"/v1/documents/{document}", headers=as_("bob"))).json()
    assert shown["status"] == "failed"
    assert "Try again" in shown["error"]
    assert "10.0.0.7" not in shown["error"]


async def test_health_and_metrics_carry_no_personal_data(client: httpx.AsyncClient) -> None:
    assert (await client.get("/healthz")).json() == {"status": "ok"}
    metrics = (await client.get("/metrics")).text
    assert "example.test" not in metrics


async def test_suggested_questions_come_from_documents_the_reader_can_open(
    client: httpx.AsyncClient, worker: Worker, as_: Headers, monkeypatch: pytest.MonkeyPatch
) -> None:
    question = f"What is the torque limit of gripper {uuid.uuid4().hex[:6]}?"

    class Writer:
        async def stream(self, messages: Sequence[Message], max_tokens: int) -> AsyncIterator[str]:
            yield question

    monkeypatch.setattr(worker, "_model", Writer())
    document = await upload(client, as_("ada"), "team")
    await drain(worker)

    async def suggested(name: str) -> list[dict[str, str]]:
        response = await client.get("/v1/chat/suggestions", headers=as_(name))
        assert response.status_code == 200
        found: list[dict[str, str]] = response.json()
        return found

    assert {"document_id": document, "question": question} in await suggested("ana")
    for outsider in ("ben", "bob", "admin"):
        assert question not in str(await suggested(outsider))


async def test_a_personal_document_gets_a_question_only_after_it_is_shared(
    client: httpx.AsyncClient, worker: Worker, as_: Headers, monkeypatch: pytest.MonkeyPatch
) -> None:
    asked: list[Sequence[Message]] = []

    class Writer:
        async def stream(self, messages: Sequence[Message], max_tokens: int) -> AsyncIterator[str]:
            asked.append(messages)
            yield "Which raise does Ana propose for Ben?"

    monkeypatch.setattr(worker, "_model", Writer())
    document = await upload(client, as_("ada"), "personal")
    await drain(worker)
    path = f"/v1/documents/{document}"
    assert (await client.get(path, headers=as_("ada"))).json()["status"] == "ready"
    assert asked == [], "the model must not see a personal file that nobody asked about"

    async def suggested() -> set[str]:
        found = (await client.get("/v1/chat/suggestions", headers=as_("ada"))).json()
        return {entry["document_id"] for entry in found}

    assert document not in await suggested()
    assert (await client.patch(path, headers=as_("ada"), json={"scope": "team"})).is_success
    await drain(worker)
    assert document in await suggested()
    assert (await client.patch(path, headers=as_("ada"), json={"scope": "personal"})).is_success
    assert document not in await suggested()
