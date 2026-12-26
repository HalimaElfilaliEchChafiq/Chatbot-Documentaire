"""Request and response bodies. The web client's types are generated from these."""

from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field

type Scope = Literal["personal", "team", "corporate"]
type Rule = Literal["owner", "reports_to_you", "shared_from_above"]


class Body(BaseModel):
    """Base for request bodies: unknown fields are errors."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Person(BaseModel):
    """A node of the org chart."""

    id: UUID
    full_name: str
    email: str
    title: str
    department: str
    manager_id: UUID | None
    role: Literal["member", "admin"]
    is_active: bool
    invited: bool


class Me(BaseModel):
    """The signed-in person, and the person they are viewing as."""

    person: Person
    viewing_as: Person | None


class Document(BaseModel):
    """A document the caller may open."""

    id: UUID
    title: str
    filename: str
    scope: Scope
    media_type: str
    size_bytes: int
    status: Literal["queued", "processing", "ready", "failed"]
    stage: str
    progress: int
    error: str | None
    page_count: int | None
    duration_s: float | None
    created_at: datetime
    owner_id: UUID
    owner_name: str
    access_reason: Rule
    can_edit: bool
    can_delete: bool


class DocumentUpdate(Body):
    """Editable document fields."""

    title: str | None = Field(default=None, min_length=1, max_length=200)
    scope: Scope | None = None


class PassageText(BaseModel):
    """One extracted passage, for the text view and transcripts."""

    id: int
    ordinal: int
    content: str
    section: str | None
    page: int | None
    t_start: float | None
    t_end: float | None


class AccessEntry(BaseModel):
    """One document a person can open and the rule that allows it."""

    document_id: UUID
    title: str | None
    scope: Scope
    granted_by: UUID
    granted_by_name: str
    rule: Rule
    media_type: str


class PersonUpdate(Body):
    """Administrator changes to a person."""

    manager_id: UUID | None = None
    role: Literal["member", "admin"] | None = None
    is_active: bool | None = None


class Question(Body):
    """A chat message."""

    question: str = Field(min_length=2, max_length=1000)
    conversation_id: UUID | None = None


class Suggestion(BaseModel):
    """A question that one of the caller's documents answers."""

    document_id: UUID
    title: str
    scope: Scope
    topic: str
    question: str


class Conversation(BaseModel):
    """A chat in the sidebar."""

    id: UUID
    title: str
    updated_at: datetime


class ChatMessage(BaseModel):
    """A stored message."""

    id: int
    role: Literal["user", "assistant"]
    content: str
    outcome: Literal["answered", "refused", "stopped", "failed"] | None
    citations: list[dict[str, Any]]
    timings: dict[str, float]
    created_at: datetime


class AccessRequestCreate(Body):
    """A manager's request to add a colleague."""

    email: EmailStr
    full_name: str = Field(min_length=1, max_length=120)
    title: str = Field(min_length=1, max_length=120)
    department: str = Field(min_length=1, max_length=80)
    manager_id: UUID


class AccessRequest(BaseModel):
    """A request with its state."""

    id: UUID
    email: str
    full_name: str
    title: str
    department: str
    manager_id: UUID
    manager_name: str
    requested_by_name: str
    status: Literal["pending", "approved", "rejected"]
    decided_at: datetime | None
    note: str | None
    created_at: datetime


class Decision(Body):
    """An administrator's decision."""

    approve: bool
    note: str | None = Field(default=None, max_length=500)


class AuditEntry(BaseModel):
    """One line of the audit trail."""

    id: int
    at: datetime
    actor_name: str | None
    viewing_as_name: str | None
    action: str
    target_type: str | None
    target_id: str | None
    detail: dict[str, Any]


class Created(BaseModel):
    """The id of a new object."""

    id: UUID


class ErrorBody(BaseModel):
    """The shape of every error."""

    code: str
    message: str
