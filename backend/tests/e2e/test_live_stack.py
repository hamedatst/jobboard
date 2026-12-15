"""SRS evaluation scenarios against the running Docker Compose stack (end-to-end over HTTP).

Skipped unless ``E2E_BASE_URL`` is set. Point it at the frontend (``http://localhost:8080``)
so that requests also pass through the nginx reverse proxy. The scenarios register their own
uniquely named accounts and jobs, so they can run against a database that already has data.

The restart and outage scenarios run shell commands from the repository root, and are skipped
unless these are set:

- ``E2E_RESTART_COMMAND``, e.g. ``docker compose restart backend``;
- ``E2E_DB_STOP_COMMAND`` and ``E2E_DB_START_COMMAND``, e.g. ``docker compose stop db`` and
  ``docker compose start db``.
"""

import os
import shlex
import subprocess
from collections.abc import Iterator
from pathlib import Path

import httpx2
import pytest

from tests.scenarios import SCENARIOS, Scenario, wait_for_health

pytestmark = pytest.mark.e2e

REPOSITORY_ROOT = Path(__file__).resolve().parents[3]
COMMAND_TIMEOUT_SECONDS = 300


class LiveStack:
    def __init__(self, base_url: str) -> None:
        self._client = httpx2.Client(base_url=base_url, timeout=30)

    @property
    def client(self) -> httpx2.Client:
        return self._client

    def restart_backend(self) -> None:
        _run(_required("E2E_RESTART_COMMAND")[0])
        wait_for_health(self, 200)

    def stop_database(self) -> None:
        stop, _start = _required("E2E_DB_STOP_COMMAND", "E2E_DB_START_COMMAND")
        _run(stop)

    def start_database(self) -> None:
        _run(_required("E2E_DB_START_COMMAND")[0])

    def close(self) -> None:
        self._client.close()


def _required(*variables: str) -> list[str]:
    values = [os.environ.get(variable, "").strip() for variable in variables]
    missing = [name for name, value in zip(variables, values, strict=True) if not value]
    if missing:
        pytest.skip(f"Set {', '.join(missing)} to run this scenario against the live stack.")
    return values


def _run(command: str) -> None:
    subprocess.run(  # noqa: S603 - the command is supplied by the person running the tests
        shlex.split(command), cwd=REPOSITORY_ROOT, check=True, timeout=COMMAND_TIMEOUT_SECONDS
    )


@pytest.fixture(scope="module")
def base_url() -> str:
    url = os.environ.get("E2E_BASE_URL", "").strip()
    if not url:
        pytest.skip("E2E_BASE_URL is not set; end-to-end tests against the live stack skipped.")
    return url.rstrip("/")


@pytest.fixture
def stack(base_url: str) -> Iterator[LiveStack]:
    live = LiveStack(base_url)
    yield live
    live.close()


@pytest.mark.parametrize("scenario", SCENARIOS, ids=lambda scenario: scenario.__name__)
def test_evaluation_scenario(stack: LiveStack, scenario: Scenario) -> None:
    scenario(stack)


@pytest.mark.parametrize("path", ["/", "/jobs", "/applications", "/employer/jobs/1/applications"])
def test_the_frontend_serves_every_page_with_its_security_headers(
    stack: LiveStack, path: str
) -> None:
    response = stack.client.get(path)

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/html")
    assert '<div id="root">' in response.text
    assert "default-src 'self'" in response.headers["content-security-policy"]


def test_unknown_api_routes_are_answered_by_the_backend(stack: LiveStack) -> None:
    response = stack.client.get("/api/does-not-exist")

    assert response.status_code == 404
    assert response.headers["content-type"].startswith("application/json")
