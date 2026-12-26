"""Database access that always runs with the caller's rights."""

from __future__ import annotations

import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Literal

import asyncpg

from orgrag.core.auth import Identity
from orgrag.core.config import Settings

type Connection = asyncpg.pool.PoolConnectionProxy[asyncpg.Record]

VIEW_AS_RECORD_MINUTES = 30
ASSUME_IDENTITY = """
select set_config('request.jwt.claims', $1, true),
       set_config('app.view_as', $2, true),
       set_config('role', 'authenticated', true)
"""


async def _prepare(connection: asyncpg.Connection[asyncpg.Record]) -> None:
    for kind in ("json", "jsonb"):
        await connection.set_type_codec(kind, encoder=json.dumps, decoder=json.loads, schema="pg_catalog")


class Database:
    """A connection pool for one login role."""

    def __init__(self, pool: asyncpg.Pool[asyncpg.Record]) -> None:
        self._pool = pool

    @classmethod
    async def connect(cls, settings: Settings, role: Literal["api", "worker"]) -> Database:
        """Open the pool."""
        pool = await asyncpg.create_pool(
            settings.dsn(role), min_size=1, max_size=settings.db_pool_size, init=_prepare, command_timeout=30
        )
        return cls(pool)

    async def close(self) -> None:
        """Close every connection."""
        await self._pool.close()

    @asynccontextmanager
    async def session(self, identity: Identity) -> AsyncIterator[Connection]:
        """Open a transaction in which row-level security sees this caller.

        The settings are local to the transaction, so a pooled connection never keeps an identity.
        """
        claims = json.dumps({"sub": str(identity.subject), "role": "authenticated"})
        async with self._pool.acquire() as connection, connection.transaction():
            await connection.execute(ASSUME_IDENTITY, claims, str(identity.view_as or ""))
            if identity.view_as is not None:
                await connection.execute(
                    "select app.record_audit_once('view_as.used', 'person', $1, $2)",
                    str(identity.view_as), VIEW_AS_RECORD_MINUTES,
                )  # fmt: skip
            yield connection

    @asynccontextmanager
    async def system(self) -> AsyncIterator[Connection]:
        """Open a transaction with the login role's own rights. Used by the worker and health checks."""
        async with self._pool.acquire() as connection, connection.transaction():
            yield connection


def vector_literal(vector: list[float]) -> str:
    """Render a vector in the text format of pgvector."""
    return "[" + ",".join(f"{value:.7g}" for value in vector) + "]"
