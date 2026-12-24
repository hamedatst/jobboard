"""The access-token verification key: the Identity service's Ed25519 public key.

The key is exchanged as a base64-encoded raw 32-byte value (``JWT_PUBLIC_KEY``).
"""

import base64
import binascii

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

KEY_LENGTH = 32


class InvalidKeyError(ValueError):
    """The configured key is not a base64-encoded 32-byte Ed25519 public key."""


def load_public_key(value: str) -> Ed25519PublicKey:
    try:
        raw = base64.b64decode(value.strip(), validate=True)
    except (binascii.Error, ValueError) as exc:
        raise InvalidKeyError("JWT_PUBLIC_KEY is not valid base64") from exc
    if len(raw) != KEY_LENGTH:
        raise InvalidKeyError(f"JWT_PUBLIC_KEY must decode to {KEY_LENGTH} bytes")
    try:
        return Ed25519PublicKey.from_public_bytes(raw)
    except ValueError as exc:
        raise InvalidKeyError("JWT_PUBLIC_KEY is not a valid Ed25519 public key") from exc
