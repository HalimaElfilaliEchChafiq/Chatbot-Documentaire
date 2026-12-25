"""Account requests, the audit trail and evaluation results."""

import asyncio
import json
from typing import Any
from uuid import UUID

import asyncpg
from fastapi import APIRouter

from orgrag.api.deps import IdentityDep, ServicesDep, WriterDep
from orgrag.api.schemas import AccessRequest, AccessRequestCreate, AuditEntry, Created, Decision
from orgrag.core.errors import AppError, not_found

router = APIRouter(prefix="/v1", tags=["administration"])

AUDIT_PAGE = 200
ADMIN_ONLY = AppError(403, "forbidden", "This page is reserved for administrators.")


@router.get("/access-requests")
async def list_requests(identity: IdentityDep, services: ServicesDep) -> list[AccessRequest]:
    """List the requests the caller made, or all requests for administrators."""
    async with services.database.session(identity) as connection:
        rows = await connection.fetch(
            """select r.id, r.email, r.full_name, r.title, r.department, r.status::text, r.decided_at, r.note,
                      r.created_at, m.full_name as manager_name, q.full_name as requested_by_name
               from app.access_requests r join app.people m on m.id = r.manager_id
               join app.people q on q.id = r.requested_by
               order by r.status = 'pending' desc, r.created_at desc"""
        )
    return [AccessRequest(**dict(row)) for row in rows]


@router.post("/access-requests", status_code=201)
async def create_request(body: AccessRequestCreate, identity: WriterDep, services: ServicesDep) -> Created:
    """Ask for an account for a new colleague in the caller's part of the organisation."""
    services.upload_limit.check(str(identity.subject))
    async with services.database.session(identity) as connection:
        try:
            request_id = await connection.fetchval(
                "select app.request_access($1, $2, $3, $4, $5)",
                body.email, body.full_name, body.title, body.department, body.manager_id,
            )  # fmt: skip
        except asyncpg.UniqueViolationError as error:
            message = "This email address already has an account or a pending request."
            raise AppError(409, "duplicate", message) from error
    return Created(id=request_id)


@router.post("/access-requests/{request_id}/decision", status_code=204)
async def decide_request(request_id: UUID, body: Decision, identity: WriterDep, services: ServicesDep) -> None:
    """Approve or reject a request. Approval sends an invitation."""
    async with services.database.session(identity) as connection:
        try:
            await connection.execute(
                "select app.decide_access_request($1, $2, $3)", request_id, body.approve, body.note
            )
        except asyncpg.NoDataFoundError as error:
            raise not_found("Pending request") from error


@router.get("/audit")
async def read_audit(identity: IdentityDep, services: ServicesDep, before: int | None = None) -> list[AuditEntry]:
    """Return the audit trail, newest first."""
    async with services.database.session(identity) as connection:
        if not await connection.fetchval("select app.is_admin()"):
            raise ADMIN_ONLY
        rows = await connection.fetch(
            """select a.id, a.at, p.full_name as actor_name, v.full_name as viewing_as_name, a.action,
                      a.target_type, a.target_id, a.detail
               from app.audit_log a left join app.people p on p.id = a.actor_id
               left join app.people v on v.id = a.viewing_as
               where $1::bigint is null or a.id < $1 order by a.id desc limit $2""",
            before, AUDIT_PAGE,
        )  # fmt: skip
    return [AuditEntry(**dict(row)) for row in rows]


@router.get("/evaluation")
async def read_evaluation(identity: IdentityDep, services: ServicesDep) -> dict[str, Any]:
    """Return the latest evaluation report."""
    async with services.database.session(identity) as connection:
        if not await connection.fetchval("select app.is_admin()"):
            raise ADMIN_ONLY
    path = services.settings.reports_dir / "rag_eval.json"
    if not path.is_file():
        raise AppError(404, "not_evaluated", "No evaluation report exists yet. Run scripts/evaluate to create one.")
    report: dict[str, Any] = json.loads(await asyncio.to_thread(path.read_text, encoding="utf-8"))
    return report
