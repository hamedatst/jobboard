from app.security.passwords import PasswordHasher
from tests.conftest import fast_password_hasher


async def test_default_hasher_produces_salted_argon2id_hashes() -> None:
    hasher = PasswordHasher()

    first = await hasher.hash("correct horse battery")
    second = await hasher.hash("correct horse battery")

    assert first.startswith("$argon2id$")
    assert first != second  # random salt per hash
    assert "correct horse battery" not in first


async def test_verify_accepts_only_the_original_password() -> None:
    hasher = fast_password_hasher()
    password_hash = await hasher.hash("correct horse battery")

    assert await hasher.verify(password_hash, "correct horse battery")
    assert not await hasher.verify(password_hash, "Correct horse battery")
    assert not await hasher.verify(password_hash, "")


async def test_verify_treats_corrupt_hashes_as_mismatch() -> None:
    hasher = fast_password_hasher()

    assert not await hasher.verify("not-a-hash", "anything")
    assert not await hasher.verify("$argon2id$v=19$m=8,t=1,p=1$broken", "anything")


async def test_dummy_verification_completes_without_error() -> None:
    hasher = fast_password_hasher()

    await hasher.verify_against_dummy("whatever")
    await hasher.verify_against_dummy("whatever")
