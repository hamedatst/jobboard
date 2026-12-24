from pathlib import Path

import pytest

from app.security import keygen
from app.security.keys import load_private_key, load_public_key

ENV_EXAMPLE = Path(__file__).resolve().parents[3] / ".env.example"


def test_keygen_prints_a_matching_key_pair(capsys: pytest.CaptureFixture[str]) -> None:
    keygen.main()

    lines = dict(line.split("=", 1) for line in capsys.readouterr().out.splitlines())

    private_key = load_private_key(lines["JWT_PRIVATE_KEY"])
    public_key = load_public_key(lines["JWT_PUBLIC_KEY"])
    assert private_key.public_key() == public_key


def test_example_environment_ships_a_matching_development_key_pair() -> None:
    if not ENV_EXAMPLE.is_file():  # e.g. when the service is tested outside the repository
        pytest.skip(".env.example is not available")
    lines = ENV_EXAMPLE.read_text().splitlines()
    env = dict(line.split("=", 1) for line in lines if line and not line.startswith("#"))

    private_key = load_private_key(env["JWT_PRIVATE_KEY"])
    assert private_key.public_key() == load_public_key(env["JWT_PUBLIC_KEY"])
