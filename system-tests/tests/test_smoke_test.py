"""Tests of smoke_test.py against an in-memory stand-in for the system (tests/fake_platform.py).

They show that the smoke test passes against a system that behaves as documented, detects a
violated requirement, drives Docker Compose correctly and always restarts a stopped database.
Running it against the real containers is part of the external evaluation.
"""

import io
import json
import subprocess
from typing import Any

import pytest

import smoke_test
from tests.fake_platform import FakePlatform

SECTIONS = [
    "Platform (health, frontend, gateway)",
    "Registration and authentication",
    "Job management and permissions",
    "Public search, filters and pagination",
    "Applications and review",
    "Closing jobs",
]


class FakeClock:
    """Time that advances only when the smoke test sleeps, so waiting costs nothing."""

    def __init__(self) -> None:
        self.time = 0.0

    def now(self) -> float:
        return self.time

    def sleep(self, seconds: float) -> None:
        self.time += seconds


def run_against(transport: smoke_test.Transport, *arguments: str) -> tuple[int, str]:
    out = io.StringIO()
    clock = FakeClock()
    compose = transport.compose if isinstance(transport, FakePlatform) else None
    code = smoke_test.run(
        list(arguments),
        transport=transport,
        compose=compose,
        out=out,
        sleep=clock.sleep,
        clock=clock.now,
    )
    return code, out.getvalue()


def test_every_check_passes_against_a_system_that_behaves_as_documented() -> None:
    code, output = run_against(FakePlatform())

    assert code == 0, output
    assert "FAIL" not in output
    assert [section for section in SECTIONS if f"== {section}" not in output] == []
    assert f"All {output.count('  ok    ')} checks passed." in output


def test_runs_can_be_repeated_against_the_same_data() -> None:
    platform = FakePlatform()

    assert run_against(platform)[0] == 0
    code, output = run_against(platform)

    assert code == 0, output


def test_restart_recreation_and_outages_drive_docker_compose() -> None:
    platform = FakePlatform()

    code, output = run_against(platform, "--restart", "--recreate", "--outage")

    assert code == 0, output
    assert platform.compose_calls == [
        ("restart", "gateway", "identity", "jobs", "applications"),
        ("up", "-d", "--force-recreate", "--wait"),
        ("stop", "identity-db"),
        ("start", "identity-db"),
        ("stop", "jobs-db"),
        ("start", "jobs-db"),
        ("stop", "applications-db"),
        ("start", "applications-db"),
    ]
    assert "events flow again: a candidate applies for it (201)" in output


def test_the_run_waits_for_events_to_reach_the_applications_service() -> None:
    platform = FakePlatform(replication_lag=30)

    code, output = run_against(platform, "--restart", "--recreate", "--outage")

    assert code == 0, output
    assert platform.unreplicated_job_requests > 0  # the 404 window was hit and waited out
    assert "ok    the closure reaches the Applications service" in output
    assert "ok    the conflict is reported as job_closed" in output


def test_a_violated_requirement_fails_the_run_and_is_named() -> None:
    code, output = run_against(FakePlatform(closed_jobs_accept_applications=True))

    assert code == 1
    assert "FAIL  a closed job no longer accepts applications (409)" in output
    assert "expected HTTP 409, got 201" in output


def test_a_stopped_database_is_started_again_when_an_outage_check_fails() -> None:
    platform = FakePlatform(ignore_outages=True)

    code, output = run_against(platform, "--outage")

    assert code == 1
    assert "FAIL  GET /api/health returns 503 while identity-db is stopped" in output
    assert platform.compose_calls == [("stop", "identity-db"), ("start", "identity-db")]


def test_an_unreachable_service_is_not_mistaken_for_a_database_outage() -> None:
    code, output = run_against(FakePlatform(outage_stops_service=True), "--outage")

    assert code == 1
    assert (
        "FAIL  the identity service is reachable and reports its database as unavailable" in output
    )


def test_an_unreachable_system_is_reported_after_the_wait() -> None:
    def unreachable(method: str, url: str, body: bytes | None, headers: dict[str, str]) -> None:
        raise smoke_test.UnreachableError(f"{method} {url}: connection refused")

    code, output = run_against(unreachable, "--wait", "30")  # type: ignore[arg-type]

    assert code == 1
    assert "FAIL  GET /api/health returns 200" in output
    assert "no response" in output


@pytest.mark.parametrize(
    ("arguments", "gateway_url", "frontend_url"),
    [
        ((), "http://localhost:8000", "http://localhost:3000"),
        (
            ("--gateway-url", "http://api.test:9000/", "--frontend-url", "http://web.test"),
            "http://api.test:9000",
            "http://web.test",
        ),
    ],
)
def test_requests_go_to_the_configured_urls(
    arguments: tuple[str, ...], gateway_url: str, frontend_url: str
) -> None:
    # Requests to any other host are unreachable.
    platform = FakePlatform(gateway_url=gateway_url, frontend_url=frontend_url)

    code, output = run_against(platform, *arguments)

    assert code == 0, output
    assert platform.hosts == {platform.gateway_host, platform.frontend_host}


def test_compose_commands_run_with_a_timeout(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[tuple[list[str], dict[str, Any]]] = []
    monkeypatch.setattr(
        subprocess, "run", lambda command, **options: calls.append((command, options))
    )

    smoke_test.Compose(["docker", "compose"], timeout=300)("stop", "jobs-db")

    assert calls == [(["docker", "compose", "stop", "jobs-db"], {"check": True, "timeout": 300})]


@pytest.mark.parametrize(
    "error",
    [
        subprocess.TimeoutExpired(["docker", "compose", "restart"], 300),
        subprocess.CalledProcessError(1, ["docker", "compose", "restart"]),
        FileNotFoundError(2, "No such file or directory", "docker"),
    ],
)
def test_a_failing_compose_command_ends_the_run_with_a_report(error: Exception) -> None:
    def failing(*arguments: str) -> None:
        raise error

    out = io.StringIO()
    clock = FakeClock()
    code = smoke_test.run(
        ["--restart"],
        transport=FakePlatform(),
        compose=failing,
        out=out,
        sleep=clock.sleep,
        clock=clock.now,
    )

    assert code == 1
    assert "passed checks: Docker Compose:" in out.getvalue()


def test_the_client_sends_json_query_parameters_and_the_bearer_token() -> None:
    sent: list[tuple[str, str, bytes | None, dict[str, str]]] = []

    def recording(
        method: str, url: str, body: bytes | None, headers: dict[str, str]
    ) -> smoke_test.HttpResponse:
        sent.append((method, url, body, headers))
        return smoke_test.HttpResponse(200, {}, "{}")

    client = smoke_test.Client("http://gateway.test/", recording)
    client.request("POST", "/api/jobs", body={"title": "É"}, token="abc", params={"q": "a b"})

    method, url, body, headers = sent[0]
    assert (method, url) == ("POST", "http://gateway.test/api/jobs?q=a+b")
    assert json.loads(body or b"") == {"title": "É"}
    assert headers == {
        "Accept": "application/json",
        "Content-Type": "application/json",
        "Authorization": "Bearer abc",
    }


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("2026-12-23T10:00:00Z", True),
        ("2026-12-23T10:00:00+01:00", True),
        ("2026-12-23T10:00:00", False),
        ("yesterday", False),
        (None, False),
    ],
)
def test_timestamps_must_carry_a_timezone(value: object, expected: bool) -> None:
    assert smoke_test.has_timezone(value) is expected
