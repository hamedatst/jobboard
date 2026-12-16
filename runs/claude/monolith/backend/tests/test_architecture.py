"""Architecture compliance checks for the layered monolith (docs/architecture-monolith.md).

The rules are checked on the import statements of every module in ``app/``:

- route handlers use services, never the data access layer or SQL;
- services contain business rules and permissions, independent of HTTP and SQL, and reach
  the data through repository interfaces (``Protocol``s) wired in by the API layer;
- repositories own all SQL and know nothing about HTTP or services;
- domain types, ORM models, schemas, and settings do not depend on higher layers.

``app/api/dependencies.py`` is the composition root that connects services to repositories,
and ``app/api/errors.py`` translates database connection errors into HTTP 503; both may
import from the data access side. ORM models (``app/db/models``) double as the entities that
services and domain types work with.
"""

import ast
import re
from pathlib import Path

import pytest
from fastapi import FastAPI

from tests.support import api_endpoints

BACKEND_DIR = Path(__file__).resolve().parents[1]
APP_DIR = BACKEND_DIR / "app"

HTTP = ("fastapi", "starlette")
SQL = ("sqlalchemy", "psycopg")
FORBIDDEN_IMPORTS: dict[str, tuple[str, ...]] = {
    "api/routes": (*SQL, "app.repositories", "app.db.database"),
    "services": (*HTTP, *SQL, "app.api", "app.schemas", "app.repositories", "app.db.database"),
    "repositories": (*HTTP, "app.api", "app.schemas", "app.services"),
    "domain": (*HTTP, *SQL, "app.api", "app.schemas", "app.services", "app.repositories"),
    "db": (*HTTP, "app.api", "app.schemas", "app.services", "app.repositories"),
    "schemas": (*SQL, "app.api", "app.repositories", "app.db.database"),
    "core": (*HTTP, *SQL, "app.api", "app.schemas", "app.services", "app.repositories", "app.db"),
}
# Dependencies that would give route handlers direct database access.
SESSION_DEPENDENCIES = {"DbSession", "get_db_session", "DatabaseDep", "get_database"}
SRS_ENDPOINTS = {
    ("POST", "/api/auth/register"),
    ("POST", "/api/auth/login"),
    ("GET", "/api/auth/me"),
    ("GET", "/api/jobs"),
    ("GET", "/api/jobs/{id}"),
    ("POST", "/api/jobs"),
    ("PATCH", "/api/jobs/{id}"),
    ("GET", "/api/employer/jobs"),
    ("POST", "/api/jobs/{id}/applications"),
    ("GET", "/api/me/applications"),
    ("GET", "/api/jobs/{id}/applications"),
    ("PATCH", "/api/applications/{id}/status"),
    ("GET", "/api/health"),
}
MESSAGE_BROKER_PACKAGES = ("celery", "kombu", "pika", "kafka", "redis", "nats", "dramatiq", "rq")


def _modules(layer: str) -> list[Path]:
    return sorted((APP_DIR / layer).rglob("*.py"))


def _imports(path: Path) -> list[tuple[str, set[str]]]:
    """(module, imported names) for every import statement in a file."""
    found: list[tuple[str, set[str]]] = []
    for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
        if isinstance(node, ast.Import):
            found.extend((alias.name, set()) for alias in node.names)
        elif isinstance(node, ast.ImportFrom):
            assert node.level == 0, f"{path}: use absolute imports so layer rules apply"
            found.append((node.module or "", {alias.name for alias in node.names}))
    return found


def _violates(module: str, forbidden: str) -> bool:
    return module == forbidden or module.startswith(f"{forbidden}.")


@pytest.mark.parametrize("layer", sorted(FORBIDDEN_IMPORTS))
def test_layer_imports_follow_the_architecture(layer: str) -> None:
    modules = _modules(layer)
    assert modules, f"no modules found in app/{layer}"
    violations = [
        f"{path.relative_to(BACKEND_DIR)} imports {module}"
        for path in modules
        for module, _names in _imports(path)
        for forbidden in FORBIDDEN_IMPORTS[layer]
        if _violates(module, forbidden)
    ]

    assert violations == []


def test_route_handlers_have_no_direct_database_session() -> None:
    violations = [
        f"{path.relative_to(BACKEND_DIR)} imports {sorted(names & SESSION_DEPENDENCIES)}"
        for path in _modules("api/routes")
        for module, names in _imports(path)
        if module == "app.api.dependencies" and names & SESSION_DEPENDENCIES
    ]

    assert violations == []


def test_there_is_exactly_one_backend_application() -> None:
    factories = [
        path.relative_to(BACKEND_DIR)
        for path in APP_DIR.rglob("*.py")
        if re.search(r"\bFastAPI\(", path.read_text(encoding="utf-8"))
    ]

    assert factories == [Path("app/main.py")]


def test_no_message_broker_or_distributed_event_dependencies() -> None:
    requirements = (BACKEND_DIR / "requirements.txt").read_text(encoding="utf-8").lower()
    packages = {
        re.split(r"[\[=<>~! ]", line.strip(), maxsplit=1)[0]
        for line in requirements.splitlines()
        if line.strip() and not line.startswith("#")
    }

    assert packages.isdisjoint(MESSAGE_BROKER_PACKAGES)


def test_the_api_exposes_exactly_the_srs_endpoints(app: FastAPI) -> None:
    endpoints = api_endpoints(app)

    assert endpoints == SRS_ENDPOINTS
