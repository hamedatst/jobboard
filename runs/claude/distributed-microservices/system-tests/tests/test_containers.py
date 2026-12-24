"""Static checks that the container images can be built and started from a clean checkout.

Docker itself is not run here (the image builds are part of the external evaluation). These
tests catch the usual causes of a failing clean build: files that a Dockerfile copies but that
are missing or excluded by .dockerignore, unpinned base images or dependencies, and start
commands that do not match the code.
"""

import json
import re
from pathlib import Path
from typing import Any

import pytest

from tests.conftest import BUSINESS_SERVICES, ROOT

PYTHON_COMPONENTS = {"gateway": ROOT / "gateway"} | {
    service: ROOT / "services" / service for service in BUSINESS_SERVICES
}
COMPONENTS = PYTHON_COMPONENTS | {"frontend": ROOT / "frontend"}
FRONTEND_BUILD_INPUTS = [
    "package.json",
    "package-lock.json",
    "index.html",
    "tsconfig.json",
    "tsconfig.app.json",
    "tsconfig.node.json",
    "vite.config.ts",
    "src/main.tsx",
    "public",
]


def instructions(context: Path) -> list[tuple[str, str]]:
    """The Dockerfile's instructions as (keyword, arguments), with continuation lines joined."""
    text = re.sub(r"\\\n", " ", (context / "Dockerfile").read_text())
    result = []
    for line in text.splitlines():
        stripped = line.strip()
        if stripped and not stripped.startswith("#"):
            keyword, _, arguments = stripped.partition(" ")
            result.append((keyword.upper(), arguments.strip()))
    return result


def ignore_patterns(context: Path) -> list[re.Pattern[str]]:
    patterns = []
    for line in (context / ".dockerignore").read_text().splitlines():
        pattern = line.strip()
        if pattern and not pattern.startswith("#"):
            assert not pattern.startswith("!"), "exceptions are not supported by this check"
            regex = re.escape(pattern.strip("/"))
            regex = regex.replace(r"\*\*/", "(?:.*/)?").replace(r"\*", "[^/]*")
            patterns.append(re.compile(regex.replace(r"\?", "[^/]")))
    return patterns


def is_ignored(context: Path, relative: str) -> bool:
    """Whether .dockerignore excludes ``relative`` or one of its parent directories."""
    parts = Path(relative).parts
    prefixes = ["/".join(parts[: index + 1]) for index in range(len(parts))]
    return any(
        pattern.fullmatch(prefix) for pattern in ignore_patterns(context) for prefix in prefixes
    )


def copied_sources(context: Path) -> list[str]:
    sources: list[str] = []
    for keyword, arguments in instructions(context):
        if keyword == "COPY" and not arguments.startswith("--from="):
            *paths, _destination = arguments.split()
            sources.extend(path for path in paths if not path.startswith("--"))
    return sources


@pytest.mark.parametrize("component", COMPONENTS)
def test_every_copied_file_exists_and_reaches_the_build_context(component: str) -> None:
    context = COMPONENTS[component]
    sources = copied_sources(context)

    assert sources
    for source in sources:
        if source == ".":
            continue
        assert (context / source).exists(), source
        assert not is_ignored(context, source), source


def test_the_frontend_build_receives_its_inputs_but_no_local_artifacts() -> None:
    context = COMPONENTS["frontend"]

    assert "." in copied_sources(context)
    for required in FRONTEND_BUILD_INPUTS:
        assert (context / required).exists(), required
        assert not is_ignored(context, required), required
    for artifact in ("node_modules", "dist", "coverage"):
        assert is_ignored(context, artifact), artifact


@pytest.mark.parametrize("component", PYTHON_COMPONENTS)
def test_python_images_exclude_tests_and_local_environments(component: str) -> None:
    context = PYTHON_COMPONENTS[component]

    for excluded in ("tests", ".venv", "requirements-dev.txt", "app/__pycache__"):
        assert is_ignored(context, excluded), excluded


@pytest.mark.parametrize("component", COMPONENTS)
def test_base_images_are_pinned_to_a_version(component: str) -> None:
    images = [
        arguments.split()[0]
        for keyword, arguments in instructions(COMPONENTS[component])
        if keyword == "FROM"
    ]

    assert images
    for image in images:
        tag = image.partition(":")[2]
        assert tag, image
        assert tag != "latest", image
        assert re.match(r"\d", tag), image


def test_compose_images_are_pinned_to_a_version(compose_services: dict[str, Any]) -> None:
    images = {
        name: definition["image"]
        for name, definition in compose_services.items()
        if "image" in definition
    }

    assert images == {
        "identity-db": "postgres:17-alpine",
        "jobs-db": "postgres:17-alpine",
        "applications-db": "postgres:17-alpine",
        "broker": "rabbitmq:4-alpine",
    }


@pytest.mark.parametrize("component", PYTHON_COMPONENTS)
def test_python_dependencies_are_pinned(component: str) -> None:
    context = PYTHON_COMPONENTS[component]
    runtime = [
        line
        for line in (context / "requirements.txt").read_text().splitlines()
        if line and not line.startswith("#")
    ]
    development = (context / "requirements-dev.txt").read_text().splitlines()

    assert runtime
    assert all(re.fullmatch(r"[A-Za-z0-9_.\-\[\]]+==[0-9][0-9A-Za-z.]*", line) for line in runtime)
    assert "-r requirements.txt" in development


@pytest.mark.parametrize("component", PYTHON_COMPONENTS)
def test_python_containers_run_the_application_factory_as_an_unprivileged_user(
    component: str,
) -> None:
    context = PYTHON_COMPONENTS[component]
    steps = dict(instructions(context))

    assert steps["USER"] == "app"
    assert json.loads(steps["CMD"]) == [
        "uvicorn",
        "app.main:create_app",
        "--factory",
        "--host",
        "0.0.0.0",  # noqa: S104  (inside the container)
        "--port",
        "8000",
    ]
    assert re.search(r"^def create_app\(", (context / "app" / "main.py").read_text(), re.M)


@pytest.mark.parametrize("service", BUSINESS_SERVICES)
def test_service_containers_apply_migrations_before_starting(service: str) -> None:
    context = PYTHON_COMPONENTS[service]
    entrypoint = (context / "docker-entrypoint.sh").read_bytes()
    steps = instructions(context)

    assert b"\r\n" not in entrypoint  # a CRLF shebang would fail inside the container
    assert entrypoint.startswith(b"#!/bin/sh\n")
    assert b"until alembic upgrade head; do" in entrypoint
    assert entrypoint.rstrip().endswith(b'exec "$@"')
    assert ("ENTRYPOINT", '["docker-entrypoint.sh"]') in steps
    assert ("RUN", "chmod 0755 /usr/local/bin/docker-entrypoint.sh") in steps
    assert {"alembic.ini", "migrations", "app", "docker-entrypoint.sh"} <= set(
        copied_sources(context)
    )


@pytest.mark.parametrize("service", [*BUSINESS_SERVICES, "gateway"])
def test_the_compose_health_check_matches_the_service_route(
    compose_services: dict[str, Any], service: str
) -> None:
    command = " ".join(compose_services[service]["healthcheck"]["test"])
    probe = re.search(r"http://127\.0\.0\.1:(\d+)(/[\w/]*)", command)
    assert probe, command
    port, path = probe.groups()
    context = PYTHON_COMPONENTS[service]
    routes = context / "app" / ("api.py" if service == "gateway" else "api/health.py")
    server = next(arguments for keyword, arguments in instructions(context) if keyword == "CMD")

    assert re.search(rf'\.get\(\s*"{re.escape(path)}"', routes.read_text()), path
    assert f'"--port", "{port}"' in server


def test_the_frontend_image_installs_from_the_lockfile_on_a_supported_node() -> None:
    context = COMPONENTS["frontend"]
    package = json.loads((context / "package.json").read_text())
    steps = instructions(context)
    node_image = next(arguments for keyword, arguments in steps if keyword == "FROM")
    node_major = int(re.search(r"node:(\d+)", node_image)[1])  # type: ignore[index]
    minimum_major = int(re.search(r">=(\d+)", package["engines"]["node"])[1])  # type: ignore[index]

    assert ("RUN", "npm ci --no-audit --no-fund") in steps
    assert json.loads((context / "package-lock.json").read_text())["lockfileVersion"] >= 2
    assert node_major >= minimum_major
