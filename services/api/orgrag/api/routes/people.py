"""The signed-in person, the org chart and the access explorer."""

from uuid import UUID

from fastapi import APIRouter

from orgrag.api.deps import IdentityDep, ServicesDep, WriterDep
from orgrag.api.schemas import AccessEntry, Me, Person, PersonUpdate
from orgrag.core.errors import AppError, no_account, not_found

router = APIRouter(prefix="/v1", tags=["people"])

PERSON = """
select id, full_name, email, title, department, manager_id, role::text, is_active,
       auth_user_id is null as invited
from app.people
"""


@router.get("/me")
async def read_me(identity: IdentityDep, services: ServicesDep) -> Me:
    """Return the caller, and the person they are viewing as."""
    async with services.database.session(identity) as connection:
        ids = await connection.fetchrow("select app.signed_in_person() as signed_in, app.current_person() as current")
        if ids is None or ids["signed_in"] is None:
            raise no_account()
        current = await connection.fetchrow(f"{PERSON} where id = $1", ids["current"])
    if identity.view_as is None:
        return Me(person=Person(**dict(current or {})), viewing_as=None)
    async with services.database.session(type(identity)(identity.subject)) as connection:
        person = await connection.fetchrow(f"{PERSON} where id = $1", ids["signed_in"])
    return Me(person=Person(**dict(person or {})), viewing_as=Person(**dict(current or {})))


@router.get("/people")
async def list_people(identity: IdentityDep, services: ServicesDep) -> list[Person]:
    """List the part of the org chart the caller may see."""
    async with services.database.session(identity) as connection:
        rows = await connection.fetch(f"{PERSON} order by path")
    return [Person(**dict(row)) for row in rows]


@router.get("/people/{person_id}/access")
async def explain_access(person_id: UUID, identity: IdentityDep, services: ServicesDep) -> list[AccessEntry]:
    """List what a person can open, and which node of the org chart grants it."""
    async with services.database.session(identity) as connection:
        rows = await connection.fetch(
            """select document_id, title, scope::text, granted_by, granted_by_name, rule, media_type
               from app.explain_access($1)""",
            person_id,
        )
    return [AccessEntry(**dict(row)) for row in rows]


@router.patch("/people/{person_id}", status_code=204)
async def update_person(person_id: UUID, body: PersonUpdate, identity: WriterDep, services: ServicesDep) -> None:
    """Move a person, change their role or deactivate them. Administrators only, enforced by the database."""
    async with services.database.session(identity) as connection:
        if not await connection.fetchval("select app.is_admin()"):
            raise AppError(403, "forbidden", "Only administrators can change the org chart.")
        if not await connection.fetchval("select exists (select 1 from app.people where id = $1)", person_id):
            raise not_found("Person")
        if body.manager_id is not None:
            await connection.execute("select app.move_person($1, $2)", person_id, body.manager_id)
        if body.role is not None:
            await connection.execute("select app.set_person_role($1, $2::text::app.person_role)", person_id, body.role)
        if body.is_active is not None:
            await connection.execute("select app.set_person_active($1, $2)", person_id, body.is_active)


@router.post("/people/{person_id}/invitation", status_code=204)
async def resend_invitation(person_id: UUID, identity: WriterDep, services: ServicesDep) -> None:
    """Send the invitation again. Administrators only, enforced by the database."""
    async with services.database.session(identity) as connection:
        await connection.execute("select app.resend_invitation($1)", person_id)
