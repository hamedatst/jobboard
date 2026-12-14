"""Password hashing and HS256 JWT access-token utilities."""

import base64
import hashlib
import hmac
import json
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime

SCRYPT_N = 16384
SCRYPT_R = 8
SCRYPT_P = 1
SCRYPT_DKLEN = 32
SCRYPT_MAXMEM = 32 * 1024 * 1024
SALT_BYTES = 16

JWT_HEADER_JSON = json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode("utf-8")


class TokenError(Exception):
    """Raised when an access token is malformed, invalid, or expired."""


@dataclass(frozen=True, slots=True)
class TokenPayload:
    """Verified claims extracted from an access token."""

    user_id: int
    role: str
    issued_at: int
    expires_at: int


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    try:
        return base64.urlsafe_b64decode(f"{data}{padding}".encode("ascii"))
    except (ValueError, UnicodeEncodeError) as exc:
        raise TokenError("Malformed base64url encoding.") from exc


def hash_password(password: str) -> str:
    """Hash a plaintext password with scrypt and a per-password random salt."""
    salt = secrets.token_bytes(SALT_BYTES)
    derived_key = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=SCRYPT_N,
        r=SCRYPT_R,
        p=SCRYPT_P,
        maxmem=SCRYPT_MAXMEM,
        dklen=SCRYPT_DKLEN,
    )
    salt_b64 = base64.b64encode(salt).decode("ascii")
    key_b64 = base64.b64encode(derived_key).decode("ascii")
    return f"scrypt${SCRYPT_N}${SCRYPT_R}${SCRYPT_P}${salt_b64}${key_b64}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a plaintext password against a stored scrypt hash in constant time."""
    parts = stored_hash.split("$")
    if len(parts) != 6 or parts[0] != "scrypt":
        return False

    try:
        n_param = int(parts[1])
        r_param = int(parts[2])
        p_param = int(parts[3])
        if n_param <= 0 or r_param <= 0 or p_param <= 0:
            return False
        salt = base64.b64decode(parts[4].encode("ascii"), validate=True)
        expected_key = base64.b64decode(parts[5].encode("ascii"), validate=True)
        if not salt or not expected_key:
            return False
    except (ValueError, UnicodeEncodeError):
        return False

    try:
        derived_key = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt,
            n=n_param,
            r=r_param,
            p=p_param,
            maxmem=SCRYPT_MAXMEM,
            dklen=len(expected_key),
        )
    except ValueError:
        return False

    return hmac.compare_digest(derived_key, expected_key)


def create_access_token(
    *,
    user_id: int,
    role: str,
    secret_key: str,
    expires_minutes: int,
    now: datetime | None = None,
) -> tuple[str, int]:
    """Create a signed HS256 JWT access token and return (token, expires_in_seconds)."""
    issued_dt = now or datetime.now(UTC)
    issued_at = int(issued_dt.timestamp())
    expires_in = max(1, expires_minutes) * 60
    expires_at = issued_at + expires_in

    payload = {
        "sub": str(user_id),
        "role": role,
        "iat": issued_at,
        "exp": expires_at,
    }
    header_b64 = _b64url_encode(JWT_HEADER_JSON)
    payload_b64 = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")

    signature = hmac.new(
        secret_key.encode("utf-8"),
        signing_input,
        hashlib.sha256,
    ).digest()
    signature_b64 = _b64url_encode(signature)
    return f"{header_b64}.{payload_b64}.{signature_b64}", expires_in


def decode_access_token(
    token: str,
    *,
    secret_key: str,
    now: datetime | None = None,
) -> TokenPayload:
    """Verify an HS256 JWT access token and return its claims."""
    parts = token.split(".")
    if len(parts) != 3 or not all(parts):
        raise TokenError("Malformed access token.")

    header_b64, payload_b64, signature_b64 = parts

    try:
        header = json.loads(_b64url_decode(header_b64).decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise TokenError("Invalid token header.") from exc

    if not isinstance(header, dict) or header.get("alg") != "HS256" or header.get("typ") != "JWT":
        raise TokenError("Unsupported token header.")

    signing_input = f"{header_b64}.{payload_b64}".encode("ascii")
    expected_signature = hmac.new(
        secret_key.encode("utf-8"),
        signing_input,
        hashlib.sha256,
    ).digest()
    actual_signature = _b64url_decode(signature_b64)
    if not hmac.compare_digest(actual_signature, expected_signature):
        raise TokenError("Invalid token signature.")

    try:
        payload = json.loads(_b64url_decode(payload_b64).decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise TokenError("Invalid token payload.") from exc

    if not isinstance(payload, dict):
        raise TokenError("Invalid token payload.")

    sub = payload.get("sub")
    role = payload.get("role")
    issued_at = payload.get("iat")
    expires_at = payload.get("exp")

    if (
        not isinstance(sub, str)
        or not isinstance(role, str)
        or not role
        or not isinstance(issued_at, int)
        or isinstance(issued_at, bool)
        or not isinstance(expires_at, int)
        or isinstance(expires_at, bool)
    ):
        raise TokenError("Missing or invalid token claims.")

    try:
        user_id = int(sub)
    except ValueError as exc:
        raise TokenError("Invalid subject claim.") from exc

    if user_id <= 0:
        raise TokenError("Invalid subject claim.")

    current_ts = int((now or datetime.now(UTC)).timestamp())
    if current_ts >= expires_at:
        raise TokenError("Access token has expired.")

    return TokenPayload(
        user_id=user_id,
        role=role,
        issued_at=issued_at,
        expires_at=expires_at,
    )
