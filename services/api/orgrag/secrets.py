"""Generates the installation's secrets once. Nothing secret ships with the repository."""

import base64
import json
import secrets
import sys
import time
from pathlib import Path

import jwt
from cryptography.hazmat.primitives.asymmetric import ec

SERVICE_TOKEN_YEARS = 10
SECONDS_PER_YEAR = 31_536_000
PASSWORDS = ("db_admin_password", "db_auth_password", "db_api_password", "db_worker_password")
# Each service mounts only its own folder, so the API can never read the token that administers accounts.
READERS = {
    "db": PASSWORDS,
    "auth": ("db_auth_password", "jwt_keys", "jwt_secret"),
    "api": ("db_api_password",),
    "worker": ("db_worker_password", "service_token"),
    "admin": ("db_admin_password", "service_token"),
}
P256_BYTES = 32


def _encode(number: int) -> str:
    return base64.urlsafe_b64encode(number.to_bytes(P256_BYTES, "big")).rstrip(b"=").decode()


def generate(directory: Path) -> bool:
    """Write all secrets unless a complete set exists. Returns whether files were written."""
    marker = directory / "complete"
    if marker.exists():
        return False
    files = {name: secrets.token_urlsafe(24) for name in PASSWORDS}

    key = ec.generate_private_key(ec.SECP256R1())
    private, public = key.private_numbers(), key.public_key().public_numbers()
    key_id = secrets.token_hex(8)
    jwk = {
        "kty": "EC", "crv": "P-256", "alg": "ES256", "use": "sig", "kid": key_id,
        "key_ops": ["sign", "verify"],
        "x": _encode(public.x), "y": _encode(public.y), "d": _encode(private.private_value),
    }  # fmt: skip
    files["jwt_keys"] = json.dumps([jwk])
    files["jwt_secret"] = secrets.token_urlsafe(48)
    now = int(time.time())
    service_claims = {
        "role": "service_role", "aud": "authenticated", "iss": "orgrag",
        "iat": now, "exp": now + SERVICE_TOKEN_YEARS * SECONDS_PER_YEAR,
    }  # fmt: skip
    files["service_token"] = jwt.encode(service_claims, key, algorithm="ES256", headers={"kid": key_id})
    for reader, names in READERS.items():
        folder = directory / reader
        folder.mkdir(parents=True, exist_ok=True)
        for name in names:
            (folder / name).write_text(files[name], encoding="utf-8", newline="")
    marker.touch()
    return True


def main() -> None:
    """Command-line entry point: orgrag-secrets [directory]."""
    directory = Path(sys.argv[1] if len(sys.argv) > 1 else "/secrets")
    created = generate(directory)
    sys.stdout.write(f"secrets {'created' if created else 'already present'} in {directory}\n")
