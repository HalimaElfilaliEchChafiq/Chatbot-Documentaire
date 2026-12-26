"""Shared dependencies of the route handlers."""

from typing import Annotated
from uuid import UUID

from fastapi import Depends, Header, Request

from orgrag.core.auth import Identity, TokenVerifier
from orgrag.core.config import Settings
from orgrag.core.db import Database
from orgrag.core.errors import AppError
from orgrag.core.ratelimit import RateLimiter
from orgrag.generation.answer import Answerer


class Services:
    """Long-lived objects created at start-up."""

    def __init__(self, settings: Settings, database: Database, verifier: TokenVerifier, answerer: Answerer) -> None:
        self.settings = settings
        self.database = database
        self.verifier = verifier
        self.answerer = answerer
        self.chat_limit = RateLimiter(settings.chat_per_minute)
        self.upload_limit = RateLimiter(settings.uploads_per_minute)


def get_services(request: Request) -> Services:
    """Return the application's services."""
    services: Services = request.app.state.services
    return services


ServicesDep = Annotated[Services, Depends(get_services)]


def bearer_token(authorization: str | None) -> str:
    """Return the token of an Authorization header, or raise a 401 error."""
    scheme, _, token = (authorization or "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise AppError(401, "unauthenticated", "Sign in to continue.")
    return token


async def get_identity(
    services: ServicesDep,
    authorization: Annotated[str | None, Header()] = None,
    x_view_as: Annotated[UUID | None, Header()] = None,
) -> Identity:
    """Verify the bearer token. The database decides whether viewing as another person is allowed."""
    return Identity(await services.verifier.verify(bearer_token(authorization)), x_view_as)


IdentityDep = Annotated[Identity, Depends(get_identity)]


def get_writer(identity: IdentityDep) -> Identity:
    """Reject changes while viewing as another person."""
    if identity.view_as is not None:
        raise AppError(403, "read_only", "You are viewing as another person. Exit that view to make changes.")
    return identity


WriterDep = Annotated[Identity, Depends(get_writer)]
