"""Static checks of the modular monolith boundaries.

See docs/architecture-modular-monolith.md, sections 3, 4, 5 and 7:

* the modules ``identity``, ``jobs`` and ``applications`` are top-level packages;
* other modules and the composition root (``app``) import a module only through
  its public interface ``<module>.public``, which exposes no persistence models;
* ``shared`` depends on neither the modules nor the composition root;
* modules do not depend on the composition root;
* dependencies between modules contain no cycle;
* every table is owned by exactly one module;
* each implemented module separates API, service and data-access layers, and
  its API layer does not access persistence directly;
* each table is read and written only by its owning module (checked
  statically and by observing the SQL issued during a complete workflow);
* modules communicate in process: no HTTP clients, message brokers or event
  systems, and one backend application with the services of section 2.
"""

import ast
import inspect
import re
from collections.abc import Iterator
from contextlib import contextmanager
from functools import cache
from graphlib import CycleError, TopologicalSorter
from importlib import import_module
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, event
from sqlalchemy.orm import Session

from shared.database import Base
from tests.support import Accounts, ApplicationDesk, JobBoard

BACKEND_ROOT = Path(__file__).resolve().parents[1]
MODULES = ("identity", "jobs", "applications")
COMPOSITION_ROOT = "app"
SHARED = "shared"
PUBLIC_INTERFACE = "public"

# Module file conventions (see README, "Backend architecture").
API_LAYER = ("api", "schemas")
SERVICE_LAYER = ("service",)
DATA_ACCESS_LAYER = ("repository", "models")
REQUIRED_LAYER_FILES = ("public", "api", "service", "repository", "models")
SQL_CONSTRUCTS = {"select", "insert", "update", "delete", "text"}

# Table ownership from the architecture specification (section 3).
TABLE_OWNERS = {"users": "identity", "jobs": "jobs", "applications": "applications"}

# Raw SQL and ad hoc table constructs would bypass the mapped models of a module.
RAW_SQL_CONSTRUCTS = {"text", "table", "Table", "literal_column", "exec_driver_sql"}
TABLE_REFERENCE = re.compile(r'\b(?:FROM|JOIN|INTO|UPDATE)\s+"?([A-Za-z_]\w*)', re.IGNORECASE)

# Section 6: modules call each other in process; no broker or event system.
HTTP_CLIENTS = (
    "httpx",
    "requests",
    "aiohttp",
    "urllib3",
    "pycurl",
    "http.client",
    "urllib.request",
)
MESSAGING_PACKAGES = {
    "aio-pika",
    "aiokafka",
    "celery",
    "confluent-kafka",
    "dramatiq",
    "faststream",
    "kafka-python",
    "kombu",
    "nats-py",
    "pika",
    "pyzmq",
    "redis",
    "rq",
}
COMPOSE_SERVICES = {"frontend", "backend", "db"}

# Module dependencies documented in the README ("Modules and dependencies").
DOCUMENTED_DEPENDENCIES: dict[str, set[str]] = {
    "identity": set(),
    "jobs": {"identity"},
    "applications": {"identity", "jobs"},
}


def implemented_modules() -> list[str]:
    """Modules that contain more than their package marker."""
    return [
        module
        for module in MODULES
        if any(path.name != "__init__.py" for path in (BACKEND_ROOT / module).glob("*.py"))
    ]


def python_files(package: str) -> list[Path]:
    return sorted((BACKEND_ROOT / package).rglob("*.py"))


def parse_import_targets(source: str, package: tuple[str, ...]) -> frozenset[str]:
    """Fully qualified names imported by Python source located in ``package``.

    ``from a.b import c`` yields ``a.b.c`` because ``c`` may be a submodule;
    relative imports are resolved against ``package``.
    """
    targets: set[str] = set()
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.Import):
            targets.update(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom):
            base = package[: len(package) - (node.level - 1)] if node.level else ()
            prefix = ".".join([*base, *([node.module] if node.module else [])])
            targets.update(f"{prefix}.{alias.name}" for alias in node.names)
    return frozenset(targets)


@cache
def import_targets(path: Path) -> frozenset[str]:
    package = path.relative_to(BACKEND_ROOT).with_suffix("").parts[:-1]
    return parse_import_targets(path.read_text(encoding="utf-8"), package)


def imports_of(package: str) -> list[tuple[Path, str]]:
    return [(path, target) for path in python_files(package) for target in import_targets(path)]


def top_level(target: str) -> str:
    return target.split(".", 1)[0]


def is_public_interface(target: str, module: str) -> bool:
    public = f"{module}.{PUBLIC_INTERFACE}"
    return target == public or target.startswith(f"{public}.")


def describe(path: Path, target: str) -> str:
    return f"{path.relative_to(BACKEND_ROOT)} imports {target}"


@pytest.mark.parametrize("package", [*MODULES, COMPOSITION_ROOT, SHARED])
def test_component_is_a_top_level_package(package: str) -> None:
    assert (BACKEND_ROOT / package / "__init__.py").is_file()


@pytest.mark.parametrize("package", [*MODULES, COMPOSITION_ROOT])
def test_modules_are_used_only_through_their_public_interface(package: str) -> None:
    violations = [
        describe(path, target)
        for path, target in imports_of(package)
        if top_level(target) in MODULES
        and top_level(target) != package
        and not is_public_interface(target, top_level(target))
    ]

    assert violations == []


@pytest.mark.parametrize("module", MODULES)
def test_modules_do_not_depend_on_composition_root(module: str) -> None:
    violations = [
        describe(path, target)
        for path, target in imports_of(module)
        if top_level(target) == COMPOSITION_ROOT
    ]

    assert violations == []


def test_shared_package_does_not_depend_on_modules_or_composition_root() -> None:
    forbidden = {*MODULES, COMPOSITION_ROOT}
    violations = [
        describe(path, target)
        for path, target in imports_of(SHARED)
        if top_level(target) in forbidden
    ]

    assert violations == []


def module_dependencies() -> dict[str, set[str]]:
    return {
        module: {
            top_level(target)
            for _, target in imports_of(module)
            if top_level(target) in MODULES and top_level(target) != module
        }
        for module in MODULES
    }


def test_module_dependencies_are_acyclic() -> None:
    graph = module_dependencies()

    try:
        tuple(TopologicalSorter(graph).static_order())
    except CycleError as error:  # pragma: no cover - only reached on violation
        pytest.fail(f"Module dependency cycle detected: {error.args[1]}")


@pytest.mark.parametrize("module", MODULES)
def test_module_depends_only_on_documented_modules(module: str) -> None:
    undocumented = module_dependencies()[module] - DOCUMENTED_DEPENDENCIES[module]

    assert undocumented == set(), f"{module} depends on undocumented modules {undocumented}"


@pytest.mark.parametrize("module", implemented_modules())
def test_implemented_module_follows_the_layer_file_convention(module: str) -> None:
    missing = [
        name
        for name in REQUIRED_LAYER_FILES
        if not (BACKEND_ROOT / module / f"{name}.py").is_file()
    ]

    assert missing == []


@pytest.mark.parametrize("module", implemented_modules())
def test_public_interface_exposes_no_persistence_types(module: str) -> None:
    public = import_module(f"{module}.{PUBLIC_INTERFACE}")
    exported = {name: getattr(public, name) for name in public.__all__}

    leaked = [
        name
        for name, value in exported.items()
        if inspect.isclass(value) and (issubclass(value, Base) or issubclass(value, Session))
    ]
    assert leaked == []


def test_each_table_is_owned_by_exactly_one_business_module() -> None:
    for module in implemented_modules():
        import_module(f"{module}.models")

    owners: dict[str, set[str]] = {}
    for mapper in Base.registry.mappers:
        for table in mapper.tables:
            owners.setdefault(table.name, set()).add(top_level(mapper.class_.__module__))

    assert owners, "no persistence models found"
    for table_name, modules in owners.items():
        expected = {TABLE_OWNERS[table_name]}
        assert modules == expected, f"table {table_name} is mapped in {sorted(modules)}"


@pytest.mark.parametrize("module", implemented_modules())
def test_api_layer_does_not_access_persistence_directly(module: str) -> None:
    forbidden_internal = {f"{module}.{name}" for name in DATA_ACCESS_LAYER}
    violations = [
        describe(path, target)
        for layer in API_LAYER
        if (path := BACKEND_ROOT / module / f"{layer}.py").is_file()
        for target in import_targets(path)
        if any(target == f or target.startswith(f"{f}.") for f in forbidden_internal)
        or (top_level(target) == "sqlalchemy" and target.rsplit(".", 1)[-1] in SQL_CONSTRUCTS)
    ]

    assert violations == []


@pytest.mark.parametrize("module", implemented_modules())
def test_service_layer_is_independent_of_http(module: str) -> None:
    violations = [
        describe(path, target)
        for layer in SERVICE_LAYER
        if (path := BACKEND_ROOT / module / f"{layer}.py").is_file()
        for target in import_targets(path)
        if top_level(target) in {"fastapi", "starlette"}
    ]

    assert violations == []


def test_import_resolution_covers_supported_import_forms() -> None:
    """Guards the checker itself so that boundary violations cannot slip through."""
    source = (
        "import identity.repository\n"
        "from identity import public\n"
        "from identity.public import UserSummary\n"
        "from .repository import JobRepository\n"
        "from ..applications import models\n"
    )

    targets = parse_import_targets(source, package=("jobs",))

    assert targets == {
        "identity.repository",
        "identity.public",
        "identity.public.UserSummary",
        "jobs.repository.JobRepository",
        "applications.models",
    }


# --- Table ownership: each table is read and written only by its module ------------------


@pytest.mark.parametrize("module", implemented_modules())
def test_modules_access_tables_only_through_their_mapped_models(module: str) -> None:
    """No raw SQL or ad hoc tables, which the ownership checks could not see."""
    violations = [
        describe(path, target)
        for path, target in imports_of(module)
        if top_level(target) == "sqlalchemy" and target.rsplit(".", 1)[-1] in RAW_SQL_CONSTRUCTS
    ]
    violations += [
        f"{path.relative_to(BACKEND_ROOT)} calls {name}()"
        for path in python_files(module)
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8")))
        if isinstance(node, ast.Call)
        and (name := getattr(node.func, "attr", getattr(node.func, "id", ""))) in RAW_SQL_CONSTRUCTS
    ]

    assert violations == []


def issuing_module() -> str | None:
    """The innermost business module on the current call stack."""
    frame = inspect.currentframe()
    while frame is not None:
        path = Path(frame.f_code.co_filename)
        if path.is_relative_to(BACKEND_ROOT):
            package = path.relative_to(BACKEND_ROOT).parts[0]
            if package in MODULES:
                return package
        frame = frame.f_back
    return None


@contextmanager
def observed_table_accesses(engine: Engine) -> Iterator[set[tuple[str | None, str]]]:
    """Collects (issuing module, table) for every SQL statement run on ``engine``."""
    accesses: set[tuple[str | None, str]] = set()

    def record(_: Any, __: Any, statement: str, *___: Any) -> None:
        module = issuing_module()
        accesses.update((module, table.lower()) for table in TABLE_REFERENCE.findall(statement))

    event.listen(engine, "before_cursor_execute", record)
    try:
        yield accesses
    finally:
        event.remove(engine, "before_cursor_execute", record)


def ownership_violations(accesses: set[tuple[str | None, str]]) -> list[str]:
    return sorted(
        f"{module or 'code outside the modules'} accesses table {table}"
        for module, table in accesses
        if TABLE_OWNERS.get(table) != module
    )


def test_each_table_is_read_and_written_only_by_its_owning_module(
    client: TestClient, engine: Engine
) -> None:
    """Observes every SQL statement of a workflow that uses all endpoints."""
    with observed_table_accesses(engine) as accesses:
        accounts, board, desk = Accounts(client), JobBoard(client), ApplicationDesk(client)
        employer = accounts.auth_headers("employer@example.com", role="Employer")
        candidate = accounts.auth_headers("candidate@example.com")
        assert client.get("/api/auth/me", headers=candidate).status_code == 200
        job = board.create(employer)
        board.update(employer, job["id"], title="Platform Engineer")
        assert client.get("/api/jobs?q=platform&location=berlin&page=1").json()["total"] == 1
        assert client.get(f"/api/jobs/{job['id']}").status_code == 200
        assert client.get("/api/employer/jobs", headers=employer).status_code == 200
        application = desk.submit(candidate, job["id"])
        desk.mine(candidate)
        desk.applicants(employer, job["id"])
        desk.set_status(employer, application["id"], "Reviewed")
        board.close(employer, job["id"])
        assert client.get(f"/api/jobs/{job['id']}", headers=employer).status_code == 200
        assert client.get("/api/health").status_code == 200

    assert ownership_violations(accesses) == []
    assert {table for _, table in accesses} == set(TABLE_OWNERS)


def test_table_access_observation_reports_access_outside_the_owner(engine: Engine) -> None:
    """Guards the observer itself: a query issued here is not made by the owner."""
    with observed_table_accesses(engine) as accesses, engine.connect() as connection:
        connection.exec_driver_sql('SELECT u.id FROM "users" u JOIN jobs j ON j.employer_id = u.id')

    assert ownership_violations(accesses) == [
        "code outside the modules accesses table jobs",
        "code outside the modules accesses table users",
    ]


# --- Communication and deployment -------------------------------------------------------


@pytest.mark.parametrize("package", [*MODULES, COMPOSITION_ROOT, SHARED])
def test_backend_code_makes_no_http_calls(package: str) -> None:
    """Modules call each other's public interfaces in process, never over HTTP."""
    violations = [
        describe(path, target)
        for path, target in imports_of(package)
        if any(target == client or target.startswith(f"{client}.") for client in HTTP_CLIENTS)
    ]

    assert violations == []


def requirement_names(path: Path) -> set[str]:
    names = set()
    for line in path.read_text(encoding="utf-8").splitlines():
        requirement = line.split("#", 1)[0].strip()
        if requirement and not requirement.startswith("-"):
            names.add(re.split(r"[\[<>=!~; ]", requirement, maxsplit=1)[0].lower())
    return names


@pytest.mark.parametrize("requirements", ["requirements.txt", "requirements-dev.txt"])
def test_no_message_broker_or_event_system_is_used(requirements: str) -> None:
    names = requirement_names(BACKEND_ROOT / requirements)

    assert names, f"no requirements found in {requirements}"
    assert names & MESSAGING_PACKAGES == set()


def test_requirement_name_parsing() -> None:
    path = BACKEND_ROOT / "requirements.txt"

    assert {"fastapi", "sqlalchemy", "psycopg", "alembic"} <= requirement_names(path)


def test_one_backend_application_is_created_by_the_composition_root() -> None:
    creators = [
        str(path.relative_to(BACKEND_ROOT))
        for package in (*MODULES, COMPOSITION_ROOT, SHARED)
        for path in python_files(package)
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8")))
        if isinstance(node, ast.Call)
        and getattr(node.func, "id", getattr(node.func, "attr", "")) == "FastAPI"
    ]

    assert creators == ["app/main.py"]


def test_docker_compose_runs_one_backend_with_its_frontend_and_database() -> None:
    compose_file = BACKEND_ROOT.parent / "docker-compose.yml"
    if not compose_file.is_file():  # e.g. in the backend test image (context: backend/)
        pytest.skip("docker-compose.yml is outside the backend directory")
    compose = compose_file.read_text(encoding="utf-8")
    services_block = compose.split("\nservices:\n", 1)[1].split("\nvolumes:\n", 1)[0]

    services = set(re.findall(r"^  ([A-Za-z][\w-]*):\s*$", services_block, re.MULTILINE))
    images = re.findall(r"^\s+image:\s*(\S+)", services_block, re.MULTILINE)

    assert services == COMPOSE_SERVICES
    assert [image.split(":", 1)[0] for image in images] == ["postgres"]
