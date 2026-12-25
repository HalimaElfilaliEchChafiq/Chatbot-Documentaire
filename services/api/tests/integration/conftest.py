"""A real database in a throwaway container, a real token issuer, and the real application."""

import json
import subprocess
import time
import uuid
from collections.abc import AsyncIterator, Callable, Iterator
from pathlib import Path

import asyncpg
import httpx
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi import FastAPI

from orgrag import secrets as secret_files
from orgrag.api.deps import Services
from orgrag.api.main import create_app
from orgrag.core.auth import TokenVerifier
from orgrag.core.config import Settings
from orgrag.core.db import Database
from orgrag.generation.answer import Answerer
from orgrag.generation.llm import create_model
from orgrag.retrieval.embedding import Embedder
from orgrag.retrieval.rerank import Reranker
from orgrag.retrieval.search import Retriever
from orgrag.worker import Worker

ROOT = Path(__file__).parents[4]
ISSUER = "http://issuer.test"
CHART = {"ceo": None, "ana": "ceo", "ben": "ceo", "ada": "ana", "bob": "ben", "admin": "ben"}

type Headers = Callable[..., dict[str, str]]


def person(name: str) -> uuid.UUID:
    return uuid.uuid5(uuid.NAMESPACE_DNS, name)


def account(name: str) -> uuid.UUID:
    return uuid.uuid5(uuid.NAMESPACE_URL, name)


def docker(*arguments: str) -> str:
    return subprocess.run(["docker", *arguments], check=True, capture_output=True, text=True).stdout.strip()


@pytest.fixture(scope="session")
def secrets_dir(tmp_path_factory: pytest.TempPathFactory) -> Path:
    directory = tmp_path_factory.mktemp("secrets")
    assert secret_files.generate(directory)
    assert not secret_files.generate(directory)
    return directory


@pytest.fixture(scope="session")
def database_port(secrets_dir: Path) -> Iterator[int]:
    docker("build", "-q", "--target", "test", "-t", "orgrag-db:test", str(ROOT / "db"))
    name = f"orgrag-api-test-{uuid.uuid4().hex[:8]}"
    docker(
        "run", "-d", "--rm", "--name", name, "-p", "127.0.0.1::5432", "--tmpfs", "/var/lib/postgresql/data",
        "-v", f"{secrets_dir / 'db'}:/secrets:ro", "-e", "POSTGRES_PASSWORD_FILE=/secrets/db_admin_password",
        "orgrag-db:test", "postgres", "-c", "shared_preload_libraries=vector,pg_textsearch", "-c", "fsync=off",
    )  # fmt: skip
    try:
        for _ in range(120):
            probe = ["docker", "exec", name, "pg_isready", "-q", "-h", "127.0.0.1", "-U", "postgres"]
            if subprocess.run(probe, check=False).returncode == 0:
                break
            time.sleep(0.25)
        docker("exec", "-e", "PGHOST=127.0.0.1", "-e", "MIGRATE_DATABASES=postgres orgrag_eval", name, "migrate")
        yield int(docker("port", name, "5432").rsplit(":", 1)[1])
    finally:
        docker("rm", "-f", name)


@pytest.fixture(scope="session")
def settings(secrets_dir: Path, database_port: int, tmp_path_factory: pytest.TempPathFactory) -> Settings:
    return Settings(
        db_host="127.0.0.1", db_port=database_port, secrets_dir=secrets_dir / "api", auth_url="http://auth.test",
        auth_issuer=ISSUER, files_dir=tmp_path_factory.mktemp("files"), reports_dir=tmp_path_factory.mktemp("reports"),
        llm_provider="extractive", embed_provider="hashing", rerank_enabled=False, device="cpu",
        chat_per_minute=1000, uploads_per_minute=1000, max_document_mb=1,
    )  # fmt: skip


@pytest.fixture(scope="session")
async def admin_db(settings: Settings, secrets_dir: Path) -> AsyncIterator["asyncpg.Connection[asyncpg.Record]"]:
    connection = await asyncpg.connect(
        host=settings.db_host, port=settings.db_port, user="postgres", database="postgres",
        password=(secrets_dir / "admin" / "db_admin_password").read_text(),
    )  # fmt: skip
    for name, manager in CHART.items():
        await connection.execute(
            """insert into app.people (id, auth_user_id, email, full_name, title, department, manager_id, path, role)
               values ($1, $2, $3, $4, 'Role', 'Dept', $5, '', $6::text::app.person_role)""",
            person(name), account(name), f"{name}@example.test", name.title(),
            person(manager) if manager else None, "admin" if name == "admin" else "member",
        )  # fmt: skip
    yield connection
    await connection.close()


@pytest.fixture(scope="session")
def signing_key(secrets_dir: Path) -> dict[str, str]:
    key: dict[str, str] = json.loads((secrets_dir / "auth" / "jwt_keys").read_text())[0]
    return key


@pytest.fixture(scope="session")
def invitations() -> list[httpx.Request]:
    return []


@pytest.fixture(scope="session")
def auth_http(signing_key: dict[str, str], invitations: list[httpx.Request]) -> httpx.AsyncClient:
    """Stands in for Supabase Auth: publishes the key set and accepts invitations."""

    def respond(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/invite":
            invitations.append(request)
            return httpx.Response(200, json={"id": str(uuid.uuid4())})
        public = {name: value for name, value in signing_key.items() if name not in {"d", "key_ops"}}
        return httpx.Response(200, json={"keys": [public]})

    return httpx.AsyncClient(transport=httpx.MockTransport(respond))


@pytest.fixture(scope="session")
async def app(settings: Settings, admin_db: object, auth_http: httpx.AsyncClient) -> AsyncIterator[FastAPI]:
    del admin_db
    application = create_app(settings)
    database = await Database.connect(settings, "api")
    retriever = Retriever(settings, database, Embedder(settings, auth_http), Reranker(settings))
    answerer = Answerer(settings, retriever, create_model(settings, auth_http))
    application.state.services = Services(settings, database, TokenVerifier(settings, auth_http), answerer)
    yield application
    await database.close()


@pytest.fixture(scope="session")
async def client(app: FastAPI) -> AsyncIterator[httpx.AsyncClient]:
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app), base_url="http://api.test") as http:
        yield http


@pytest.fixture(scope="session")
async def worker(
    settings: Settings, secrets_dir: Path, admin_db: object, auth_http: httpx.AsyncClient
) -> AsyncIterator[Worker]:
    del admin_db
    settings = settings.model_copy(update={"secrets_dir": secrets_dir / "worker"})
    database = await Database.connect(settings, "worker")
    yield Worker(settings, database, auth_http)
    await database.close()


@pytest.fixture(scope="session")
def sign(signing_key: dict[str, str]) -> Callable[..., str]:
    def build(name: str, *, key: object = None, **overrides: object) -> str:
        claims = {
            "sub": str(account(name)), "aud": "authenticated", "iss": ISSUER, "exp": int(time.time()) + 600,
        } | overrides  # fmt: skip
        secret = key or jwt.PyJWK(signing_key).key
        return jwt.encode(claims, secret, algorithm="ES256", headers={"kid": signing_key["kid"]})  # type: ignore[arg-type]

    return build


@pytest.fixture(scope="session")
def as_(sign: Callable[..., str]) -> Headers:
    def headers(name: str, view_as: str | None = None) -> dict[str, str]:
        extra = {"X-View-As": str(person(view_as))} if view_as else {}
        return {"Authorization": f"Bearer {sign(name)}"} | extra

    return headers


@pytest.fixture(scope="session")
def foreign_key() -> ec.EllipticCurvePrivateKey:
    return ec.generate_private_key(ec.SECP256R1())
