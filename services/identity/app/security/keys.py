"""Ed25519 signing keys for access tokens, exchanged as base64-encoded raw 32-byte values."""

import base64
import binascii

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey

KEY_LENGTH = 32


class InvalidKeyError(ValueError):
    """The configured key is not a base64-encoded 32-byte Ed25519 key."""


def _decode(value: str, name: str) -> bytes:
    try:
        raw = base64.b64decode(value.strip(), validate=True)
    except (binascii.Error, ValueError) as exc:
        raise InvalidKeyError(f"{name} is not valid base64") from exc
    if len(raw) != KEY_LENGTH:
        raise InvalidKeyError(f"{name} must decode to {KEY_LENGTH} bytes")
    return raw


def load_private_key(value: str) -> Ed25519PrivateKey:
    return Ed25519PrivateKey.from_private_bytes(_decode(value, "JWT_PRIVATE_KEY"))


def load_public_key(value: str) -> Ed25519PublicKey:
    try:
        return Ed25519PublicKey.from_public_bytes(_decode(value, "JWT_PUBLIC_KEY"))
    except InvalidKeyError:
        raise
    except ValueError as exc:
        raise InvalidKeyError("JWT_PUBLIC_KEY is not a valid Ed25519 public key") from exc


def encode_private_key(key: Ed25519PrivateKey) -> str:
    raw = key.private_bytes(
        serialization.Encoding.Raw,
        serialization.PrivateFormat.Raw,
        serialization.NoEncryption(),
    )
    return base64.b64encode(raw).decode("ascii")


def encode_public_key(key: Ed25519PublicKey) -> str:
    raw = key.public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
    return base64.b64encode(raw).decode("ascii")
