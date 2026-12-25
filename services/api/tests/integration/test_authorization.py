"""Every endpoint against every kind of caller."""

import re
import time
import uuid
from collections.abc import Callable

import httpx
import pytest
from fastapi import FastAPI

from .conftest import Headers, person

pytestmark = pytest.mark.integration

PUBLIC = {"/healthz", "/metrics", "/docs", "/docs/oauth2-redirect", "/redoc", "/openapi.json"}


def endpoints(app: FastAPI) -> list[tuple[str, str]]:
    paths = app.openapi()["paths"]
    return [(method.upper(), path) for path, methods in paths.items() for method in methods]


async def upload(client: httpx.AsyncClient, headers: dict[str, str], scope: str, text: str | None = None) -> str:
    content = text or f"Unique note {uuid.uuid4()}."
    response = await client.post(
        "/v1/documents", headers=headers, data={"scope": scope}, files={"file": ("note.md", content.encode())}
    )
    assert response.status_code == 201, response.text
    document_id: str = response.json()["id"]
    return document_id


async def test_every_endpoint_rejects_visitors_and_bad_tokens(
    app: FastAPI, client: httpx.AsyncClient, sign: Callable[..., str], foreign_key: object
) -> None:
    tokens = {
        "missing": None,
        "garbage": "abc",
        "foreign key": sign("ada", key=foreign_key),
        "expired": sign("ada", exp=int(time.time()) - 5),
        "wrong audience": sign("ada", aud="other"),
        "wrong issuer": sign("ada", iss="http://evil.test"),
        "bad subject": sign("ada", sub="1 or 1=1"),
    }
    listed = endpoints(app)
    assert len(listed) >= 20
    for method, path in listed:
        url = re.sub(r"\{\w+\}", str(uuid.uuid4()), path)
        for reason, token in tokens.items():
            headers = {"Authorization": f"Bearer {token}"} if token else {}
            response = await client.request(method, url, headers=headers)
            assert response.status_code == 401, f"{method} {path} accepted a token with {reason}"
    routes = {getattr(route, "path", "") for route in app.routes}
    undocumented = {path for path in routes if path and not path.startswith("/v1")}
    assert undocumented <= PUBLIC | {""}


async def test_a_token_without_a_person_sees_nothing(client: httpx.AsyncClient, as_: Headers) -> None:
    stranger = as_("stranger")
    assert (await client.get("/v1/me", headers=stranger)).status_code == 403
    assert (await client.get("/v1/documents", headers=stranger)).json() == []
    assert (await client.get("/v1/people", headers=stranger)).json() == []
    assert (await client.post("/v1/chat", headers=stranger, json={"question": "Any news?"})).status_code == 403


@pytest.mark.parametrize(
    ("scope", "readers"),
    [("personal", {"ada"}), ("team", {"ada", "ana", "ceo"}), ("corporate", {"ada"})],
)
async def test_reading_follows_the_org_chart(
    client: httpx.AsyncClient, as_: Headers, scope: str, readers: set[str]
) -> None:
    document = await upload(client, as_("ada"), scope)
    for name in ("ceo", "ana", "ben", "ada", "bob", "admin"):
        expected = 200 if name in readers else 404
        for suffix in ("", "/file", "/passages"):
            response = await client.get(f"/v1/documents/{document}{suffix}", headers=as_(name))
            assert response.status_code == expected, f"{name} {suffix}"
        listed = [entry["id"] for entry in (await client.get("/v1/documents", headers=as_(name))).json()]
        assert (document in listed) == (name in readers)


async def test_corporate_documents_flow_down(client: httpx.AsyncClient, as_: Headers) -> None:
    document = await upload(client, as_("ben"), "corporate")
    allowed = {
        name: (await client.get(f"/v1/documents/{document}", headers=as_(name))).status_code
        for name in ("ceo", "ana", "ben", "ada", "bob", "admin")
    }
    assert allowed == {"ceo": 404, "ana": 404, "ben": 200, "ada": 404, "bob": 200, "admin": 200}


async def test_changing_and_deleting_other_peoples_documents(client: httpx.AsyncClient, as_: Headers) -> None:
    team = await upload(client, as_("ada"), "team")
    personal = await upload(client, as_("ada"), "personal")
    for name in ("ana", "ben", "admin"):
        response = await client.patch(f"/v1/documents/{team}", headers=as_(name), json={"scope": "corporate"})
        assert response.status_code == 404
        assert (await client.delete(f"/v1/documents/{personal}", headers=as_(name))).status_code == 404
    assert (await client.post(f"/v1/documents/{team}/retry", headers=as_("ana"))).status_code == 404
    assert (await client.delete(f"/v1/documents/{team}", headers=as_("ben"))).status_code == 404
    assert (await client.delete(f"/v1/documents/{team}", headers=as_("ana"))).status_code == 204
    changed = await client.patch(f"/v1/documents/{personal}", headers=as_("ada"), json={"scope": "team"})
    assert changed.json()["scope"] == "team"
    assert (await client.get(f"/v1/documents/{personal}", headers=as_("ana"))).status_code == 200


async def test_conversations_belong_to_their_owner(client: httpx.AsyncClient, as_: Headers) -> None:
    reply = await client.post("/v1/chat", headers=as_("ada"), json={"question": "Where is the handbook?"})
    assert reply.status_code == 200
    (conversation,) = (await client.get("/v1/conversations", headers=as_("ada"))).json()
    url = f"/v1/conversations/{conversation['id']}"
    for name in ("ceo", "ana", "bob", "admin"):
        assert (await client.get("/v1/conversations", headers=as_(name))).json() == []
        assert (await client.get(url, headers=as_(name))).status_code == 404
        assert (await client.delete(url, headers=as_(name))).status_code == 404
        intrusion = {"question": "Continue please", "conversation_id": conversation["id"]}
        assert (await client.post("/v1/chat", headers=as_(name), json=intrusion)).status_code == 404
    assert (await client.delete(url, headers=as_("ada"))).status_code == 204
    assert (await client.get(url, headers=as_("ada"))).status_code == 404


async def test_administration_is_reserved(client: httpx.AsyncClient, as_: Headers) -> None:
    for name in ("ceo", "ana", "ada"):
        assert (await client.get("/v1/audit", headers=as_(name))).status_code == 403
        assert (await client.get("/v1/evaluation", headers=as_(name))).status_code == 403
        promoted = await client.patch(f"/v1/people/{person(name)}", headers=as_(name), json={"role": "admin"})
        assert promoted.status_code == 403
    assert (await client.get("/v1/audit", headers=as_("admin"))).status_code == 200
    assert (await client.get("/v1/evaluation", headers=as_("admin"))).status_code == 404
    own = await client.patch(f"/v1/people/{person('admin')}", headers=as_("admin"), json={"role": "member"})
    assert own.status_code == 403
    missing = await client.patch(f"/v1/people/{uuid.uuid4()}", headers=as_("admin"), json={"role": "admin"})
    assert missing.status_code == 404


async def test_access_explorer_stays_inside_the_callers_branch(client: httpx.AsyncClient, as_: Headers) -> None:
    await upload(client, as_("ada"), "personal")
    url = f"/v1/people/{person('ada')}/access"
    statuses = {name: (await client.get(url, headers=as_(name))).status_code for name in ("ana", "ada", "ben", "bob")}
    assert statuses == {"ana": 200, "ada": 200, "ben": 403, "bob": 403}
    seen_by_admin = (await client.get(url, headers=as_("admin"))).json()
    assert all(entry["title"] is None for entry in seen_by_admin if entry["scope"] == "personal")
    seen_by_ada = (await client.get(url, headers=as_("ada"))).json()
    assert all(entry["title"] for entry in seen_by_ada)


async def test_viewing_as_is_for_administrators_and_read_only(client: httpx.AsyncClient, as_: Headers) -> None:
    secret = await upload(client, as_("bob"), "personal")
    team = await upload(client, as_("bob"), "team")
    for name in ("ceo", "ana", "ben"):
        assert (await client.get("/v1/documents", headers=as_(name, "bob"))).status_code == 403
        assert (await client.get("/v1/me", headers=as_(name, "bob"))).status_code == 403
    viewing = as_("admin", "bob")
    me = (await client.get("/v1/me", headers=viewing)).json()
    assert (me["person"]["full_name"], me["viewing_as"]["full_name"]) == ("Admin", "Bob")
    listed = [entry["id"] for entry in (await client.get("/v1/documents", headers=viewing)).json()]
    assert team in listed
    assert secret not in listed
    assert (await client.get("/v1/audit", headers=viewing)).status_code == 403
    assert (await client.get("/v1/conversations", headers=viewing)).json() == []
    changes: list[tuple[str, str]] = [
        ("DELETE", f"/v1/documents/{team}"), ("PATCH", f"/v1/documents/{team}"),
        ("POST", f"/v1/documents/{team}/retry"), ("PATCH", f"/v1/people/{person('bob')}"),
    ]  # fmt: skip
    for method, url in changes:
        response = await client.request(method, url, headers=viewing, json=None if method == "DELETE" else {})
        assert (response.status_code, response.json()["code"]) == (403, "read_only")
    asked = await client.post("/v1/chat", headers=viewing, json={"question": "What is new?"})
    assert asked.status_code == 200
    assert (await client.get("/v1/conversations", headers=as_("bob"))).json() == []


async def test_a_pooled_connection_never_keeps_an_identity(
    client: httpx.AsyncClient, as_: Headers, app: FastAPI
) -> None:
    await client.get("/v1/documents", headers=as_("ceo"))
    async with app.state.services.database.system() as connection:
        role = await connection.fetchval("select current_user")
        claims = await connection.fetchval("select current_setting('request.jwt.claims', true)")
    assert (role, claims or "") == ("orgrag_api", "")
