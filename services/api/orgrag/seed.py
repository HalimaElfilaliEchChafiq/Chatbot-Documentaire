"""Loads the demo company: people, sign-in accounts, documents and two open account requests.

People are created with administrator rights, and uploads are dated as if they had arrived over the year. Everything
else goes through the public API as the person concerned, so the demo data obeys the same rules as real use. Running it
again adds only what is missing.
"""

import asyncio
import json
import os
import sys
from datetime import UTC, datetime, time
from pathlib import Path
from typing import Any
from uuid import NAMESPACE_URL, UUID, uuid5

import asyncpg
import httpx

from orgrag.core.config import Settings, get_settings

SUFFIX = {"image": "png", "audio": "mp3", "video": "mp4"}
DOMAIN = "northwind.example"
READY_TIMEOUT_SECONDS = 3600
POLL_SECONDS = 3
CONFLICT = 409
UPLOAD_TIME = time(9, 30, tzinfo=UTC)
REQUESTS = (
    ("priya", "ines.duarte", "Ines Duarte", "Controls Engineer", "Engineering"),
    ("luis", "viktor.lang", "Viktor Lang", "Assembly Technician", "Operations"),
)
INSERT_PERSON = """
insert into app.people (id, auth_user_id, email, full_name, title, department, manager_id, path, role)
values ($1, $2, $3, $4, $5, $6, $7, '', $8::text::app.person_role)
on conflict (id) do update set auth_user_id = excluded.auth_user_id
"""

OPEN_SUGGESTIONS = "select count(*) from app.jobs where kind = 'suggest' and status in ('queued', 'running')"


def person_id(key: str) -> UUID:
    """Return the stable id of a demo person."""
    return uuid5(NAMESPACE_URL, f"https://{DOMAIN}/{key}")


def say(text: str) -> None:
    """Report progress to the terminal."""
    sys.stdout.write(f"{text}\n")
    sys.stdout.flush()


class Seeder:
    """Creates the demo data step by step."""

    def __init__(self, settings: Settings, http: httpx.AsyncClient, corpus: Path, api_url: str, password: str) -> None:
        self._settings = settings
        self._http = http
        self._corpus = corpus
        self._api = api_url
        self._password = password
        self._people: list[dict[str, Any]] = json.loads((corpus / "people.json").read_text(encoding="utf-8"))
        self._tokens: dict[str, dict[str, str]] = {}

    async def _account(self, email: str, name: str) -> UUID:
        """Create a sign-in account, or find the existing one."""
        headers = {"Authorization": f"Bearer {self._settings.secret('service_token')}"}
        url = f"{self._settings.auth_url}/admin/users"
        body = {
            "email": email,
            "password": self._password,
            "email_confirm": True,
            "user_metadata": {"full_name": name},
        }
        response = await self._http.post(url, headers=headers, json=body)
        if response.is_success:
            return UUID(response.json()["id"])
        users = (await self._http.get(url, headers=headers, params={"per_page": 1000})).json()["users"]
        return UUID(next(user["id"] for user in users if user["email"] == email))

    async def _administrator(self) -> asyncpg.Connection:
        return await asyncpg.connect(
            host=self._settings.db_host,
            port=self._settings.db_port,
            user="postgres",
            password=self._settings.secret("db_admin_password"),
            database=self._settings.db_name,
        )

    async def people(self) -> None:
        """Create the org chart from the top down."""
        connection = await self._administrator()
        try:
            for person in self._people:
                email = f"{person['name'].lower().replace(' ', '.')}@{DOMAIN}"
                person["email"] = email
                await connection.execute(
                    INSERT_PERSON,
                    person_id(person["key"]),
                    await self._account(email, person["name"]),
                    email,
                    person["name"],
                    person["title"],
                    person["department"],
                    person_id(person["manager"]) if person["manager"] else None,
                    "admin" if person.get("admin") else "member",
                )
        finally:
            await connection.close()
        say(f"{len(self._people)} people ready")

    async def _headers(self, key: str) -> dict[str, str]:
        """Sign in as a demo person."""
        if key not in self._tokens:
            email = next(person["email"] for person in self._people if person["key"] == key)
            response = await self._http.post(
                f"{self._settings.auth_url}/token",
                params={"grant_type": "password"},
                json={"email": email, "password": self._password},
            )
            response.raise_for_status()
            self._tokens[key] = {"Authorization": f"Bearer {response.json()['access_token']}"}
        return self._tokens[key]

    async def documents(self) -> None:
        """Upload every document as its owner."""
        manifest = json.loads((self._corpus / "manifest.json").read_text(encoding="utf-8"))
        added = 0
        for entry in manifest:
            path = self._corpus / "files" / f"{entry['slug']}.{SUFFIX.get(entry['format'], entry['format'])}"
            response = await self._http.post(
                f"{self._api}/v1/documents",
                headers=await self._headers(entry["owner"]),
                data={"scope": entry["scope"], "title": entry["title"]},
                files={"file": (path.name, path.read_bytes())},
            )
            if response.status_code != CONFLICT:
                response.raise_for_status()
                added += 1
        say(f"{added} documents uploaded, {len(manifest) - added} already present")
        connection = await self._administrator()
        try:
            for entry in manifest:
                await connection.execute(
                    "update app.documents set created_at = $3 where owner_id = $1 and title = $2",
                    person_id(entry["owner"]), entry["title"],
                    datetime.combine(datetime.fromisoformat(entry["added"]), UPLOAD_TIME),
                )  # fmt: skip
        finally:
            await connection.close()

    async def requests(self) -> None:
        """Open two account requests for the administrator to decide."""
        for manager, address, name, title, department in REQUESTS:
            body = {
                "email": f"{address}@{DOMAIN}",
                "full_name": name,
                "title": title,
                "department": department,
                "manager_id": str(person_id(manager)),
            }
            headers = await self._headers(manager)
            response = await self._http.post(f"{self._api}/v1/access-requests", headers=headers, json=body)
            if response.status_code != CONFLICT:
                response.raise_for_status()

    async def retry_failed(self) -> None:
        """Give documents that failed in an earlier run, such as an interrupted model download, another try."""
        manifest = json.loads((self._corpus / "manifest.json").read_text(encoding="utf-8"))
        for owner in {entry["owner"] for entry in manifest}:
            headers = await self._headers(owner)
            documents = await self._http.get(f"{self._api}/v1/documents", headers=headers)
            documents.raise_for_status()
            for document in documents.json():
                if document["status"] == "failed" and document["owner_id"] == str(person_id(owner)):
                    response = await self._http.post(
                        f"{self._api}/v1/documents/{document['id']}/retry", headers=headers
                    )
                    response.raise_for_status()

    async def wait(self) -> bool:
        """Wait until the worker has processed every upload. Returns whether all succeeded."""
        owners = {entry["owner"] for entry in json.loads((self._corpus / "manifest.json").read_text(encoding="utf-8"))}
        async with asyncio.timeout(READY_TIMEOUT_SECONDS):
            while True:
                states: dict[str, str] = {}
                for owner in owners:
                    response = await self._http.get(f"{self._api}/v1/documents", headers=await self._headers(owner))
                    response.raise_for_status()
                    states |= {document["id"]: document["status"] for document in response.json()}
                counts = {state: list(states.values()).count(state) for state in ("ready", "failed")}
                say(f"{counts['ready']} of {len(states)} documents ready, {counts['failed']} failed")
                if sum(counts.values()) == len(states):
                    return counts["failed"] == 0
                await asyncio.sleep(POLL_SECONDS)

    async def questions(self) -> None:
        """Wait for the suggested questions, so that the first person who asks has the computer to themselves."""
        connection = await self._administrator()
        try:
            while left := await connection.fetchval(OPEN_SUGGESTIONS):
                say(f"{left} suggested questions to write")
                await asyncio.sleep(POLL_SECONDS)
        finally:
            await connection.close()


async def seed() -> bool:
    """Run every step."""
    corpus = Path(os.environ.get("ORGRAG_CORPUS_DIR", "/corpus"))
    api_url = os.environ.get("ORGRAG_API_URL", "http://api:8000")
    password = os.environ["ORGRAG_DEMO_PASSWORD"]
    async with httpx.AsyncClient(timeout=60) as http:
        seeder = Seeder(get_settings(), http, corpus, api_url, password)
        await seeder.people()
        await seeder.documents()
        await seeder.requests()
        await seeder.retry_failed()
        complete = await seeder.wait()
        await seeder.questions()
        if complete:
            say("The demo company is ready")
        return complete


def main() -> None:
    """Command-line entry point: orgrag-seed."""
    if not asyncio.run(seed()):
        raise SystemExit("Some documents could not be processed. See: docker compose logs worker")
