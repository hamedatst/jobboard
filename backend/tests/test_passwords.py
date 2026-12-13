"""Tests for password hashing."""

from argon2 import PasswordHasher as Argon2PasswordHasher
from argon2 import Type

from app.core.passwords import PasswordHasher
from tests.support import fast_password_hasher

PASSWORD = "s3cret-passphrase"


def test_hash_is_argon2id_and_never_contains_the_password() -> None:
    password_hash = fast_password_hasher().hash(PASSWORD)

    assert password_hash.startswith("$argon2id$")
    assert PASSWORD not in password_hash


def test_hashes_are_salted() -> None:
    hasher = fast_password_hasher()

    assert hasher.hash(PASSWORD) != hasher.hash(PASSWORD)


def test_verify_accepts_only_the_original_password() -> None:
    hasher = fast_password_hasher()
    password_hash = hasher.hash(PASSWORD)

    assert hasher.verify(password_hash, PASSWORD)
    assert not hasher.verify(password_hash, PASSWORD.upper())
    assert not hasher.verify(password_hash, "")


def test_malformed_hash_never_matches() -> None:
    assert not fast_password_hasher().verify("not-a-hash", PASSWORD)


def test_reference_verification_completes_without_a_stored_hash() -> None:
    fast_password_hasher().spend_verification_time(PASSWORD)


def test_production_hasher_uses_recommended_argon2id_parameters() -> None:
    hasher = PasswordHasher()
    reference = Argon2PasswordHasher()

    password_hash = hasher.hash(PASSWORD)

    assert password_hash.startswith(f"$argon2id$v=19$m={reference.memory_cost},t=3,p=4$")
    assert reference.type is Type.ID
    assert reference.memory_cost >= 64 * 1024
