"""Unit tests of password hashing (identity.passwords) and rehashing on login."""

from argon2 import PasswordHasher as Argon2Hasher
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from identity.passwords import PasswordHasher
from tests.support import DEFAULT_PASSWORD, Accounts

hasher = PasswordHasher()


def test_hash_is_salted_argon2id_and_never_the_plaintext() -> None:
    first, second = hasher.hash(DEFAULT_PASSWORD), hasher.hash(DEFAULT_PASSWORD)

    assert first.startswith("$argon2id$")
    assert DEFAULT_PASSWORD not in first
    assert first != second


def test_verify_accepts_only_the_original_password() -> None:
    stored = hasher.hash(DEFAULT_PASSWORD)

    assert hasher.verify(stored, DEFAULT_PASSWORD)
    assert not hasher.verify(stored, DEFAULT_PASSWORD + "!")


def test_verify_rejects_a_malformed_hash() -> None:
    assert not hasher.verify("not-a-hash", DEFAULT_PASSWORD)


def test_fresh_hashes_do_not_need_rehashing() -> None:
    assert not hasher.needs_rehash(hasher.hash(DEFAULT_PASSWORD))


def test_hash_with_outdated_parameters_is_upgraded_on_successful_login(
    client: TestClient, accounts: Accounts, engine: Engine
) -> None:
    accounts.register("candidate@example.com")
    weak_hash = Argon2Hasher(time_cost=1, memory_cost=8192, parallelism=1).hash(DEFAULT_PASSWORD)
    with engine.begin() as connection:
        connection.execute(text("UPDATE users SET password_hash = :h"), {"h": weak_hash})

    accounts.login("candidate@example.com")

    with engine.connect() as connection:
        upgraded = connection.execute(text("SELECT password_hash FROM users")).scalar_one()
    assert upgraded != weak_hash
    assert not hasher.needs_rehash(upgraded)
    assert hasher.verify(upgraded, DEFAULT_PASSWORD)
