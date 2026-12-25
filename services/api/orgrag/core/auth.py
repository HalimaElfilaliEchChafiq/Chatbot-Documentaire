"""Verification of Supabase Auth access tokens."""

import asyncio
import time
from dataclasses import dataclass
from uuid import UUID

import httpx
import jwt

from orgrag.core.config import Settings
from orgrag.core.errors import AppError

KEY_CACHE_SECONDS = 600
KEY_REFRESH_COOLDOWN_SECONDS = 10


@dataclass(frozen=True)
class Identity:
    """A verified caller. The subject comes from the token and from nowhere else."""

    subject: UUID
    view_as: UUID | None = None


class TokenVerifier:
    """Checks signature, issuer, audience and expiry against the published key set."""

    def __init__(self, settings: Settings, http: httpx.AsyncClient) -> None:
        self._settings = settings
        self._http = http
        self._keys: dict[str, jwt.PyJWK] = {}
        self._fetched_at = float("-inf")
        self._lock = asyncio.Lock()

    async def _key(self, key_id: str) -> jwt.PyJWK:
        async with self._lock:
            age = time.monotonic() - self._fetched_at
            unknown = key_id not in self._keys and age > KEY_REFRESH_COOLDOWN_SECONDS
            if unknown or age > KEY_CACHE_SECONDS:
                response = await self._http.get(f"{self._settings.auth_url}/.well-known/jwks.json")
                response.raise_for_status()
                self._keys = {key["kid"]: jwt.PyJWK(key) for key in response.json()["keys"]}
                self._fetched_at = time.monotonic()
        if key_id not in self._keys:
            raise jwt.InvalidKeyError("unknown signing key")
        return self._keys[key_id]

    async def verify(self, token: str) -> UUID:
        """Return the subject of a valid token, or raise a 401 error."""
        try:
            key = await self._key(str(jwt.get_unverified_header(token).get("kid", "")))
            claims = jwt.decode(
                token,
                key,
                algorithms=["ES256"],
                audience=self._settings.auth_audience,
                issuer=self._settings.auth_issuer,
                options={"require": ["exp", "sub", "aud", "iss"]},
            )
            return UUID(claims["sub"])
        except (jwt.PyJWTError, ValueError) as error:
            raise AppError(401, "unauthenticated", "Sign in to continue.") from error
