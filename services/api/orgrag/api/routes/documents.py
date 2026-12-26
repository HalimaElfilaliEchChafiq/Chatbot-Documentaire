"""The document library: upload, status, preview, scope changes and deletion."""

import asyncio
import hashlib
import json
from collections.abc import AsyncIterator
from pathlib import Path, PurePath
from typing import Annotated, Any
from uuid import UUID, uuid4

import asyncpg
from fastapi import APIRouter, File, Form, UploadFile
from fastapi.responses import FileResponse, StreamingResponse

from orgrag.api.deps import IdentityDep, Services, ServicesDep, WriterDep
from orgrag.api.schemas import Created, Document, DocumentUpdate, PassageText, Scope
from orgrag.core.auth import Identity
from orgrag.core.errors import AppError, no_account, not_found
from orgrag.ingestion.antivirus import is_infected
from orgrag.ingestion.files import (
    MEGABYTE,
    FileType,
    clean_filename,
    detect_type,
    size_limit,
    stored_name,
    unsupported,
)

router = APIRouter(prefix="/v1/documents", tags=["documents"])

SELECT = """
select d.id, d.title, d.filename, d.scope::text, d.media_type, d.size_bytes, d.status::text, d.stage, d.progress,
       d.error, d.page_count, d.duration_s, d.created_at, d.owner_id, p.full_name as owner_name, d.access_reason,
       d.owner_id = app.current_person() and not app.is_viewing_as() as can_edit,
       not app.is_viewing_as() and (d.owner_id = app.current_person() or d.scope = 'team') as can_delete
from app.accessible_documents d join app.people p on p.id = d.owner_id
"""
STATUS_POLL_SECONDS = 0.7
STATUS_STREAM_SECONDS = 600
OPENING_RECORD_MINUTES = 10


@router.get("")
async def list_documents(identity: IdentityDep, services: ServicesDep) -> list[Document]:
    """List every document the caller may open."""
    async with services.database.session(identity) as connection:
        rows = await connection.fetch(f"{SELECT} order by d.created_at desc, d.id")
    return [Document(**dict(row)) for row in rows]


@router.get("/events")
async def stream_status(identity: IdentityDep, services: ServicesDep) -> StreamingResponse:
    """Stream ingestion progress of the caller's documents until nothing is being processed."""

    async def events() -> AsyncIterator[str]:
        previous: dict[str, Any] = {}
        for _ in range(int(STATUS_STREAM_SECONDS / STATUS_POLL_SECONDS)):
            async with services.database.session(identity) as connection:
                rows = await connection.fetch(
                    """select id, status::text, stage, progress, error from app.accessible_documents
                       where status in ('queued', 'processing') or ready_at > now() - interval '10 seconds'
                          or (status = 'failed' and owner_id = app.current_person())"""
                )
            for row in rows:
                state = {**dict(row), "id": str(row["id"])}
                if previous.get(state["id"]) != state:
                    previous[state["id"]] = state
                    yield f"event: status\ndata: {json.dumps(state)}\n\n"
            if not any(row["status"] in {"queued", "processing"} for row in rows):
                break
            await asyncio.sleep(STATUS_POLL_SECONDS)
        yield "event: end\ndata: {}\n\n"

    return StreamingResponse(events(), media_type="text/event-stream", headers={"Cache-Control": "no-store"})


async def _receive(services: Services, file: UploadFile, target: Path) -> tuple[FileType, int, str]:
    """Check an upload while copying it, and return its type, size and checksum."""
    settings = services.settings
    file_type = await asyncio.to_thread(detect_type, file.file, file.filename or "")
    if file_type is None:
        raise unsupported()
    limit = size_limit(file_type.family, settings.max_document_mb, settings.max_media_mb)
    await file.seek(0)
    digest, size = hashlib.sha256(), 0
    with target.open("wb") as output:
        while block := await file.read(MEGABYTE):
            size += len(block)
            if size > limit:
                raise AppError(413, "too_large", f"This file is larger than {limit // MEGABYTE} MB.")
            digest.update(block)
            await asyncio.to_thread(output.write, block)
    if settings.clamav_host and await is_infected(target, settings.clamav_host):
        raise AppError(422, "infected", "The virus scanner rejected this file.")
    return file_type, size, digest.hexdigest()


async def _insert(services: Services, identity: Identity, values: dict[str, Any]) -> None:
    async with services.database.session(identity) as connection:
        try:
            await connection.execute(
                """insert into app.documents (id, owner_id, title, filename, scope, media_type, size_bytes, sha256)
                   values ($1, app.current_person(), $2, $3, $4::text::app.document_scope, $5, $6, $7)""",
                *values.values(),
            )
        except asyncpg.UniqueViolationError as error:
            message = "You already uploaded this file with the same access level."
            raise AppError(409, "duplicate", message) from error
        await connection.execute(
            "select app.record_audit('document.uploaded', 'document', $1, $2)",
            str(values["id"]), {"scope": values["scope"], "media_type": values["media_type"]},
        )  # fmt: skip


@router.post("", status_code=201)
async def upload_document(
    identity: WriterDep,
    services: ServicesDep,
    file: Annotated[UploadFile, File()],
    scope: Annotated[Scope, Form()] = "personal",
    title: Annotated[str, Form(max_length=200)] = "",
) -> Created:
    """Store a file and queue it for processing."""
    services.upload_limit.check(str(identity.subject))
    async with services.database.session(identity) as connection:
        if await connection.fetchval("select app.signed_in_person()") is None:
            raise no_account()
    document_id = uuid4()
    filename = clean_filename(file.filename)
    folder = services.settings.files_dir / str(document_id)
    folder.mkdir(parents=True)
    path = folder / "incoming"
    try:
        file_type, size, checksum = await _receive(services, file, path)
        path = path.rename(folder / stored_name(file_type.media_type))
        await _insert(services, identity, {
            "id": document_id, "title": title.strip() or PurePath(filename).stem.replace("_", " ")[:200],
            "filename": filename, "scope": scope, "media_type": file_type.media_type, "size": size,
            "sha256": checksum,
        })  # fmt: skip
    except BaseException:
        path.unlink(missing_ok=True)
        folder.rmdir()
        raise
    return Created(id=document_id)


def audited(row: asyncpg.Record) -> dict[str, str]:
    """Describe a document in the audit trail. Titles stay out, because administrators may not be able to open it."""
    return {"scope": row["scope"], "owner_id": str(row["owner_id"])}


async def _load(services: Services, identity: Identity, document_id: UUID, *, opened: bool = False) -> Document:
    async with services.database.session(identity) as connection:
        row = await connection.fetchrow(f"{SELECT} where d.id = $1", document_id)
        if row is not None and opened:
            await connection.execute(
                "select app.record_audit_once('document.opened', 'document', $1, $2, $3)",
                str(document_id), OPENING_RECORD_MINUTES, audited(row),
            )  # fmt: skip
    if row is None:
        raise not_found("Document")
    return Document(**dict(row))


@router.get("/{document_id}")
async def read_document(document_id: UUID, identity: IdentityDep, services: ServicesDep) -> Document:
    """Return one document."""
    return await _load(services, identity, document_id)


@router.get("/{document_id}/file")
async def read_file(document_id: UUID, identity: IdentityDep, services: ServicesDep) -> FileResponse:
    """Serve the original file, with range requests for media players."""
    document = await _load(services, identity, document_id, opened=True)
    path = services.settings.files_dir / str(document_id) / stored_name(document.media_type)
    if not path.is_file():
        raise not_found("File")
    headers = {
        "Content-Security-Policy": "sandbox; default-src 'none'",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
    }
    return FileResponse(
        path, media_type=document.media_type, filename=document.filename, content_disposition_type="inline",
        headers=headers,
    )  # fmt: skip


@router.get("/{document_id}/passages")
async def read_passages(document_id: UUID, identity: IdentityDep, services: ServicesDep) -> list[PassageText]:
    """Return the extracted text in reading order."""
    await _load(services, identity, document_id, opened=True)
    async with services.database.session(identity) as connection:
        rows = await connection.fetch(
            """select id, ordinal, content, section, page_start as page, t_start, t_end
               from app.chunks where document_id = $1 order by ordinal""",
            document_id,
        )
    return [PassageText(**dict(row)) for row in rows]


@router.patch("/{document_id}")
async def update_document(
    document_id: UUID, body: DocumentUpdate, identity: WriterDep, services: ServicesDep
) -> Document:
    """Rename a document or change who can open it. Owners only."""
    async with services.database.session(identity) as connection:
        changed = await connection.fetchrow(
            """update app.documents set title = coalesce($2, title),
               scope = coalesce($3::text::app.document_scope, scope) where id = $1
               returning scope::text, owner_id""",
            document_id, body.title, body.scope,
        )  # fmt: skip
        if changed is None:
            raise not_found("Document")
        await connection.execute(
            "select app.record_audit('document.changed', 'document', $1, $2)",
            str(document_id), {**audited(changed), "fields": sorted(body.model_dump(exclude_none=True))},
        )  # fmt: skip
    return await _load(services, identity, document_id)


@router.post("/{document_id}/retry", status_code=204)
async def retry_document(document_id: UUID, identity: WriterDep, services: ServicesDep) -> None:
    """Queue a failed document again."""
    async with services.database.session(identity) as connection:
        try:
            await connection.execute("select app.retry_ingestion($1)", document_id)
        except asyncpg.NoDataFoundError as error:
            raise not_found("Failed document") from error


@router.delete("/{document_id}", status_code=204)
async def delete_document(document_id: UUID, identity: WriterDep, services: ServicesDep) -> None:
    """Delete a document. The worker removes the file afterwards."""
    async with services.database.session(identity) as connection:
        deleted = await connection.fetchrow(
            "delete from app.documents where id = $1 returning scope::text, owner_id", document_id
        )
        if deleted is None:
            raise not_found("Document")
        await connection.execute(
            "select app.record_audit('document.deleted', 'document', $1, $2)", str(document_id), audited(deleted)
        )
